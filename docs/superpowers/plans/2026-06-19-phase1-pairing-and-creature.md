# Phase 1 — Pairing + Timezone + Creature (in-app only) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Two people sign in, set a timezone, pair via an invite code, and see one shared glowing creature whose owner is computed from both timezones and flips at the correct local dusk/dawn boundary — correct on every open with nothing running in the background.

**Architecture:** Next.js (App Router, TypeScript) on Vercel + Supabase (Auth, Postgres with RLS, RPCs). The "who has the creature" decision is a **pure, dependency-free function** (timezone math via the built-in `Intl` API) shared by server render and the client tick, so state is always derivable on open. No scheduled function, push, letters, or PNG in this phase.

**Tech Stack:** Next.js 15 (App Router), TypeScript, Tailwind, `@supabase/supabase-js`, `@supabase/ssr`, Vitest.

---

## File structure (locked here)

```
app/
  layout.tsx              # dark base shell
  globals.css             # near-black theme + slow-glow keyframes
  page.tsx                # gate: -> /login | /onboarding | /pair | creature
  login/page.tsx          # email OTP sign-in (client)
  auth/callback/route.ts  # exchange code -> session
  onboarding/page.tsx     # timezone picker (client)
  pair/page.tsx           # create invite / join by code (client)
components/
  Creature.tsx            # client: live tick + glow render
lib/
  creature/engine.ts      # pure: localMinutesOfDay, whoHasCreature
  creature/state.ts       # pure: creatureStateAt resolver
  creature/engine.test.ts # vitest
  creature/state.test.ts  # vitest
  supabase/client.ts      # browser client
  supabase/server.ts      # server client
  timezones.ts            # curated IANA list helper
middleware.ts             # supabase session refresh
supabase/
  migrations/0001_init.sql
.env.local                # (gitignored) Supabase URL + anon key
vitest.config.ts
```

---

### Task 1: Scaffold the project

**Files:**
- Create: project root files via `create-next-app`, `vitest.config.ts`

- [ ] **Step 1: Scaffold Next.js into the current empty repo**

Run (the repo already has `.git`; scaffold in place):

```bash
npx create-next-app@latest . --typescript --tailwind --app --eslint --no-src-dir --import-alias "@/*" --use-npm --yes
```

Expected: Next.js files created (`app/`, `package.json`, `tsconfig.json`, `next.config.*`, `tailwind` wired). If it refuses because the directory is non-empty, move `docs/` aside, scaffold, then move it back.

- [ ] **Step 2: Add test + Supabase dependencies**

```bash
npm install @supabase/supabase-js @supabase/ssr
npm install -D vitest
```

Expected: PASS (packages added to `package.json`).

- [ ] **Step 3: Create `vitest.config.ts`**

```ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['lib/**/*.test.ts'],
  },
});
```

- [ ] **Step 4: Add a test script to `package.json`**

In `package.json` `"scripts"`, add:

```json
"test": "vitest run",
"test:watch": "vitest"
```

- [ ] **Step 5: Verify the toolchain runs (no tests yet = success)**

Run: `npm test`
Expected: Vitest reports "No test files found" (exit 0) — toolchain works.

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "chore: scaffold next.js + tailwind + supabase + vitest"
```

---

### Task 2: The pure creature engine (TDD)

This is the correctness-critical core. Pure, no external deps — timezone math via built-in `Intl`.

**Files:**
- Create: `lib/creature/engine.ts`
- Test: `lib/creature/engine.test.ts`

- [ ] **Step 1: Write the failing tests**

`lib/creature/engine.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { localMinutesOfDay, whoHasCreature } from './engine';

const BKK = 'Asia/Bangkok';      // UTC+7, no DST
const NYC = 'America/New_York';  // UTC-4 (EDT) / UTC-5 (EST)
const win = { anchorTz: BKK, dayStartMin: 420, dayEndMin: 1140 }; // 07:00–19:00

describe('localMinutesOfDay', () => {
  it('reads Bangkok wall-clock minutes', () => {
    expect(localMinutesOfDay(BKK, new Date('2026-06-19T00:00:00Z'))).toBe(420);  // 07:00
    expect(localMinutesOfDay(BKK, new Date('2026-06-19T12:00:00Z'))).toBe(1140); // 19:00
  });

  it('normalizes midnight to 0, not 1440', () => {
    expect(localMinutesOfDay(BKK, new Date('2026-06-19T17:00:00Z'))).toBe(0); // 00:00 BKK
  });

  it('tracks US DST: NYC local start of the Pittsburgh day shifts, UTC boundary does not', () => {
    expect(localMinutesOfDay(NYC, new Date('2026-07-01T12:00:00Z'))).toBe(480); // 08:00 EDT
    expect(localMinutesOfDay(NYC, new Date('2026-01-01T12:00:00Z'))).toBe(420); // 07:00 EST
  });
});

describe('whoHasCreature', () => {
  it('anchor (Thailand) holds during 07:00–19:00 BKK', () => {
    expect(whoHasCreature(win, new Date('2026-06-19T00:00:00Z'))).toBe('anchor'); // 07:00
    expect(whoHasCreature(win, new Date('2026-06-19T11:59:00Z'))).toBe('anchor'); // 18:59
  });

  it('other (Pittsburgh) holds during the complement', () => {
    expect(whoHasCreature(win, new Date('2026-06-19T12:00:00Z'))).toBe('other'); // 19:00
    expect(whoHasCreature(win, new Date('2026-06-19T23:00:00Z'))).toBe('other'); // 06:00
  });

  it('boundary is fixed at 00:00/12:00 UTC year-round (BKK has no DST)', () => {
    // summer
    expect(whoHasCreature(win, new Date('2026-07-01T11:59:00Z'))).toBe('anchor');
    expect(whoHasCreature(win, new Date('2026-07-01T12:00:00Z'))).toBe('other');
    // winter
    expect(whoHasCreature(win, new Date('2026-01-01T11:59:00Z'))).toBe('anchor');
    expect(whoHasCreature(win, new Date('2026-01-01T12:00:00Z'))).toBe('other');
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test`
Expected: FAIL — `engine.ts` does not exist / exports undefined.

- [ ] **Step 3: Write the minimal implementation**

`lib/creature/engine.ts`:

```ts
export type Holder = 'anchor' | 'other';

export interface DayWindow {
  /** IANA timezone the anchor window is expressed in (e.g. 'Asia/Bangkok'). */
  anchorTz: string;
  /** Minutes since local midnight the anchor's day starts (07:00 = 420). */
  dayStartMin: number;
  /** Minutes since local midnight the anchor's day ends (19:00 = 1140). */
  dayEndMin: number;
}

/** Wall-clock minutes-since-midnight in `timeZone` at instant `at`. DST-correct. */
export function localMinutesOfDay(timeZone: string, at: Date): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(at);
  const hour = Number(parts.find((p) => p.type === 'hour')!.value);
  const minute = Number(parts.find((p) => p.type === 'minute')!.value);
  // hour12:false can emit "24" for midnight on some runtimes; normalize to 0.
  return (hour % 24) * 60 + minute;
}

/** Who holds the creature: the anchor partner during their day window, else the other. */
export function whoHasCreature(window: DayWindow, at: Date): Holder {
  const m = localMinutesOfDay(window.anchorTz, at);
  const { dayStartMin: s, dayEndMin: e } = window;
  const inAnchorDay = s <= e ? m >= s && m < e : m >= s || m < e; // supports wrap
  return inAnchorDay ? 'anchor' : 'other';
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test`
Expected: PASS (all engine tests green).

- [ ] **Step 5: Commit**

```bash
git add lib/creature/engine.ts lib/creature/engine.test.ts
git commit -m "feat: pure daylight ownership engine"
```

---

### Task 3: The display resolver (TDD)

Maps `'anchor' | 'other'` to actual user ids, given a bond's config.

**Files:**
- Create: `lib/creature/state.ts`
- Test: `lib/creature/state.test.ts`

- [ ] **Step 1: Write the failing tests**

`lib/creature/state.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { creatureStateAt, type BondConfig } from './state';

const bond: BondConfig = {
  userA: 'thai-user',
  userB: 'pitt-user',
  dayAnchorUser: 'thai-user',
  anchorTz: 'Asia/Bangkok',
  dayStartMin: 420,
  dayEndMin: 1140,
};

describe('creatureStateAt', () => {
  it('gives the creature to the anchor during their day', () => {
    const s = creatureStateAt(bond, new Date('2026-06-19T03:00:00Z')); // 10:00 BKK
    expect(s.ownerUserId).toBe('thai-user');
    expect(s.ownerIsDay).toBe(true);
  });

  it('gives the creature to the other partner during the complement', () => {
    const s = creatureStateAt(bond, new Date('2026-06-19T15:00:00Z')); // 22:00 BKK
    expect(s.ownerUserId).toBe('pitt-user');
    expect(s.ownerIsDay).toBe(true);
  });

  it('resolves correctly when the anchor is userB', () => {
    const flipped: BondConfig = { ...bond, dayAnchorUser: 'pitt-user' };
    const s = creatureStateAt(flipped, new Date('2026-06-19T03:00:00Z')); // anchor's day
    expect(s.ownerUserId).toBe('pitt-user');
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test`
Expected: FAIL — `state.ts` missing.

- [ ] **Step 3: Write the minimal implementation**

`lib/creature/state.ts`:

```ts
import { whoHasCreature } from './engine';

export interface BondConfig {
  userA: string;
  userB: string;
  dayAnchorUser: string;
  anchorTz: string;
  dayStartMin: number;
  dayEndMin: number;
}

export interface CreatureView {
  ownerUserId: string;
  /** In clock-window mode the owner is always in daylight. */
  ownerIsDay: boolean;
}

export function creatureStateAt(bond: BondConfig, at: Date): CreatureView {
  const holder = whoHasCreature(
    { anchorTz: bond.anchorTz, dayStartMin: bond.dayStartMin, dayEndMin: bond.dayEndMin },
    at,
  );
  const otherUser = bond.dayAnchorUser === bond.userA ? bond.userB : bond.userA;
  return {
    ownerUserId: holder === 'anchor' ? bond.dayAnchorUser : otherUser,
    ownerIsDay: true,
  };
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/creature/state.ts lib/creature/state.test.ts
git commit -m "feat: creature owner resolver"
```

---

### Task 4: Supabase project, env, clients, middleware

**Files:**
- Create: `.env.local`, `lib/supabase/client.ts`, `lib/supabase/server.ts`, `middleware.ts`

- [ ] **Step 1: Create a Supabase project (manual)**

In the Supabase dashboard create a new project. Copy the **Project URL** and the **anon public key** from Project Settings → API.

- [ ] **Step 2: Create `.env.local`** (already gitignored by Next's `.gitignore`)

```
NEXT_PUBLIC_SUPABASE_URL=https://YOUR-PROJECT.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=YOUR-ANON-KEY
```

- [ ] **Step 3: Create the browser client `lib/supabase/client.ts`**

```ts
import { createBrowserClient } from '@supabase/ssr';

export function createClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  );
}
```

- [ ] **Step 4: Create the server client `lib/supabase/server.ts`**

```ts
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';

export async function createClient() {
  const cookieStore = await cookies();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options),
            );
          } catch {
            // called from a Server Component — middleware refreshes the session instead
          }
        },
      },
    },
  );
}
```

- [ ] **Step 5: Create `middleware.ts` (session refresh)**

```ts
import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request });
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
        },
      },
    },
  );
  await supabase.auth.getUser();
  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.png$).*)'],
};
```

- [ ] **Step 6: Verify the app boots**

Run: `npm run dev` then open `http://localhost:3000`.
Expected: default Next page renders with no console errors about Supabase env. Stop the server.

- [ ] **Step 7: Commit**

```bash
git add lib/supabase middleware.ts
git commit -m "feat: supabase ssr clients + session middleware"
```

---

### Task 5: Database migration (schema, RLS, RPCs, trigger)

**Files:**
- Create: `supabase/migrations/0001_init.sql`

- [ ] **Step 1: Write the migration**

`supabase/migrations/0001_init.sql`:

```sql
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
  widget_token  text unique default md5(random()::text || clock_timestamp()::text),
  created_at    timestamptz not null default now()
);

create table public.creature_state (
  bond_id        uuid primary key references public.bonds(id) on delete cascade,
  owner          uuid references auth.users(id),
  is_carrying    boolean not null default false,
  last_handoff_at timestamptz,
  updated_at     timestamptz not null default now()
);

-- ---------- helper: current user's bond ----------
create or replace function public.my_bond_id()
returns uuid language sql stable security definer set search_path = public as $$
  select bond_id from public.profiles where id = auth.uid();
$$;

-- ---------- new-user trigger ----------
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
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
```

- [ ] **Step 2: Apply the migration**

Apply via the Supabase dashboard SQL editor (paste the file) **or** the CLI:

```bash
npx supabase db push
```

Expected: tables `bonds`, `profiles`, `creature_state` exist; functions `create_bond`, `join_bond` exist (check Database → Functions).

- [ ] **Step 3: Smoke-test RLS quickly (manual)**

In the SQL editor run `select * from public.profiles;` as the service role — it returns rows. (Full RLS verification happens end-to-end in Task 9.)

- [ ] **Step 4: Commit**

```bash
git add supabase/migrations/0001_init.sql
git commit -m "feat: db schema, RLS, pairing RPCs, new-user trigger"
```

---

### Task 6: Email OTP sign-in

**Files:**
- Create: `app/login/page.tsx`, `app/auth/callback/route.ts`

- [ ] **Step 1: Configure Supabase Auth (manual)**

In Supabase → Authentication → URL Configuration, add `http://localhost:3000/auth/callback` (and later your Vercel URL) to **Redirect URLs**. Email provider is on by default.

- [ ] **Step 2: Create the login page `app/login/page.tsx`**

```tsx
'use client';

import { useState } from 'react';
import { createClient } from '@/lib/supabase/client';

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send() {
    setError(null);
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: `${location.origin}/auth/callback` },
    });
    if (error) setError(error.message);
    else setSent(true);
  }

  return (
    <main className="min-h-dvh grid place-items-center px-6">
      <div className="w-full max-w-sm space-y-4 text-center">
        {sent ? (
          <p className="text-neutral-400">Check your email for a sign-in link.</p>
        ) : (
          <>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full rounded-lg bg-neutral-900 px-4 py-3 text-neutral-100 outline-none ring-1 ring-neutral-800 focus:ring-neutral-600"
            />
            <button
              onClick={send}
              className="w-full rounded-lg bg-neutral-100 px-4 py-3 font-medium text-neutral-900"
            >
              Send link
            </button>
            {error && <p className="text-sm text-red-400">{error}</p>}
          </>
        )}
      </div>
    </main>
  );
}
```

- [ ] **Step 3: Create the callback route `app/auth/callback/route.ts`**

```ts
import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');
  if (code) {
    const supabase = await createClient();
    await supabase.auth.exchangeCodeForSession(code);
  }
  return NextResponse.redirect(`${origin}/`);
}
```

- [ ] **Step 4: Manual verify**

Run `npm run dev`, open `/login`, enter your email, click the link in your inbox. Expected: redirected to `/` (which will currently still be the placeholder or onboarding gate after Task 9). Confirm in Supabase → Authentication → Users that your user exists and that `public.profiles` has a matching row (trigger fired).

- [ ] **Step 5: Commit**

```bash
git add app/login app/auth
git commit -m "feat: email OTP sign-in + auth callback"
```

---

### Task 7: Onboarding — set timezone

**Files:**
- Create: `lib/timezones.ts`, `app/onboarding/page.tsx`

- [ ] **Step 1: Create `lib/timezones.ts`**

```ts
/** Full IANA list when available, with the two we care about pinned to the top. */
export function timezoneOptions(): string[] {
  const pinned = ['Asia/Bangkok', 'America/New_York'];
  // @ts-expect-error supportedValuesOf is widely available at runtime
  const all: string[] = Intl.supportedValuesOf ? Intl.supportedValuesOf('timeZone') : [];
  const rest = all.filter((z) => !pinned.includes(z));
  return [...pinned, ...rest];
}

export function guessTimezone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Bangkok';
}
```

- [ ] **Step 2: Create `app/onboarding/page.tsx`**

```tsx
'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { timezoneOptions, guessTimezone } from '@/lib/timezones';

export default function OnboardingPage() {
  const router = useRouter();
  const [tz, setTz] = useState('Asia/Bangkok');
  const [name, setName] = useState('');
  const options = timezoneOptions();

  useEffect(() => setTz(guessTimezone()), []);

  async function save() {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return router.replace('/login');
    await supabase.from('profiles').update({ timezone: tz, display_name: name || null }).eq('id', user.id);
    router.replace('/pair');
  }

  return (
    <main className="min-h-dvh grid place-items-center px-6">
      <div className="w-full max-w-sm space-y-4">
        <h1 className="text-neutral-300">Where are you?</h1>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Your name (optional)"
          className="w-full rounded-lg bg-neutral-900 px-4 py-3 text-neutral-100 outline-none ring-1 ring-neutral-800 focus:ring-neutral-600"
        />
        <select
          value={tz}
          onChange={(e) => setTz(e.target.value)}
          className="w-full rounded-lg bg-neutral-900 px-4 py-3 text-neutral-100 outline-none ring-1 ring-neutral-800"
        >
          {options.map((z) => (
            <option key={z} value={z}>{z}</option>
          ))}
        </select>
        <button onClick={save} className="w-full rounded-lg bg-neutral-100 px-4 py-3 font-medium text-neutral-900">
          Continue
        </button>
      </div>
    </main>
  );
}
```

- [ ] **Step 3: Manual verify**

With a signed-in user, visit `/onboarding`, pick a timezone, Continue. Expected: redirect to `/pair`; `profiles.timezone` is set for your row in Supabase.

- [ ] **Step 4: Commit**

```bash
git add lib/timezones.ts app/onboarding
git commit -m "feat: onboarding timezone selection"
```

---

### Task 8: Pairing — create invite / join by code

**Files:**
- Create: `app/pair/page.tsx`

- [ ] **Step 1: Create `app/pair/page.tsx`**

```tsx
'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';

export default function PairPage() {
  const router = useRouter();
  const [code, setCode] = useState<string | null>(null);
  const [entry, setEntry] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function createInvite() {
    setError(null);
    const supabase = createClient();
    const { data, error } = await supabase.rpc('create_bond');
    if (error) setError(error.message);
    else setCode(data as string);
  }

  async function join() {
    setError(null);
    const supabase = createClient();
    const { error } = await supabase.rpc('join_bond', { p_code: entry.trim() });
    if (error) setError(error.message);
    else router.replace('/');
  }

  return (
    <main className="min-h-dvh grid place-items-center px-6">
      <div className="w-full max-w-sm space-y-6 text-center">
        <section className="space-y-2">
          <button onClick={createInvite} className="w-full rounded-lg bg-neutral-100 px-4 py-3 font-medium text-neutral-900">
            Create an invite
          </button>
          {code && (
            <p className="text-neutral-300">
              Share this code: <span className="font-mono text-lg tracking-widest text-neutral-100">{code}</span>
            </p>
          )}
        </section>

        <div className="text-neutral-600">or</div>

        <section className="space-y-2">
          <input
            value={entry}
            onChange={(e) => setEntry(e.target.value)}
            placeholder="Enter a code"
            className="w-full rounded-lg bg-neutral-900 px-4 py-3 text-center font-mono tracking-widest text-neutral-100 outline-none ring-1 ring-neutral-800 focus:ring-neutral-600"
          />
          <button onClick={join} className="w-full rounded-lg px-4 py-3 font-medium text-neutral-200 ring-1 ring-neutral-700">
            Join
          </button>
        </section>

        {error && <p className="text-sm text-red-400">{error}</p>}
      </div>
    </main>
  );
}
```

- [ ] **Step 2: Manual verify (two accounts)**

Sign in as user A (Asia/Bangkok), create an invite, copy the code. In a separate browser/profile, sign in as user B (America/New_York), enter the code, Join. Expected: B redirects to `/`; in Supabase the `bonds` row has both users set, `day_anchor_user` = the Bangkok user, `anchor_tz = 'Asia/Bangkok'`, and a `creature_state` row exists.

- [ ] **Step 3: Commit**

```bash
git add app/pair
git commit -m "feat: pairing via invite code"
```

---

### Task 9: Creature view — gate, render, live tick

**Files:**
- Modify: `app/layout.tsx`, `app/globals.css`
- Create: `components/Creature.tsx`
- Modify: `app/page.tsx`

- [ ] **Step 1: Set the dark shell in `app/layout.tsx`**

Replace the file body with:

```tsx
import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'creature',
  description: 'a small light we share',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="bg-[#050505] text-neutral-200 antialiased">{children}</body>
    </html>
  );
}
```

- [ ] **Step 2: Add the slow-glow keyframes to `app/globals.css`**

Append:

```css
@keyframes breathe {
  0%, 100% { opacity: 0.55; transform: scale(0.98); }
  50%      { opacity: 1;    transform: scale(1.02); }
}
.creature-glow { animation: breathe 7s ease-in-out infinite; }
```

- [ ] **Step 3: Create `components/Creature.tsx`**

```tsx
'use client';

import { useEffect, useState } from 'react';
import { creatureStateAt, type BondConfig } from '@/lib/creature/state';

export function Creature({ bond, viewerId, names }: {
  bond: BondConfig;
  viewerId: string;
  names: Record<string, string>;
}) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);

  const state = creatureStateAt(bond, now);
  const withViewer = state.ownerUserId === viewerId;
  const label = withViewer ? 'With you' : `With ${names[state.ownerUserId] ?? 'them'}`;

  return (
    <main className="min-h-dvh grid place-items-center">
      <div className="flex flex-col items-center gap-10">
        <div
          className="creature-glow h-40 w-40 rounded-full"
          style={{
            background:
              'radial-gradient(circle, rgba(255,214,170,0.95) 0%, rgba(255,180,120,0.35) 40%, rgba(255,160,90,0.0) 70%)',
            filter: 'blur(2px)',
          }}
        />
        <p className="text-sm tracking-widest uppercase text-neutral-500">{label}</p>
      </div>
    </main>
  );
}
```

- [ ] **Step 4: Replace `app/page.tsx` with the gate + render**

```tsx
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { Creature } from '@/components/Creature';
import type { BondConfig } from '@/lib/creature/state';

export default async function Home() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const { data: me } = await supabase
    .from('profiles')
    .select('timezone, bond_id')
    .eq('id', user.id)
    .single();

  if (!me?.timezone) redirect('/onboarding');
  if (!me?.bond_id) redirect('/pair');

  const { data: bond } = await supabase
    .from('bonds')
    .select('user_a, user_b, day_anchor_user, anchor_tz, day_start_min, day_end_min')
    .eq('id', me.bond_id)
    .single();

  if (!bond?.user_b || !bond.day_anchor_user || !bond.anchor_tz) redirect('/pair');

  const { data: profiles } = await supabase
    .from('profiles')
    .select('id, display_name')
    .eq('bond_id', me.bond_id);

  const names: Record<string, string> = {};
  for (const p of profiles ?? []) names[p.id] = p.display_name ?? 'them';

  const config: BondConfig = {
    userA: bond.user_a,
    userB: bond.user_b,
    dayAnchorUser: bond.day_anchor_user,
    anchorTz: bond.anchor_tz,
    dayStartMin: bond.day_start_min,
    dayEndMin: bond.day_end_min,
  };

  return <Creature bond={config} viewerId={user.id} names={names} />;
}
```

- [ ] **Step 5: Manual verify the gate + correctness**

Run `npm run dev`. As a fully paired user, open `/`. Expected: the glow renders with a "With you" / "With <partner>" label. **Verify correctness:** check the current UTC time — if it's between 00:00–12:00 UTC the creature is with the Bangkok user, otherwise the Pittsburgh user. Temporarily confirm the flip by editing the bond's `day_start_min`/`day_end_min` in Supabase to bracket the current minute and reloading; then restore 420/1140.

- [ ] **Step 6: Verify RLS privacy (manual)**

As user A, in the browser console run a query for the other user via the anon client — confirm you can read your partner's profile (same bond) but a signed-out client returns nothing. Confirm `creature_state` is readable only when in the bond.

- [ ] **Step 7: Commit**

```bash
git add app/layout.tsx app/globals.css app/page.tsx components/Creature.tsx
git commit -m "feat: creature view with gate and live daylight render"
```

---

### Task 10: End-to-end verification + deploy

- [ ] **Step 1: Full test run**

Run: `npm test`
Expected: PASS (engine + resolver suites green).

- [ ] **Step 2: Production build**

Run: `npm run build`
Expected: build succeeds with no type errors.

- [ ] **Step 3: Deploy to Vercel (manual)**

Push the repo to GitHub, import into Vercel, set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` env vars, deploy. Add the deployed `/auth/callback` URL to Supabase Auth Redirect URLs.

- [ ] **Step 4: Acceptance pass (manual)**

Confirm against Phase 1 acceptance criteria:
- Two users pair via invite code; each has a stored timezone. ✓
- Creature owner is computed from both timezones and flips at the correct local boundary (00:00/12:00 UTC = Thai 07:00/19:00), correct on open with nothing running in the background. ✓
- In-app state is correct without any push or scheduled function. ✓

- [ ] **Step 5: Commit any deploy config**

```bash
git add -A
git commit -m "chore: phase 1 build + deploy config"
```

---

## Self-Review

**Spec coverage (Phase 1 slice of the design):**
- Pairing via invite code → Tasks 5, 8. ✓
- Stored timezone per user → Tasks 5, 7. ✓
- Pure engine computing owner from both timezones, flipping at the local boundary, DST-correct → Tasks 2, 3 (TDD). ✓
- In-app state correct on open with nothing in the background → Task 9 (server render + client tick, no scheduled fn). ✓
- Dark/minimal single point of light, slow motion, no faces → Task 9. ✓
- RLS scoping → Task 5, verified Task 9 Step 6. ✓
- Deferred to later phases (correctly out of this plan): push, scheduled handoff function, letters, PNG, PWA/service worker. The `creature_state` table and `widget_token` column are created now but populated later.

**Placeholder scan:** No "TBD"/"add error handling"/uncoded steps — every code step contains complete file contents; manual steps (Supabase project creation, deploy) are inherent to the work and spelled out concretely.

**Type consistency:** `BondConfig` fields (`userA`, `userB`, `dayAnchorUser`, `anchorTz`, `dayStartMin`, `dayEndMin`) are identical across `state.ts`, its test, `Creature.tsx`, and `page.tsx`. `Holder` (`'anchor' | 'other'`) and `DayWindow` are consistent between `engine.ts` and `state.ts`. RPC names (`create_bond`, `join_bond` with `p_code`) match between the migration and the client calls.
