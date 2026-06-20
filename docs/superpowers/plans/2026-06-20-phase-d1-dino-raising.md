# Phase D1 — Dinosaur Raising (in-app) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the shared creature into a cute dinosaur the two partners raise together — a per-bond growth value that only ever rises (driven by mutual daily presence and two feeds a day), a separate recovering "liveliness" so neglect only dims, and a stage-based Dino render — all server-authoritative and re-derived on the client, keeping the existing daylight handoff intact.

**Architecture:** Extend the existing pure-function core. A new dependency-free module `lib/creature/growth.ts` (TDD, like `engine.ts`) maps growth points → stage, computes liveliness from recency, and decides the morning/night feed slot. A forward migration (`0002_dino.sql`) adds columns to `creature_state`/`profiles`; two `SECURITY DEFINER` RPCs (`touch_presence`, `feed_dino`) are the only writers. The client calls `touch_presence()` on open, derives stage/liveliness locally, and renders a stage-driven SVG dino with a feed tap.

**Tech Stack:** Next.js 16 (App Router), React 19, TypeScript, Tailwind v4, `@supabase/supabase-js`, `@supabase/ssr`, Vitest.

## Global Constraints

- **Never hardcode UTC handoff times; never add a date library.** Extend the pure `Intl`-based engine. (CLAUDE.md)
- **TDD is mandatory for `lib/creature/growth.ts`** — it joins `engine.ts` as a correctness-critical pure module. UI and SQL are verified by `npm run build`, `npm run lint`, and manual Supabase/browser checks (this repo unit-tests only the pure core, matching Phase 1).
- **All writes to `creature_state` and to the new `profiles.last_present_date` column go through `SECURITY DEFINER` RPCs — never client table writes.** Clients may still only update `profiles.timezone`/`display_name` (column grant in `0001`); the new column inherits that restriction automatically.
- **Growth never decreases.** No code path subtracts from `growth_points` or moves a stage backward.
- **No metering.** No XP bars, growth numbers, feed counts, streaks, or logs shown to either partner. Growth is felt through the dino changing form and an occasional stage-up moment.
- **Never dies / never sad / never guilts.** Low liveliness renders as "asleep/dim," never sick or sad; an already-fed feed tap is a contented pet, never an error.
- **Edit `0001_init.sql` never.** Schema changes ship as new forward migrations.
- Next.js 16 specifics: `cookies()` is async; server client via `await createClient()`; this is NOT training-data Next.js (see `@AGENTS.md`).

---

## File structure (locked here)

```
lib/creature/
  growth.ts            # NEW pure: STAGES, stageAt, livelinessAt, feedSlotAt, bondDay, canFeed, constants, DinoSnapshot
  growth.test.ts       # NEW vitest
components/
  dinoArt.tsx          # NEW: SVG-per-stage art (the swappable art layer)
  Dino.tsx             # NEW client: renders dinoArt by stage + liveliness, handles feed tap
  Creature.tsx         # MODIFY: call touch_presence on open, derive stage/liveliness, feed, stage-up
app/
  page.tsx             # MODIFY: also read creature_state, pass initial DinoSnapshot to Creature
supabase/migrations/
  0002_dino.sql        # NEW: columns on creature_state + profiles, touch_presence + feed_dino RPCs
```

**Tunable constants (defaults; live in `growth.ts`; SQL values must mirror the GP defaults):**
`PRESENCE_BONUS_GP = 1`, `FEED_GP = 1`, `LIVELINESS_WINDOW_MS = 3 days`, and the `STAGES` thresholds below. With at most 3 GP/day, these make adulthood take weeks and elder months — "a real journey."

---

### Task 1: Growth engine — stages + liveliness

**Files:**
- Create: `lib/creature/growth.ts`
- Test: `lib/creature/growth.test.ts`

**Interfaces:**
- Consumes: nothing (pure).
- Produces:
  - `interface Stage { name: string; index: number; minGp: number }`
  - `const STAGES: Stage[]` (ascending by `minGp`, first is `minGp: 0`)
  - `function stageAt(gp: number): Stage`
  - `const PRESENCE_BONUS_GP: number`, `const FEED_GP: number`, `const LIVELINESS_WINDOW_MS: number`
  - `function livelinessAt(lastTendedAt: Date | null, now: Date): number` (0..1)

- [ ] **Step 1: Write the failing tests**

Create `lib/creature/growth.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { STAGES, stageAt, livelinessAt, LIVELINESS_WINDOW_MS } from './growth';

describe('STAGES', () => {
  it('is ascending and starts at 0', () => {
    expect(STAGES[0].minGp).toBe(0);
    for (let i = 1; i < STAGES.length; i++) {
      expect(STAGES[i].minGp).toBeGreaterThan(STAGES[i - 1].minGp);
      expect(STAGES[i].index).toBe(i);
    }
  });
});

describe('stageAt', () => {
  it('returns the egg at 0 GP', () => {
    expect(stageAt(0).name).toBe('egg');
    expect(stageAt(0).index).toBe(0);
  });

  it('returns the highest stage whose threshold is met', () => {
    const second = STAGES[1];
    expect(stageAt(second.minGp).index).toBe(1);
    expect(stageAt(second.minGp - 1).index).toBe(0);
  });

  it('clamps to the final stage for very high GP and never goes backward', () => {
    const last = STAGES[STAGES.length - 1];
    expect(stageAt(last.minGp).index).toBe(last.index);
    expect(stageAt(last.minGp + 100000).index).toBe(last.index);
    // monotonic: stage index never decreases as gp rises
    let prev = -1;
    for (let gp = 0; gp <= last.minGp + 10; gp++) {
      const idx = stageAt(gp).index;
      expect(idx).toBeGreaterThanOrEqual(prev);
      prev = idx;
    }
  });

  it('treats negative/garbage GP as the egg, never crashing', () => {
    expect(stageAt(-5).index).toBe(0);
  });
});

describe('livelinessAt', () => {
  const t0 = new Date('2026-06-20T00:00:00Z');

  it('is full (1) for a never-tended dino', () => {
    expect(livelinessAt(null, t0)).toBe(1);
  });

  it('is full right after tending and decays toward 0 over the window', () => {
    expect(livelinessAt(t0, t0)).toBe(1);
    const half = new Date(t0.getTime() + LIVELINESS_WINDOW_MS / 2);
    expect(livelinessAt(t0, half)).toBeCloseTo(0.5, 5);
  });

  it('clamps to 0 past the window and never goes negative', () => {
    const past = new Date(t0.getTime() + LIVELINESS_WINDOW_MS * 3);
    expect(livelinessAt(t0, past)).toBe(0);
  });

  it('recovers instantly when tended again (monotonic recovery, never sad-locked)', () => {
    const later = new Date(t0.getTime() + LIVELINESS_WINDOW_MS * 2); // fully dozed
    expect(livelinessAt(t0, later)).toBe(0);
    expect(livelinessAt(later, later)).toBe(1); // tended now -> bright again
  });

  it('clamps to 1 if lastTendedAt is in the future (clock skew)', () => {
    const future = new Date(t0.getTime() + 1000);
    expect(livelinessAt(future, t0)).toBe(1);
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run lib/creature/growth.test.ts`
Expected: FAIL — `Cannot find module './growth'` / exports undefined.

- [ ] **Step 3: Write the minimal implementation**

Create `lib/creature/growth.ts`:

```ts
// Pure, dependency-free growth core. Joins engine.ts as a correctness-critical
// module: growth points -> stage (monotonic), and a separate recovering
// "liveliness" so neglect only dims and never reduces progress.

export interface Stage {
  name: string;
  index: number;
  minGp: number;
}

/** Ascending by minGp; first stage is the egg at 0. Thresholds are tunable. */
export const STAGES: Stage[] = [
  { name: 'egg', index: 0, minGp: 0 },
  { name: 'hatchling', index: 1, minGp: 6 },
  { name: 'juvenile', index: 2, minGp: 21 },
  { name: 'teen', index: 3, minGp: 60 },
  { name: 'adult', index: 4, minGp: 150 },
  { name: 'elder', index: 5, minGp: 360 },
];

/** GP granted once per bond-day when both partners show up. */
export const PRESENCE_BONUS_GP = 1;
/** GP granted per feed (capped at two feeds/bond-day by the slot rule). */
export const FEED_GP = 1;
/** Time of no tending after which liveliness reaches 0 (the dino fully dozes). */
export const LIVELINESS_WINDOW_MS = 3 * 24 * 60 * 60 * 1000;

/** Highest stage whose threshold is met. Never maps backward; clamps both ends. */
export function stageAt(gp: number): Stage {
  let current = STAGES[0];
  for (const s of STAGES) {
    if (gp >= s.minGp) current = s;
  }
  return current;
}

/** Current mood in [0,1] from recency of tending. Recovers instantly on tend;
 *  never affects growth points or stage. */
export function livelinessAt(lastTendedAt: Date | null, now: Date): number {
  if (!lastTendedAt) return 1;
  const elapsed = now.getTime() - lastTendedAt.getTime();
  if (elapsed <= 0) return 1;
  const v = 1 - elapsed / LIVELINESS_WINDOW_MS;
  return Math.max(0, Math.min(1, v));
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run lib/creature/growth.test.ts`
Expected: PASS (all `STAGES`/`stageAt`/`livelinessAt` tests green).

- [ ] **Step 5: Commit**

```bash
git add lib/creature/growth.ts lib/creature/growth.test.ts
git commit -m "feat(growth): stages + liveliness pure core (TDD)"
```

---

### Task 2: Growth engine — feed slots (morning/night)

**Files:**
- Modify: `lib/creature/growth.ts`
- Test: `lib/creature/growth.test.ts` (append)

**Interfaces:**
- Consumes: `localMinutesOfDay` from `lib/creature/engine.ts`.
- Produces:
  - `type FeedSlot = 'morning' | 'night'`
  - `function feedSlotAt(anchorTz: string, at: Date): FeedSlot` (morning = anchor-tz 00:00–11:59)
  - `function bondDay(anchorTz: string, at: Date): string` (`'YYYY-MM-DD'` in `anchorTz`)
  - `function canFeed(fedMorningOn: string | null, fedNightOn: string | null, anchorTz: string, at: Date): boolean`
  - `interface DinoSnapshot { growthPoints: number; fedMorningOn: string | null; fedNightOn: string | null; lastTendedAt: string | null }`

- [ ] **Step 1: Write the failing tests**

Append to `lib/creature/growth.test.ts`:

```ts
import { feedSlotAt, bondDay, canFeed } from './growth';

const BKK = 'Asia/Bangkok'; // UTC+7, no DST

describe('feedSlotAt (anchor-tz noon split)', () => {
  it('is morning before anchor-tz noon, night at/after noon', () => {
    expect(feedSlotAt(BKK, new Date('2026-06-20T04:59:00Z'))).toBe('morning'); // 11:59 BKK
    expect(feedSlotAt(BKK, new Date('2026-06-20T05:00:00Z'))).toBe('night');   // 12:00 BKK
    expect(feedSlotAt(BKK, new Date('2026-06-19T18:00:00Z'))).toBe('morning'); // 01:00 BKK
  });
});

describe('bondDay (anchor-tz calendar date)', () => {
  it('formats the local date in the anchor timezone', () => {
    expect(bondDay(BKK, new Date('2026-06-20T12:00:00Z'))).toBe('2026-06-20'); // 19:00 BKK
    // 23:30 UTC is already the next day in BKK (06:30 +1)
    expect(bondDay(BKK, new Date('2026-06-20T23:30:00Z'))).toBe('2026-06-21');
  });
});

describe('canFeed (two slots per bond-day)', () => {
  const at = new Date('2026-06-20T03:00:00Z'); // 10:00 BKK -> morning, bond-day 2026-06-20

  it('allows a feed when this slot has not been used today', () => {
    expect(canFeed(null, null, BKK, at)).toBe(true);
    expect(canFeed('2026-06-19', null, BKK, at)).toBe(true); // yesterday's morning doesn't block
  });

  it('blocks a second feed in the same slot on the same bond-day', () => {
    expect(canFeed('2026-06-20', null, BKK, at)).toBe(false); // morning already used today
  });

  it('the night slot is independent of the morning slot', () => {
    const night = new Date('2026-06-20T13:00:00Z'); // 20:00 BKK -> night
    expect(canFeed('2026-06-20', null, BKK, night)).toBe(true);  // morning used, night free
    expect(canFeed('2026-06-20', '2026-06-20', BKK, night)).toBe(false); // both used
  });

  it('resets the next bond-day', () => {
    const tomorrow = new Date('2026-06-21T03:00:00Z'); // 10:00 BKK next day -> morning
    expect(canFeed('2026-06-20', '2026-06-20', BKK, tomorrow)).toBe(true);
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run lib/creature/growth.test.ts`
Expected: FAIL — `feedSlotAt`/`bondDay`/`canFeed` not exported.

- [ ] **Step 3: Write the minimal implementation**

Append to `lib/creature/growth.ts` (add the import at the top of the file):

```ts
import { localMinutesOfDay } from './engine';

export type FeedSlot = 'morning' | 'night';

/** Snapshot the client derives from a creature_state row (camelCase). */
export interface DinoSnapshot {
  growthPoints: number;
  fedMorningOn: string | null; // 'YYYY-MM-DD' (anchor-tz) or null
  fedNightOn: string | null;
  lastTendedAt: string | null; // ISO timestamp or null
}

/** Morning before anchor-tz noon, night at/after. Shared boundary for both partners. */
export function feedSlotAt(anchorTz: string, at: Date): FeedSlot {
  return localMinutesOfDay(anchorTz, at) < 720 ? 'morning' : 'night';
}

/** Calendar date 'YYYY-MM-DD' in the anchor timezone — the unambiguous bond-day. */
export function bondDay(anchorTz: string, at: Date): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: anchorTz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(at);
  const y = parts.find((p) => p.type === 'year')!.value;
  const m = parts.find((p) => p.type === 'month')!.value;
  const d = parts.find((p) => p.type === 'day')!.value;
  return `${y}-${m}-${d}`;
}

/** True iff the current slot has not yet been fed on the current bond-day. */
export function canFeed(
  fedMorningOn: string | null,
  fedNightOn: string | null,
  anchorTz: string,
  at: Date,
): boolean {
  const today = bondDay(anchorTz, at);
  const usedOn = feedSlotAt(anchorTz, at) === 'morning' ? fedMorningOn : fedNightOn;
  return usedOn !== today;
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run lib/creature/growth.test.ts`
Expected: PASS. Then run the full suite to confirm nothing regressed: `npx vitest run` → all files pass (engine + state + growth).

- [ ] **Step 5: Commit**

```bash
git add lib/creature/growth.ts lib/creature/growth.test.ts
git commit -m "feat(growth): morning/night feed-slot logic (TDD)"
```

---

### Task 3: Migration — dino columns

**Files:**
- Create: `supabase/migrations/0002_dino.sql`

**Interfaces:**
- Produces: columns `creature_state.growth_points`, `.fed_morning_on`, `.fed_night_on`, `.last_tended_at`, `.presence_award_date`; and `profiles.last_present_date`.

- [ ] **Step 1: Write the migration (columns only)**

Create `supabase/migrations/0002_dino.sql`:

```sql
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
```

- [ ] **Step 2: Verify it applies (manual)**

In the Supabase SQL Editor, run the file. Expected: `ALTER TABLE` succeeds twice. Sanity check:

```sql
select column_name from information_schema.columns
where table_name = 'creature_state' and column_name = 'growth_points';
```
Expected: one row. (If you have no Supabase project handy yet, this is part of the manual run steps; the column names must exactly match those used by the RPCs in Task 4 and the client in Task 7.)

- [ ] **Step 3: Commit**

```bash
git add supabase/migrations/0002_dino.sql
git commit -m "feat(db): dino growth + feed-slot columns"
```

---

### Task 4: RPCs — touch_presence + feed_dino

**Files:**
- Modify: `supabase/migrations/0002_dino.sql` (append the two functions)

**Interfaces:**
- Consumes: columns from Task 3; existing `my_bond_id()`, `bonds`, `profiles`.
- Produces: `touch_presence() returns public.creature_state`, `feed_dino() returns public.creature_state` (both `SECURITY DEFINER`, granted to `authenticated`). The GP increments (`+1`) mirror `PRESENCE_BONUS_GP`/`FEED_GP` in `growth.ts`. The morning/night split (`hour < 12` in `anchor_tz`) mirrors `feedSlotAt`.

- [ ] **Step 1: Append the RPCs to the migration**

Append to `supabase/migrations/0002_dino.sql`:

```sql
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
  v_award   date;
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
  select presence_award_date into v_award from creature_state where bond_id = v_bond;

  if v_a_date = v_today and v_b_date = v_today and v_award is distinct from v_today then
    update creature_state
       set growth_points       = growth_points + 1,
           presence_award_date = v_today,
           last_tended_at      = now()
     where bond_id = v_bond;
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
  v_today date;
  v_slot  text;
  v_row   public.creature_state%rowtype;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  select bond_id into v_bond from profiles where id = v_uid;
  if v_bond is null then raise exception 'no bond'; end if;
  select anchor_tz into v_tz from bonds where id = v_bond;
  if v_tz is null then raise exception 'bond not configured'; end if;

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
```

- [ ] **Step 2: Verify the RPC behavior (manual SQL)**

Apply the appended SQL in the Supabase SQL Editor. With a complete, paired bond, run as one partner:

```sql
select growth_points, fed_morning_on, fed_night_on from public.feed_dino();
-- feed again immediately in the same slot:
select growth_points, fed_morning_on, fed_night_on from public.feed_dino();
```
Expected: the first call increases `growth_points` by 1 and sets the slot's date to today; the **second call returns the same `growth_points`** (no-op, idempotent per slot). Confirm no error is raised. The `canFeed` unit tests in Task 2 cover the decision logic.

- [ ] **Step 3: Commit**

```bash
git add supabase/migrations/0002_dino.sql
git commit -m "feat(db): touch_presence + feed_dino RPCs (definer, idempotent)"
```

---

### Task 5: Dino art layer (SVG per stage)

**Files:**
- Create: `components/dinoArt.tsx`

**Interfaces:**
- Consumes: `Stage` from `lib/creature/growth.ts`.
- Produces: `function dinoArt(stage: Stage): ReactNode` — an SVG sized to a 160×160 box, the swappable placeholder art (egg, then a dino that grows with `stage.index`). Replaceable later by sprites without touching `Dino.tsx`.

- [ ] **Step 1: Write the art module**

Create `components/dinoArt.tsx`:

```tsx
import type { ReactNode } from 'react';
import type { Stage } from '@/lib/creature/growth';

// Code-drawn placeholder art (the "hybrid" layer). Warm, calm, no sad/sick
// states. The egg is a special case; later stages share one parameterized dino
// that grows with stage.index. Swap this file for real sprites later.
const GLOW = 'rgba(255,214,170,0.95)';
const BODY = '#f0b27a';
const BODY_DK = '#d68b4a';
const EGG = '#f3ddc2';

export function dinoArt(stage: Stage): ReactNode {
  if (stage.index === 0) {
    return (
      <svg viewBox="0 0 160 160" width="160" height="160" aria-hidden>
        <ellipse cx="80" cy="92" rx="42" ry="54" fill={EGG} />
        <ellipse cx="68" cy="78" rx="9" ry="13" fill="#fff" opacity="0.5" />
        <circle cx="92" cy="104" r="6" fill={BODY} opacity="0.55" />
        <circle cx="74" cy="116" r="4" fill={BODY} opacity="0.55" />
      </svg>
    );
  }
  // Grow with stage: scale up and lengthen the neck/tail as index rises.
  const s = 0.7 + stage.index * 0.12; // 0.82 .. 1.3
  return (
    <svg viewBox="0 0 160 160" width="160" height="160" aria-hidden>
      <g transform={`translate(80 96) scale(${s}) translate(-80 -96)`}>
        {/* tail */}
        <path d="M44 104 Q22 100 30 120 Q40 112 52 110 Z" fill={BODY_DK} />
        {/* body */}
        <ellipse cx="78" cy="104" rx="34" ry="24" fill={BODY} />
        {/* legs */}
        <rect x="66" y="118" width="9" height="16" rx="4" fill={BODY_DK} />
        <rect x="86" y="118" width="9" height="16" rx="4" fill={BODY_DK} />
        {/* neck + head */}
        <path d="M96 96 Q108 70 96 58 Q114 60 116 80 Q116 96 104 102 Z" fill={BODY} />
        <circle cx="106" cy="64" r="16" fill={BODY} />
        {/* eye (a single friendly dot — calm, not cartoonish) */}
        <circle cx="112" cy="60" r="3" fill="#3a2a1a" />
        {/* soft glow seed */}
        <circle cx="78" cy="100" r="6" fill={GLOW} opacity="0.5" />
      </g>
    </svg>
  );
}
```

- [ ] **Step 2: Verify it compiles**

Run: `npm run build`
Expected: build succeeds (TypeScript clean). `dinoArt` is referenced in Task 6, so a standalone build here only type-checks the module.

- [ ] **Step 3: Commit**

```bash
git add components/dinoArt.tsx
git commit -m "feat(dino): code-drawn SVG art layer per stage"
```

---

### Task 6: Dino component (render + feed tap)

**Files:**
- Create: `components/Dino.tsx`

**Interfaces:**
- Consumes: `dinoArt` (Task 5), `Stage` from `growth.ts`.
- Produces: `function Dino(props: { stage: Stage; liveliness: number; canFeedNow: boolean; justGrew: boolean; onFeed: () => void }): JSX.Element`.

- [ ] **Step 1: Write the component**

Create `components/Dino.tsx`:

```tsx
'use client';

import type { Stage } from '@/lib/creature/growth';
import { dinoArt } from './dinoArt';

export function Dino({
  stage,
  liveliness,
  canFeedNow,
  justGrew,
  onFeed,
}: {
  stage: Stage;
  liveliness: number;
  canFeedNow: boolean;
  justGrew: boolean;
  onFeed: () => void;
}) {
  // Low liveliness reads as "asleep/dim" — never sad or sick. Opacity floors at
  // 0.45 so the dino is always present, just dozing.
  const brightness = 0.45 + liveliness * 0.55;

  return (
    <button
      type="button"
      onClick={onFeed}
      aria-label={canFeedNow ? 'Feed the dino' : 'Pet the dino'}
      className="relative grid place-items-center bg-transparent border-0 cursor-pointer outline-none"
    >
      <div
        className="creature-glow transition-opacity duration-700"
        style={{ opacity: brightness }}
      >
        {dinoArt(stage)}
      </div>
      {justGrew && (
        <span className="pointer-events-none absolute -top-2 text-lg select-none animate-pulse">
          ✨
        </span>
      )}
    </button>
  );
}
```

- [ ] **Step 2: Verify it compiles**

Run: `npm run build` then `npm run lint`
Expected: both succeed (used by Task 7; this confirms types/lint of the component).

- [ ] **Step 3: Commit**

```bash
git add components/Dino.tsx
git commit -m "feat(dino): Dino component with feed tap + stage-up sparkle"
```

---

### Task 7: Wire it together (page + Creature)

**Files:**
- Modify: `app/page.tsx`
- Modify: `components/Creature.tsx`

**Interfaces:**
- Consumes: `touch_presence`/`feed_dino` RPCs (Task 4); `stageAt`, `livelinessAt`, `canFeed`, `DinoSnapshot` (Tasks 1–2); `Dino` (Task 6); existing `creatureStateAt` for the daylight label.
- Produces: the running in-app raising experience.

- [ ] **Step 1: Read the initial snapshot in the gate**

In `app/page.tsx`, after the `bond` fetch and before building `config`, add a read of the creature_state row, and pass it down. Add this query (RLS policy "read bond creature_state" already allows it):

```tsx
  const { data: dino } = await supabase
    .from('creature_state')
    .select('growth_points, fed_morning_on, fed_night_on, last_tended_at')
    .eq('bond_id', me.bond_id)
    .single();

  const initialDino = {
    growthPoints: dino?.growth_points ?? 0,
    fedMorningOn: dino?.fed_morning_on ?? null,
    fedNightOn: dino?.fed_night_on ?? null,
    lastTendedAt: dino?.last_tended_at ?? null,
  };
```

Then change the render line to pass it:

```tsx
  return (
    <Creature
      bond={config}
      viewerId={user.id}
      names={names}
      initialNow={initialNow}
      initialDino={initialDino}
    />
  );
```

- [ ] **Step 2: Rewrite `components/Creature.tsx` to raise the dino**

Replace the entire file with:

```tsx
'use client';

import { useEffect, useRef, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { creatureStateAt, type BondConfig } from '@/lib/creature/state';
import {
  stageAt,
  livelinessAt,
  canFeed,
  type DinoSnapshot,
} from '@/lib/creature/growth';
import { Dino } from './Dino';

function snapFromRow(row: {
  growth_points: number;
  fed_morning_on: string | null;
  fed_night_on: string | null;
  last_tended_at: string | null;
}): DinoSnapshot {
  return {
    growthPoints: row.growth_points,
    fedMorningOn: row.fed_morning_on,
    fedNightOn: row.fed_night_on,
    lastTendedAt: row.last_tended_at,
  };
}

export function Creature({
  bond,
  viewerId,
  names,
  initialNow,
  initialDino,
}: {
  bond: BondConfig;
  viewerId: string;
  names: Record<string, string>;
  initialNow: number;
  initialDino: DinoSnapshot;
}) {
  const [now, setNow] = useState(() => new Date(initialNow));
  const [dino, setDino] = useState<DinoSnapshot>(initialDino);
  const [justGrew, setJustGrew] = useState(false);
  const prevStageIndex = useRef(stageAt(initialDino.growthPoints).index);

  // Tick the clock so liveliness/daylight stay correct without a reload.
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);

  // On open: record presence (may grant the daily mutual bonus) and refresh state.
  useEffect(() => {
    (async () => {
      const supabase = createClient();
      const { data } = await supabase.rpc('touch_presence');
      if (data) applySnapshot(snapFromRow(data));
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function applySnapshot(next: DinoSnapshot) {
    const grew = stageAt(next.growthPoints).index > prevStageIndex.current;
    prevStageIndex.current = stageAt(next.growthPoints).index;
    setDino(next);
    if (grew) {
      setJustGrew(true);
      setTimeout(() => setJustGrew(false), 4000);
    }
  }

  async function feed() {
    const supabase = createClient();
    const { data } = await supabase.rpc('feed_dino');
    if (data) applySnapshot(snapFromRow(data));
  }

  const stage = stageAt(dino.growthPoints);
  const liveliness = livelinessAt(
    dino.lastTendedAt ? new Date(dino.lastTendedAt) : null,
    now,
  );
  const canFeedNow = canFeed(dino.fedMorningOn, dino.fedNightOn, bond.anchorTz, now);

  const owner = creatureStateAt(bond, now);
  const withViewer = owner.ownerUserId === viewerId;
  const label = withViewer ? 'With you' : `With ${names[owner.ownerUserId] ?? 'them'}`;

  return (
    <main className="min-h-dvh grid place-items-center">
      <div className="flex flex-col items-center gap-10">
        <Dino
          stage={stage}
          liveliness={liveliness}
          canFeedNow={canFeedNow}
          justGrew={justGrew}
          onFeed={feed}
        />
        <p className="text-sm tracking-widest uppercase text-neutral-500">{label}</p>
      </div>
    </main>
  );
}
```

- [ ] **Step 3: Type-check, lint, and run the full test suite**

Run: `npm run build` then `npm run lint` then `npx vitest run`
Expected: build compiles, lint clean, all unit tests pass (engine + state + growth). No `last_fed_at`/cooldown references remain.

- [ ] **Step 4: Commit**

```bash
git add app/page.tsx components/Creature.tsx
git commit -m "feat(dino): raise the dino in-app (presence, feeding, stage-up)"
```

- [ ] **Step 5: Manual end-to-end check**

With `0002_dino.sql` applied to Supabase and two paired partners (both timezones set):
1. Open as each partner the same day → the mutual-presence bonus is granted once; reopening does not grant again.
2. Tap the dino → it plays the feed animation and (first feed of the slot) the dino's growth advances; a second tap in the same half-day is a contented pet with no further growth.
3. Cross a stage threshold → the ✨ stage-up moment appears briefly.
4. Confirm no number, bar, or count is shown anywhere; the daylight "With you / With {name}" label still flips correctly.

---

## Out of scope (later phases — separate plans)

- **Phase D2 — Character & motion polish:** richer per-stage SVG, idle/feed/stage-up animation, fuller liveliness expression, optional real-sprite swap via `dinoArt`.
- **Phase D3 — Widget & push reflect the dino:** the Phase 4 PNG renders the current stage; an optional gentle, never-guilty "your dino grew" push (best-effort) folds into Phase 2.
