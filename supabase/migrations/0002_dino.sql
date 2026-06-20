-- Phase D1: the creature becomes a dinosaur that grows. Forward migration only;
-- never edit 0001_init.sql.

-- Per-bond growth + feed-slot + tending state. growth_points is monotonic
-- (only ever increased by the RPCs below); liveliness is derived client-side
-- from last_tended_at and never touches growth_points.
alter table public.creature_state
  add column growth_points      int not null default 0,
  add column fed_morning_on     date,   -- bond-day the morning feed slot was used
  add column fed_night_on       date,   -- bond-day the night feed slot was used
  add column last_tended_at     timestamptz,
  add column presence_award_date date;  -- bond-day the mutual-presence bonus was granted

-- Per-user daily presence, recorded as the anchor-tz bond-day. Written ONLY by
-- touch_presence(); the 0001 column grant (timezone, display_name) already
-- excludes this column, so clients cannot write it.
alter table public.profiles
  add column last_present_date date;

-- Record the caller's presence for today's bond-day and, if BOTH partners are
-- present today and the bonus isn't already granted, add the mutual-presence GP.
-- Idempotent per bond-day. Returns the current snapshot. The +1 mirrors
-- PRESENCE_BONUS_GP in growth.ts.
create or replace function public.touch_presence()
returns public.creature_state
language plpgsql security definer set search_path = public as $$
declare
  v_uid     uuid := auth.uid();
  v_bond    uuid;
  v_tz      text;
  v_a       uuid;
  v_b       uuid;
  v_today   date;
  v_a_date  date;
  v_b_date  date;
  v_row     public.creature_state%rowtype;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  select bond_id into v_bond from profiles where id = v_uid;
  if v_bond is null then raise exception 'no bond'; end if;
  select anchor_tz, user_a, user_b into v_tz, v_a, v_b from bonds where id = v_bond;
  -- Incomplete bond (no partner/anchor yet): just return the row untouched.
  if v_tz is null or v_b is null then
    select * into v_row from creature_state where bond_id = v_bond;
    return v_row;
  end if;

  v_today := (now() at time zone v_tz)::date;
  update profiles set last_present_date = v_today where id = v_uid;

  select last_present_date into v_a_date from profiles where id = v_a;
  select last_present_date into v_b_date from profiles where id = v_b;

  if v_a_date = v_today and v_b_date = v_today then
    update creature_state
       set growth_points       = growth_points + 1,
           presence_award_date = v_today,
           last_tended_at      = now()
     where bond_id = v_bond
       and presence_award_date is distinct from v_today;
  end if;

  select * into v_row from creature_state where bond_id = v_bond;
  return v_row;
end; $$;

-- Feed the dino for the current slot (morning before anchor-tz noon, else night).
-- The WHERE guard makes it idempotent per slot/bond-day: a second feed in the
-- same slot is a no-op (no error, no guilt). The +1 mirrors FEED_GP in growth.ts.
create or replace function public.feed_dino()
returns public.creature_state
language plpgsql security definer set search_path = public as $$
declare
  v_uid   uuid := auth.uid();
  v_bond  uuid;
  v_tz    text;
  v_b     uuid;
  v_today date;
  v_slot  text;
  v_row   public.creature_state%rowtype;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  select bond_id into v_bond from profiles where id = v_uid;
  if v_bond is null then raise exception 'no bond'; end if;
  select anchor_tz, user_b into v_tz, v_b from bonds where id = v_bond;
  if v_tz is null or v_b is null then
    select * into v_row from creature_state where bond_id = v_bond;
    return v_row;
  end if;

  v_today := (now() at time zone v_tz)::date;
  v_slot  := case when extract(hour from (now() at time zone v_tz)) < 12
                  then 'morning' else 'night' end;

  if v_slot = 'morning' then
    update creature_state
       set growth_points = growth_points + 1,
           fed_morning_on = v_today,
           last_tended_at = now()
     where bond_id = v_bond and fed_morning_on is distinct from v_today
     returning * into v_row;
  else
    update creature_state
       set growth_points = growth_points + 1,
           fed_night_on = v_today,
           last_tended_at = now()
     where bond_id = v_bond and fed_night_on is distinct from v_today
     returning * into v_row;
  end if;

  if not found then
    select * into v_row from creature_state where bond_id = v_bond; -- already fed this slot
  end if;
  return v_row;
end; $$;

grant execute on function public.touch_presence() to authenticated;
grant execute on function public.feed_dino() to authenticated;
