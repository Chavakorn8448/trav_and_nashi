-- pgcrypto (in the extensions schema on Supabase) provides gen_random_bytes,
-- used for an unguessable widget token.
create extension if not exists pgcrypto with schema extensions;

-- ---------- tables ----------
create table public.bonds (
  id              uuid primary key default gen_random_uuid(),
  invite_code     text unique not null,
  user_a          uuid not null references auth.users(id),
  user_b          uuid references auth.users(id),
  day_anchor_user uuid references auth.users(id),
  anchor_tz       text,
  day_start_min   int not null default 420,   -- 07:00
  day_end_min     int not null default 1140,  -- 19:00
  created_at      timestamptz not null default now()
);

create table public.profiles (
  id            uuid primary key references auth.users(id) on delete cascade,
  display_name  text,
  timezone      text,
  bond_id       uuid references public.bonds(id),
  widget_token  text unique default encode(extensions.gen_random_bytes(16), 'hex'),
  created_at    timestamptz not null default now()
);

create table public.creature_state (
  bond_id        uuid primary key references public.bonds(id) on delete cascade,
  owner          uuid references auth.users(id),
  is_carrying    boolean not null default false,
  last_handoff_at timestamptz,
  updated_at     timestamptz not null default now()
);

-- Two-person app: only these emails may ever create an account. Seed it once
-- (see README) BEFORE either partner signs in, or nobody can sign up.
create table public.allowed_emails (
  email text primary key
);
-- RLS on with no policy: the allowlist is invisible to clients; only the
-- SECURITY DEFINER trigger and the service role can read it.
alter table public.allowed_emails enable row level security;

-- ---------- helper: current user's bond ----------
create or replace function public.my_bond_id()
returns uuid language sql stable security definer set search_path = public as $$
  select bond_id from public.profiles where id = auth.uid();
$$;

-- ---------- new-user trigger ----------
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- Reject any signup whose email isn't on the allowlist. Raising here aborts
  -- the auth.users insert, so no stray accounts can be created (enforced in the
  -- database, not just the client, so a leaked anon key can't bypass it).
  if new.email is null
     or not exists (
       select 1 from public.allowed_emails where lower(email) = lower(new.email)
     ) then
    raise exception 'signups are restricted to invited users';
  end if;
  insert into public.profiles (id) values (new.id) on conflict do nothing;
  return new;
end; $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- RLS ----------
alter table public.bonds          enable row level security;
alter table public.profiles       enable row level security;
alter table public.creature_state enable row level security;

create policy "read own bond" on public.bonds
  for select using (user_a = auth.uid() or user_b = auth.uid());

create policy "read self or partner profile" on public.profiles
  for select using (
    id = auth.uid()
    or (bond_id is not null and bond_id = public.my_bond_id())
  );

create policy "update own profile" on public.profiles
  for update using (id = auth.uid()) with check (id = auth.uid());

-- Defense in depth on top of the row policy above: clients may only write the
-- two onboarding columns. bond_id / widget_token / id are set exclusively by the
-- SECURITY DEFINER pairing functions, so a user cannot re-point their profile at
-- another couple's bond to read its profiles or creature_state.
revoke update on public.profiles from anon, authenticated;
grant update (timezone, display_name) on public.profiles to authenticated;

create policy "read bond creature_state" on public.creature_state
  for select using (bond_id = public.my_bond_id());

-- ---------- pairing RPCs ----------
create or replace function public.create_bond()
returns text language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_code text; v_bond uuid;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if exists (select 1 from profiles where id = v_uid and bond_id is not null) then
    raise exception 'already in a bond';
  end if;
  v_code := upper(substr(md5(random()::text), 1, 6));
  insert into bonds (invite_code, user_a) values (v_code, v_uid) returning id into v_bond;
  update profiles set bond_id = v_bond where id = v_uid;
  return v_code;
end; $$;

create or replace function public.join_bond(p_code text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_bond bonds%rowtype;
  v_anchor uuid; v_anchor_tz text; v_my_tz text; v_a_tz text;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if exists (select 1 from profiles where id = v_uid and bond_id is not null) then
    raise exception 'already in a bond';
  end if;
  select * into v_bond from bonds
    where invite_code = upper(p_code) and user_b is null for update;
  if not found then raise exception 'invalid or used code'; end if;
  if v_bond.user_a = v_uid then raise exception 'cannot join your own bond'; end if;

  update bonds set user_b = v_uid where id = v_bond.id;
  update profiles set bond_id = v_bond.id where id = v_uid;

  select timezone into v_my_tz from profiles where id = v_uid;
  select timezone into v_a_tz  from profiles where id = v_bond.user_a;
  if v_my_tz = 'Asia/Bangkok' then
    v_anchor := v_uid;          v_anchor_tz := v_my_tz;
  elsif v_a_tz = 'Asia/Bangkok' then
    v_anchor := v_bond.user_a;  v_anchor_tz := v_a_tz;
  else
    v_anchor := v_bond.user_a;  v_anchor_tz := coalesce(v_a_tz, 'Asia/Bangkok');
  end if;

  update bonds set day_anchor_user = v_anchor, anchor_tz = v_anchor_tz where id = v_bond.id;
  insert into creature_state (bond_id) values (v_bond.id) on conflict (bond_id) do nothing;
  return v_bond.id;
end; $$;

grant execute on function public.create_bond() to authenticated;
grant execute on function public.join_bond(text) to authenticated;
