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
