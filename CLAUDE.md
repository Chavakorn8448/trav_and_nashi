# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

## What this is

A **private web app for exactly two people** in a long-distance relationship — not a social app, no third user ever. One shared glowing "creature" that "follows daylight" between two fixed timezones (it lives with whichever partner is currently in daytime, handing off at the dusk/dawn boundary) and carries "open when" letters. Delivered as an installable PWA; the creature state is also exposed as a dynamic PNG for a third-party home-screen image widget.

The full design and the phased roadmap are committed — **read these before non-trivial work**:
- `docs/superpowers/specs/2026-06-19-daylight-creature-design.md` — the design and all invariants.
- `docs/superpowers/plans/` — one implementation plan per phase.

**Phase status:** Phase 1 (pairing + timezone + creature, in-app only) is built and merged. Phases 2–5 are **not** built: 2 = scheduled handoff + web push + PWA install; 3 = letters; 4 = the dynamic PNG endpoint; 5 = polish. Each phase is its own spec-driven plan; the user (Trav) wants the whole phased plan presented before any code.

## Commands

```bash
npm run dev          # dev server at http://localhost:3000
npm run build        # production build (also the type-check gate)
npm test             # Vitest — the engine unit tests
npm run test:watch
npm run lint

# run a single test file or by name:
npx vitest run lib/creature/engine.test.ts
npx vitest run -t "DST"
```

Requires `.env.local` with `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` (see `.env.example`). `npm run build`/`npm test` work with dummy/no values; **runtime** needs a real Supabase project with `supabase/migrations/0001_init.sql` applied and `http://localhost:3000/auth/callback` added to Supabase Auth redirect URLs.

## Architecture (the big picture)

**1. The daylight ownership model is the heart, and it is a pure function.** `lib/creature/engine.ts` (`whoHasCreature`, `localMinutesOfDay`) + `lib/creature/state.ts` (`creatureStateAt`) decide which partner holds the creature at any instant — zero dependencies, DST-correct via the built-in `Intl` API. The **server is the source of truth, but the client re-derives the same answer on open** (and ticks every 60s), so in-app state is always correct even if a push never fires. Ownership rule: a bond stores an *anchor day-window* expressed in one partner's IANA timezone (Thailand `Asia/Bangkok` 07:00–19:00); the anchor holds the creature during that window and the other partner holds the complement. Because Bangkok has no DST, the handoff is fixed at 00:00/12:00 UTC year-round.
- **Never hardcode UTC handoff times and never add a date library** — extend the pure engine instead. This module is the one place where **TDD is mandatory** (timezone/DST/midnight-wrap edge cases). The `inTransit` / "both" / "neither" states are reserved for a future true-solar mode and do not occur in clock-window mode.

**2. Auth, data, and RLS are Supabase.** `lib/supabase/server.ts` (async; for server components & route handlers) and `lib/supabase/client.ts` (browser) via `@supabase/ssr`; `middleware.ts` refreshes the session each request. `app/page.tsx` is the **gate**: signed-out → `/login`, no timezone → `/onboarding`, no/half-formed bond → `/pair`, otherwise render `components/Creature.tsx`.

**3. The schema, RLS, and pairing live in `supabase/migrations/0001_init.sql` and are security-critical.** Tables: `bonds` (the couple + anchor day-window config), `profiles` (timezone, `bond_id`, `widget_token`), `creature_state` (cached snapshot; populated by the Phase 2 scheduled function — currently unused). Invariants to preserve when changing the schema:
- All writes to `bonds`/`creature_state` and to the `profiles.bond_id`/`widget_token` columns go through `SECURITY DEFINER` RPCs (`create_bond`, `join_bond`) — **never client table writes**. Clients may only update `profiles.timezone`/`display_name` (enforced by column grant, not just RLS).
- RLS scopes every row to bond membership via `my_bond_id()`. A partner must never read another bond's rows.
- (Phase 3) a letter reader must never be able to learn a queued letter's content or trigger; opening will go through a `SECURITY DEFINER` RPC, and the tapped feeling must never be surfaced to the author.

**4. Product invariants that constrain all UI** (not stylistic preferences):
- Minimal, dark, premium: a single point of light on near-black, slow restrained motion, no cartoon faces, one accent at most. The PNG (Phase 4) must share this exact visual language.
- **There is no state in which the creature dies, looks sad, or guilts the user.** Neglect only dims; attention glows.
- Letters are a gesture, not an inbox: no unread counts, no tag lists, no logs shown to either side, no analytics on tapped feelings.

**5. iOS/PWA constraints that shape Phases 2+:** all time-based logic runs server-side in a scheduled Supabase Edge Function, never device background tasks; web push (VAPID + service worker) only works after Add-to-Home-Screen and is best-effort (nothing may be push-only); the PNG endpoint is rendered per-request with `@vercel/og` `ImageResponse` (no headless browser) and fetched via an opaque `widget_token`.

## Stack gotchas

- **Next.js 16 + React 19** — not training-data Next.js. `cookies()` is async; App Router 16 conventions. `middleware.ts` works but Next 16 deprecates it in favor of a `proxy.ts` convention (cosmetic warning for now). See `@AGENTS.md` and `node_modules/next/dist/docs/`.
- **Tailwind v4** — CSS-based config in `app/globals.css` (`@import "tailwindcss";`); there is no `tailwind.config.js`.
- `.env.local` is gitignored; `.env.example` documents the variables.
