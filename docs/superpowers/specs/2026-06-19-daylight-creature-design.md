# Daylight Creature — Design Spec

**Date:** 2026-06-19
**Status:** Approved (design), pending implementation plan
**Audience:** Two people, one long-distance relationship. Private app, not social.

---

## 1. Goal

A single shared glowing creature that "follows daylight" across two fixed
timezones, living with whichever partner is currently in their daytime, handing
off at the dusk/dawn boundary. It also carries "open when" letters between the
two people. Delivered as an installable Web PWA (so iOS push works), plus a
dynamic PNG endpoint so a third-party image-widget app can show the creature on
the home screen.

It is for exactly two people. There is never a state where the creature dies,
looks sad, or guilts anyone. Neglect only dims; attention glows.

## 2. Non-goals (explicitly out)

- Video / vlogging (handled by Setlog elsewhere).
- Any third user, friend groups, social features.
- Visit countdowns, chat/messaging, a native home-screen widget.
- Analytics on which feelings were tapped. No unread counts, no inbox, no tag
  list, no log shown to either side.

## 3. Architecture

- **Next.js (App Router) on Vercel** — UI, API routes, and the PNG endpoint
  (`@vercel/og` `ImageResponse`; no headless browser).
- **Supabase** — Auth, Postgres (with RLS), Realtime, and a scheduled Edge
  Function (pg_cron).
- **Web Push (VAPID)** + a standard service worker. PWA manifest,
  `display: standalone`.

**The spine:** `whoHasCreature(...)` is a **pure function**. The scheduled Edge
Function calls it to detect handoffs and fire push (authoritative + persisted).
The client and the PNG endpoint call the same function to render instantly. So
**in-app state is always correct even if push never fires** — nothing is
push-only. Time logic lives server-side on a schedule, never in a device
background task.

## 4. The creature engine (correctness-critical core)

### Ownership rule — clock-window, complement model

The bond stores a single **anchor day window**, expressed in one partner's
timezone:

- `day_anchor_user` = the **Thailand** partner.
- `day_start_min` = `420` (07:00), `day_end_min` = `1140` (19:00).
- `anchor_tz` = `Asia/Bangkok`.

```
owner(now) = anchorUser   if localTime(anchor_tz, now) ∈ [07:00, 19:00)
           = otherUser    otherwise
```

The non-anchor partner (**Pittsburgh**, `America/New_York`) owns **the remaining
12 hours**. Because `Asia/Bangkok` has no DST, the boundary is fixed in UTC at
**00:00** and **12:00 UTC** year-round. Therefore:

- Thailand owns `00:00–12:00 UTC` (07:00–19:00 BKK, fixed).
- Pittsburgh owns `12:00–24:00 UTC`, which in local clock is **08:00–20:00 EDT**
  (summer) and **07:00–19:00 EST** (winter) — always exactly the other 12 hours.

**Guarantees:** exactly one owner at every instant. No overlap, no gap, no
"resting between you" dead zone, no tiebreak needed. Handoffs are instantaneous
at the two boundaries and land at Thai dusk = Pittsburgh dawn, and Thai dawn =
Pittsburgh dusk (the baton).

Day/night per side is implied by ownership: the owner is in daytime, the partner
is in night. No independent solar computation in clock mode.

### Swappable predicate / future upgrade

The day/night decision lives behind a single predicate so a later move to true
solar sunrise/sunset (which would need geographic lat/long and could reintroduce
overlap/gap bands) is a one-function change, not a rewrite. The `inTransit` /
"both" / "neither" concepts are **reserved for that future solar mode** and do
**not** occur in the clock-window model.

### Tests this demands (build test-first)

- Handoff at exactly 07:00 and 19:00 `Asia/Bangkok`.
- Correctness across a US DST transition day: ownership boundaries stay fixed in
  UTC; only Pittsburgh's *local label* shifts by an hour.
- Midnight wrap; arbitrary instants across 24h map to the correct owner.
- The two boundaries are the only transitions in a day.

## 5. Data model (Postgres, all RLS-scoped to the bond)

- **`profiles`** — `id` (= auth uid), `display_name?`, `timezone` (IANA),
  `bond_id`, `widget_token` (opaque, for the PNG), `created_at`.
- **`bonds`** — `id`, `invite_code` (unique, short), `user_a`, `user_b`
  (nullable until paired), `day_anchor_user`, `day_start_min`, `day_end_min`,
  `anchor_tz`, `created_at`. Exactly two seats.
- **`creature_state`** — one row per bond: `owner`, `is_carrying`,
  `last_handoff_at`, `updated_at`. Cached authoritative snapshot maintained by
  the scheduled function. (`in_transit` column reserved, always false in clock
  mode.)
- **`letters`** — `id`, `bond_id`, `author`, `feeling`
  (`miss_you|bad_day|cant_sleep|need_better|custom`), `custom_label?`, `body`,
  `status` (`queued|opened`), `created_at`, `opened_at?`.
- **`push_subscriptions`** — `id`, `user_id`, `endpoint`, `p256dh`, `auth`,
  `created_at`. One row per device.

## 6. Privacy & security invariants

These are requirements, not nice-to-haves:

1. **The reader cannot learn a queued letter's content or trigger.** RLS forbids
   the non-author from selecting `feeling` / `custom_label` / `body` of a letter
   while `status = 'queued'`. The reader can only learn "something is being
   carried" (a boolean derived from `creature_state.is_carrying`).
2. **The author never learns which feeling was tapped.** Opening goes through a
   `SECURITY DEFINER` RPC `open_letter(feeling)`:
   - If a queued letter from the partner matches `feeling` → mark opened, return
     it to the reader.
   - If none matches → emit a soft "thinking of you" signal to the author and
     return empty. The signal carries **no feeling**, and the reader learns
     nothing about whether a match existed beyond the returned letter (or none).
3. **The PNG endpoint** is reached by an **opaque `widget_token`** in the query
   string (third-party widget apps can't do cookie auth), resolved by a narrow
   `SECURITY DEFINER` RPC that returns only render-relevant state — the
   service-role key is never exposed at the edge.
4. Every table is RLS-scoped to bond membership.

## 7. Push & realtime events

- **Handoff arrival** → push to the receiving partner. Fired by the scheduled
  Edge Function when persisted `owner` changes (idempotent — never double-send).
- **Letter queued ("carrying something")** → push to the partner when a letter
  is written, nudging them to come tap. No content, no trigger. Fired
  server-side at write time.
- **"Thinking of you"** → primarily a Supabase **Realtime** signal to the author
  (live glow if their app is open), with a **push fallback only when the author
  isn't in-app**. Never reveals the tapped feeling.
- **Carrying-state changes** propagate over Realtime so an open reader app
  updates live.

In-app rendered state is always the source of truth; push is best-effort.

## 8. Dynamic PNG endpoint

- `GET /api/creature.png?t=<widget_token>` → `image/png` via `ImageResponse`.
- Computes current state from the shared pure engine + reads `is_carrying`.
- Same visual language as the in-app creature: near-black canvas, a single soft
  radial glow whose warmth/position reflects who has it and day/night, plus a
  distinct halo when carrying.
- **Regenerated per request.** Cache headers: `Cache-Control: no-store,
  max-age=0, must-revalidate`. A settings screen exposes the URL for ImageTracker
  and notes appending a changing query param if the widget app caches hard.

## 9. PWA

- `manifest.webmanifest`: name, short_name, maskable icons, `display:
  standalone`, near-black theme/background, `start_url`.
- Service worker `sw.js`: `push` (show notification) and `notificationclick`
  (focus/open).
- iOS: push only works after **Add to Home Screen** and granting permission from
  inside the installed PWA. The "enable notifications" prompt is gated behind an
  install check, with iOS-specific install instructions.

## 10. Aesthetic

Minimal, dark, premium. A single point of light on near-black (~`#050505`). One
warm accent at most. Restrained, slow motion — the glow breathes slowly.
Carrying = a second, subtler concentric halo / slow pulse. Handoff = a graceful
client-side transition around the boundary. No cartoon faces. Neglect lowers the
glow slightly but it never dies or guilts. The PNG shares this exact visual
language.

## 11. Phases

- **Phase 0 — Scaffold.** Next.js + Tailwind + Supabase wiring + dark base theme
  + Vercel deploy. No features.
- **Phase 1 — Pairing + timezone + creature, in-app only.** Auth (email OTP),
  onboarding (set IANA timezone, create/join bond by invite code), the tables
  above, the **pure engine with unit tests**, and the creature view rendering
  the correct owner / day-night with slow motion. Correct on open with nothing
  running in the background.
- **Phase 2 — Scheduled handoff + push + PWA install.** Manifest + service
  worker + iOS install flow; subscribe gated on installed PWA; pg_cron Edge
  Function (~every 5 min) that persists state, detects handoff transitions
  idempotently, and pushes the receiving partner.
- **Phase 3 — Letters.** Compose/tag/queue; carrying glow (no content, no
  trigger); push-on-queue; the `open_letter` RPC + delivery view; Realtime for
  carrying-state and the "thinking of you" ping. No counts, no inbox, no logs.
- **Phase 4 — Dynamic PNG.** `GET /api/creature.png?t=<widget_token>` via
  `ImageResponse`, same visual language, `no-store` headers; settings screen to
  copy the widget URL.
- **Phase 5 — Polish & invariants pass.** Neglect-only-dims, motion tuning, copy
  pass (no guilt/sad states), icons/splash, offline shell, accessibility.

## 12. Acceptance criteria

- Two users pair via invite code; each has a stored timezone.
- "Who has it now" is computed from both timezones via the anchor-window rule and
  flips at the local dusk/dawn boundary, not a hardcoded UTC wall-clock the user
  reasons about — and stays correct across DST.
- At handoff the receiving partner gets a push (if subscribed) and sees the
  arrival in-app on next open. In-app state is correct even if push never fires.
- A user can write + tag a letter; the partner sees a "carrying something" glow
  with no content and no trigger revealed.
- Tapping a feeling opens a matching letter if one exists; if not, the creature
  stays glowing and the author gets a soft "thinking of you" ping. The tapped
  feeling is never surfaced to the author.
- Installs as a PWA; after Add to Home Screen on iOS, push works; nothing is
  push-only.
- `GET /api/creature.png` returns a PNG reflecting current state, regenerated per
  request, with cache headers that let an external widget app pick up changes.
- No state where the creature dies, looks sad, or guilts. Neglect dims; attention
  glows.

## 13. Assumptions / defaults

1. Hosting: Vercel (required for `ImageResponse`) + Supabase.
2. Auth: Supabase email magic-link / OTP (two known people, no passwords).
3. Day window: Thailand 07:00–19:00 `Asia/Bangkok` anchor; Pittsburgh owns the
   complement. Tunable later via the bond row.
4. "Carrying" push fires when a letter is queued; opening is in-app.
5. "Thinking of you" is Realtime first, push only when the author is offline.
6. PNG auth: opaque token in the query string, resolved by a narrow
   `SECURITY DEFINER` RPC.

## 14. Testing strategy

- **TDD for the pure engine** (Phase 1) — the edge cases above.
- **TDD for `open_letter` matching** (Phase 3) — match / no-match / which-letter.
- **Integration tests for the privacy invariants** — a reader cannot read queued
  letter content; the author cannot learn the tapped feeling.
