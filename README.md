# trav_and_nashi

A private web app for two people in a long-distance relationship. One shared glowing **creature** that "follows daylight" between two fixed timezones — it lives with whichever partner is currently in daytime and hands off at the dusk/dawn boundary — and (in later phases) carries "open when" letters. Installable PWA; the creature state is also exposed as a dynamic PNG for a home-screen image widget. Just the two of us — not a social app.

Stack: **Next.js 16 (App Router) + React 19 + Tailwind v4 + Supabase** (Auth, Postgres + RLS, and — later — Realtime and a scheduled Edge Function).

## Status

- **Phase 1 — done:** pairing via invite code, per-user timezone, and the creature view with correct, DST-safe daylight ownership (in-app only).
- **Not yet built:** Phase 2 (scheduled handoff + web push + PWA install), Phase 3 (letters), Phase 4 (dynamic PNG endpoint), Phase 5 (polish).

Design and phased plans live in `docs/superpowers/`. Architecture notes for contributors are in `CLAUDE.md`.

## Local setup

1. **Install deps:** `npm install`
2. **Create a Supabase project** at [supabase.com/dashboard](https://supabase.com/dashboard).
3. **Fill `.env.local`** (copy from `.env.example`) with your Project URL and anon public key:
   ```
   NEXT_PUBLIC_SUPABASE_URL=https://YOUR-PROJECT.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
   ```
4. **Apply the migration:** paste `supabase/migrations/0001_init.sql` into the Supabase SQL Editor and run it (or `supabase db push`).
5. **Allowlist your two emails** (sign-ups are restricted at the database level). In the SQL Editor run this **before** either of you signs in, or no one can sign up:
   ```sql
   insert into allowed_emails (email) values ('you@example.com'), ('nashi@example.com');
   ```
6. **Auth redirect URLs** (Supabase → Authentication → URL Configuration): set Site URL `http://localhost:3000` and add redirect `http://localhost:3000/auth/callback`.

## Run

```bash
npm run dev    # http://localhost:3000
npm test       # engine unit tests
npm run build  # production build / type-check
```

Pairing test: sign in as each partner (click the magic link in the **same** browser you requested it from — PKCE), set each timezone (Thailand + Pittsburgh), have one **Create an invite** and the other enter the code, and both will see the shared creature.
