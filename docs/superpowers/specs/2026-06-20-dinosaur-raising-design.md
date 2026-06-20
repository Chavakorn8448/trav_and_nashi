# Raising the Dinosaur — Design Spec

**Date:** 2026-06-20
**Status:** Approved (design), pending implementation plan
**Audience:** Two people, one long-distance relationship. Private app, not social.
**Builds on:** `2026-06-19-daylight-creature-design.md` (the daylight engine and all
existing invariants still hold).

---

## 1. Goal

The single shared creature *becomes a cute dinosaur that the two partners raise
together*. It still "follows daylight" between the two fixed timezones (it lives
with whichever partner is in their daytime and hands off at the dusk/dawn
boundary). On top of that, it now has a **growth journey**: it starts as an egg
and grows through many stages over weeks/months. Growth comes from both partners
showing up and from feeding/petting it.

It remains true to the app's soul: **there is never a state where the dinosaur
dies, looks sad, or guilts anyone. Neglect only makes it doze; attention wakes
and brightens it.** Growth is permanent and can never be lost.

This nests into the existing roadmap; it does not replace the daylight creature —
the creature *is* the dinosaur.

## 2. Decisions locked in brainstorming

- **The creature IS the dino.** Same shared pet, same daylight handoff — new skin
  (a character) plus a growth dimension. Maximum reuse of what's already built.
- **Growth is driven by (a) both partners showing up and (b) feeding/petting.**
- **Neglect never punishes.** Growth pauses and the dino dozes/dims; it never
  shrinks, never looks sad, never dies, and resumes the instant a partner returns.
- **Visual tone: a cute character** — a charming dinosaur with personality, an
  intentional, agreed warming of the previously strict minimal aesthetic.
- **A real journey:** many stages over weeks/months; reaching adulthood is earned.
- **Art approach: hybrid.** Ship the full raising mechanic now with a cute,
  code-drawn SVG dino that has real stages; keep the art a swappable layer so
  richer sprites can drop in later without touching the engine.

## 3. Non-goals (explicitly out)

- Any third user; social features; trading or visiting other people's dinos.
- **Stakes that punish.** No death, no sickness that shames, no "your dino is
  starving" guilt, no decay of earned growth.
- **Metering affection.** No XP bars, no growth numbers, no feed counts, no
  streak counters, no logs or analytics on how often each partner fed or showed
  up. Growth is *felt*, not displayed as statistics. (Mirrors the letters ethos.)
- Mini-games, accessories/shop, multiple dinos, breeding.

## 4. The growth engine (correctness-critical core)

A new dependency-free, pure module `lib/creature/growth.ts`, sitting alongside
`lib/creature/engine.ts` as the **second place where TDD is mandatory**. It has no
date library and no I/O. Two concepts are deliberately kept separate:

### 4.1 Growth Points (GP) — permanent progress

`growth_points` is a per-bond, monotonically non-decreasing integer. The current
stage is a **pure function of GP**:

```
stageAt(gp: number): Stage
```

`STAGES` is an ordered table of `{ minGp, stage }` thresholds (egg → hatchling →
juvenile → … → adult, and beyond). Because GP can only rise, `stageAt` can only
advance. **"Never shrinks / never regresses" is structural, not a UI courtesy.**

GP accrues two ways, both strictly additive (the engine never subtracts):

- **Daily mutual presence.** The first time *both* partners have opened the app on
  the same **bond-day** — the calendar date in the bond's `anchor_tz`, so both
  partners share one unambiguous day boundary — the bond earns a presence bonus,
  **once per bond-day**.
- **Feeding/petting.** A feed grants GP, but is capped at **two feeds per
  bond-day — one morning, one night** (breakfast and dinner), so tapping can never
  fast-grow the dino. Each bond-day has two **feed slots**; each slot may be used
  once. The slot for "now" is a pure function of the anchor-timezone clock, split
  at noon:

  ```
  feedSlotAt(anchorTz, now): 'morning' | 'night'   // morning = 00:00–11:59, night = 12:00–23:59 (anchor-tz)
  canFeed(fedMorningOn, fedNightOn, anchorTz, now): boolean
      // true iff the current slot's last-used bond-day is not today
  ```

  Because the slot boundary uses the same anchor-tz bond-day as presence, both
  partners share one unambiguous "morning"/"night" split. Feeding-driven growth is
  therefore capped at `2 × FEED_GP` per bond-day, no matter how many taps.

### 4.2 Liveliness — current mood (ephemeral, never affects progress)

Separate from GP, the dino has a **liveliness** value in `[0, 1]` derived purely
from *how recently* it was tended:

```
livelinessAt(lastTendedAt: Date | null, now: Date): number   // 0..1, clamped
```

Liveliness is what dims when the partners are away (the dino dozes) and brightens
when they return — the existing *"neglect only dims; attention glows"* rule,
re-expressed for a growing pet. It recovers immediately on the next tending and
**never reduces GP or stage**. This clean split is what makes "doze ≠ lose
progress" true by construction.

### 4.3 Tunable constants (defaults; adjustable without code restructure)

`PRESENCE_BONUS_GP`, `FEED_GP`, the `STAGES` thresholds, and the liveliness decay
window are named constants in the module. The feed cap is fixed at two slots per
bond-day (morning/night, split at anchor-tz noon). Defaults are chosen so that,
with steady mutual presence + both daily feeds, adulthood takes on the order of
weeks-to-months ("a real journey"). Numbers can be tuned after playtesting; the
shapes and invariants above are fixed.

## 5. Data model (extend, don't break)

Reuse the existing per-bond `creature_state` row (keyed by `bond_id`). Add:

- `growth_points int not null default 0`
- `fed_morning_on date` — the bond-day the morning feed slot was last used.
- `fed_night_on date` — the bond-day the night feed slot was last used.
- `last_tended_at timestamptz` — last feed or mutual-presence moment (drives
  liveliness only).
- `presence_award_date date` — the bond-day the daily mutual-presence bonus was
  last granted (idempotency guard).

Per-user daily presence is tracked by adding to `profiles`:

- `last_present_date date` — the most recent bond-day (anchor-tz date) on which
  this partner opened the app.

`last_present_date` (like `bond_id`/`widget_token`) is **not client-writable**; it
is set exclusively by the presence RPC via the column-grant rule already in the
migration. All new columns ship in a new forward migration
(`supabase/migrations/0002_dino.sql`), never by editing `0001`.

## 6. Writes go through SECURITY DEFINER RPCs (existing security rule)

Consistent with the invariant *"all writes to `creature_state` go through
`SECURITY DEFINER` RPCs — never client table writes,"* two new RPCs:

- **`touch_presence()`** — called on app open. Records the caller's presence
  (`profiles.last_present_date = current bond-day`). If the partner's
  `last_present_date` is also the current bond-day *and* `presence_award_date` is
  not already the current bond-day, it adds `PRESENCE_BONUS_GP` to `growth_points`,
  sets `presence_award_date = current bond-day`, and stamps `last_tended_at`.
  Idempotent per bond-day; safe to call on every open.
- **`feed_dino()`** — computes the current slot (`feedSlotAt`, anchor-tz) and
  enforces the two-slots-per-bond-day rule **server-side**: if that slot's
  `fed_*_on` column already equals today's bond-day, it is a no-op (the dino is
  already fed for this slot). Otherwise it adds `FEED_GP`, sets that slot's
  `fed_*_on` to today's bond-day, and stamps `last_tended_at`. Returns the updated
  snapshot. A leaked anon key cannot exceed two feeds per bond-day.

Both are scoped to the caller's bond via the existing `my_bond_id()` helper. RLS
continues to scope all reads to bond membership. **Either** partner may feed, at
any time (both contribute; simplest and warmest).

The slot decision lives in the unit-tested pure module (`feedSlotAt` / `canFeed`)
so the rule is verifiable; the RPC enforces it authoritatively in SQL.

## 7. Server truth + client re-derivation (same pattern as daylight)

On open, the client:

1. calls `touch_presence()` (records presence, maybe awards the daily bonus),
2. reads `creature_state` (`growth_points`, `fed_morning_on`, `fed_night_on`,
   `last_tended_at`) and the bond,
3. derives `stageAt(growth_points)` and `livelinessAt(last_tended_at, now)`
   locally and renders, ticking on the existing 60s clock.

The **server is the source of truth**; GP changes only via the RPCs. The daylight
handoff is **unchanged** — `whoHasCreature(...)` still decides which side the dino
is on ("With you / With {name}"). Stage and liveliness are shared (identical for
both partners); only *which partner currently holds it* follows daylight.

## 8. Visual / UI (cute character, hybrid art)

`components/Creature.tsx` gains a `Dino` renderer:

- An SVG dinosaur whose **form is chosen by stage** (egg → hatchling → … → adult),
  with a soft idle "breathing" bob.
- **Brightness/posture reflect liveliness** — dozing/dim when low, perky/bright
  when high — never a sad or sick state, only "asleep" vs "awake."
- A gentle **feed affordance**: tapping the dino calls `feed_dino()` and plays a
  small happy eat animation. When this slot is already fed (the dino's had its
  morning or night meal), the tap is a soft pet (a contented wiggle), never an
  error or a "you can't" — `canFeed` lets the UI show the affordance accordingly.
- **Stage-ups** are a small, quiet celebratory moment when a GP threshold is
  crossed — the only growth "event" surfaced, and never as a number.
- The art is a **swappable layer** (`dinoArt(stage)` returning the SVG/asset), so
  commissioned/AI sprites can replace it later without touching the engine.

No XP bars, no numbers, no counts anywhere (per §3). Growth is communicated only
through the dino's changing form and the occasional stage-up moment.

## 9. Invariants preserved (and the one intentional change)

- Two people only; RLS unchanged; all writes via definer RPCs.
- **Never dies / never sad / never guilts** — now structural (monotonic GP +
  recovering liveliness), not just styling.
- No analytics on feeding or presence; nothing metered or logged to either side.
- The Phase-4 PNG widget will render the current stage from the **same** art
  layer, so the home-screen image grows too.
- **Intentional change:** the previously strict "single point of light, no faces"
  minimalism is deliberately warmed into a cute character. This is an explicit,
  approved product decision for the dino, scoped to the creature rendering and the
  widget — the dark, calm, restrained-motion feel otherwise stays.

## 10. Testing strategy

- **Pure module `lib/creature/growth.ts` — TDD, mandatory.** Cover: `stageAt`
  threshold boundaries and monotonicity (GP never maps backward); `livelinessAt`
  decay, recovery, and `[0,1]` clamping (never negative, never > 1, recovers on
  tend); `feedSlotAt` at the noon boundary and `canFeed` for each slot (used vs
  fresh, and the next-bond-day reset); presence-day boundary logic.
- **RPC behavior** (`touch_presence`, `feed_dino`) is validated by SQL/integration
  checks: daily-bonus idempotency (second call same bond-day is a no-op), the
  two-slots-per-bond-day feed cap (a third feed, or a second feed in the same slot,
  is a no-op), and that neither RPC ever lowers `growth_points`.
- The existing daylight engine tests are untouched and must continue to pass.

## 11. Phasing (nests into the existing roadmap)

- **Phase D1 — Raising works in-app (the meat).** Pure growth engine (TDD); the
  `0002_dino.sql` migration; `touch_presence` + `feed_dino` RPCs; the `Dino`
  renderer with a cute placeholder SVG, feed tap, and stage-up moment. End-to-end
  raising works in-app, server-authoritative, never-sad by construction.
- **Phase D2 — Character & motion polish.** Richer per-stage SVG forms, idle /
  feed / stage-up animations, fuller liveliness expression; optional swap to real
  sprite art via the `dinoArt` layer.
- **Phase D3 — Widget & push reflect the dino.** Folds into existing Phase 4 (the
  PNG shows the current stage) and Phase 2 (an optional, gentle, never-guilty
  "your dino grew" nudge — best-effort, never push-only, never shaming).

## 12. Acceptance criteria

- The dino's stage is a pure function of `growth_points` and can only advance.
- Going dark for days lowers only liveliness; on return, GP/stage are intact and
  liveliness recovers — at no point does the UI present sadness, sickness, or death.
- Feeding is capped server-side at two feeds per bond-day (one morning, one
  night); a client cannot exceed it no matter how many taps it sends.
- The mutual-presence bonus is granted at most once per bond-day (anchor-tz date).
- Both partners always see the same stage and liveliness; only the "which side"
  label follows daylight.
- No number, bar, count, or log of growth/feeding/presence is shown to either side.
