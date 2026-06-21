# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

## What this is

A **private web app for exactly two people** in a long-distance relationship — not a social app, no third user ever. One shared glowing "creature" that "follows daylight" between two fixed timezones (it lives with whichever partner is currently in daytime, handing off at the dusk/dawn boundary) and carries "open when" letters. The creature is now rendered as a **cute dinosaur the two partners raise together** — it grows through life stages as they both show up and feed it, and it never dies or sulks. Delivered as an installable PWA; the creature state is also exposed as a dynamic PNG for a third-party home-screen image widget.

The full design and the phased roadmap are committed — **read these before non-trivial work**:
- `docs/superpowers/specs/2026-06-19-daylight-creature-design.md` — the daylight creature design and all invariants.
- `docs/superpowers/specs/2026-06-20-dinosaur-raising-design.md` — the dinosaur-raising design (growth points, two-feeds-a-day, liveliness).
- `docs/superpowers/plans/` — one implementation plan per phase.

**Phase status:** Phase 1 (pairing + timezone + creature, in-app only) is built and merged. **Dino-raising Phase D1** (the shared creature is a cute dinosaur that grows in-app — monotonic growth points, two feeds per bond-day, recovering liveliness) is built; **D2** (richer art/animation, optional sprite swap) and **D3** (widget + push reflect the dino) are not. The original Phases 2–5 are also **not** built: 2 = scheduled handoff + web push + PWA install; 3 = letters; 4 = the dynamic PNG endpoint; 5 = polish. Each phase is its own spec-driven plan; the user (Trav) wants the whole phased plan presented before any code.

## Commands

```bash
npm run dev          # dev server at http://localhost:3000
npm run build        # production build (also the type-check gate)
npm test             # Vitest — the engine + growth unit tests
npm run test:watch
npm run lint

# run a single test file or by name:
npx vitest run lib/creature/engine.test.ts
npx vitest run lib/creature/growth.test.ts
npx vitest run -t "DST"
```

Requires `.env.local` with `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` (see `.env.example`). `npm run build`/`npm test` work with dummy/no values; **runtime** needs a real Supabase project with `supabase/migrations/0001_init.sql` **and `0002_dino.sql`** applied (the latter adds the dino growth columns + the `touch_presence`/`feed_dino` RPCs) and `http://localhost:3000/auth/callback` added to Supabase Auth redirect URLs.

## Architecture (the big picture)

**1. The daylight ownership model is the heart, and it is a pure function.** `lib/creature/engine.ts` (`whoHasCreature`, `localMinutesOfDay`) + `lib/creature/state.ts` (`creatureStateAt`) decide which partner holds the creature at any instant — zero dependencies, DST-correct via the built-in `Intl` API. The **server is the source of truth, but the client re-derives the same answer on open** (and ticks every 60s), so in-app state is always correct even if a push never fires. Ownership rule: a bond stores an *anchor day-window* expressed in one partner's IANA timezone (Thailand `Asia/Bangkok` 07:00–19:00); the anchor holds the creature during that window and the other partner holds the complement. Because Bangkok has no DST, the handoff is fixed at 00:00/12:00 UTC year-round.
- **Never hardcode UTC handoff times and never add a date library** — extend the pure engine instead. The `inTransit` / "both" / "neither" states are reserved for a future true-solar mode and do not occur in clock-window mode.
- **The dino growth model is the second pure, TDD-mandatory module.** `lib/creature/growth.ts` maps monotonic *growth points* → `stageAt` (the life stage, which can only advance — never regresses), a separate recovering *liveliness* (`livelinessAt`: neglect only dims, and it can never lower growth/stage), and the morning/night *feed-slot* logic (`feedSlotAt`/`bondDay`/`canFeed` — two feeds per anchor-tz bond-day, split at noon). Same rule as the engine: **extend the pure function, never add a date library**; the client re-derives stage + liveliness on open and ticks every 60s. **TDD is mandatory** for both `engine.ts` and `growth.ts` (timezone/DST/midnight-wrap and threshold/clamp/monotonicity edge cases).

**2. Auth, data, and RLS are Supabase.** `lib/supabase/server.ts` (async; for server components & route handlers) and `lib/supabase/client.ts` (browser) via `@supabase/ssr`; `middleware.ts` refreshes the session each request. `app/page.tsx` is the **gate**: signed-out → `/login`, no timezone → `/onboarding`, no/half-formed bond → `/pair`, otherwise render `components/Creature.tsx`.

**3. The schema, RLS, and pairing live in `supabase/migrations/0001_init.sql` (+ `0002_dino.sql` for the dino) and are security-critical.** Tables: `bonds` (the couple + anchor day-window config), `profiles` (timezone, `bond_id`, `widget_token`, `last_present_date`), `creature_state` (per-bond snapshot — now the dino's `growth_points`, feed-slot dates, `last_tended_at`, `presence_award_date`). **Never edit `0001_init.sql`; ship schema changes as new forward migrations.** Invariants to preserve when changing the schema:
- All writes to `bonds`/`creature_state` and to the `profiles.bond_id`/`widget_token`/`last_present_date` columns go through `SECURITY DEFINER` RPCs (`create_bond`, `join_bond`, `touch_presence`, `feed_dino`) — **never client table writes**. Clients may only update `profiles.timezone`/`display_name` (enforced by column grant, not just RLS).
- The dino's only writers are `touch_presence()` (records the anchor-tz bond-day presence; grants the once-per-bond-day mutual-presence growth) and `feed_dino()` (enforces the two-feeds-per-bond-day cap **server-side**, idempotent per slot, returns the row without error on a repeat). `growth_points` is only ever incremented — no path lowers it.
- RLS scopes every row to bond membership via `my_bond_id()`. A partner must never read another bond's rows.
- (Phase 3) a letter reader must never be able to learn a queued letter's content or trigger; opening will go through a `SECURITY DEFINER` RPC, and the tapped feeling must never be surfaced to the author.

**4. Product invariants that constrain all UI** (not stylistic preferences):
- Minimal, dark, premium: near-black, slow restrained motion, one accent at most. **Deliberate, approved exception (the dino):** the creature is rendered as a *cute character* — a chibi dinosaur with a single eye — an intentional warming of the original "single point of light, no faces" rule, scoped to the dino render (and, later, its PNG). The dark, calm feel otherwise holds; the PNG (Phase 4) must share the dino's visual language. Art lives in `components/dinoArt.tsx` as a **swappable layer** (code-drawn SVG now; richer sprites can drop in for D2).
- **There is no state in which the creature/dino dies, looks sad, or guilts the user.** Neglect only dims (the dino dozes via recovering *liveliness*); attention glows. Growth points are permanent and monotonic, so "never regresses" is structural, not just styling.
- Letters are a gesture, not an inbox: no unread counts, no tag lists, no logs shown to either side, no analytics on tapped feelings. **Likewise the dino shows no numbers** — no growth points, XP bars, feed counts, or streaks; growth is felt through the dino changing form and a quiet stage-up moment.

**5. iOS/PWA constraints that shape Phases 2+:** all time-based logic runs server-side in a scheduled Supabase Edge Function, never device background tasks; web push (VAPID + service worker) only works after Add-to-Home-Screen and is best-effort (nothing may be push-only); the PNG endpoint is rendered per-request with `@vercel/og` `ImageResponse` (no headless browser) and fetched via an opaque `widget_token`.

## Stack gotchas

- **Next.js 16 + React 19** — not training-data Next.js. `cookies()` is async; App Router 16 conventions. `middleware.ts` works but Next 16 deprecates it in favor of a `proxy.ts` convention (cosmetic warning for now). See `@AGENTS.md` and `node_modules/next/dist/docs/`.
- **Tailwind v4** — CSS-based config in `app/globals.css` (`@import "tailwindcss";`); there is no `tailwind.config.js`.
- `.env.local` is gitignored; `.env.example` documents the variables.
