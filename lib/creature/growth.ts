// Pure, dependency-free growth core. Joins engine.ts as a correctness-critical
// module: growth points -> stage (monotonic), and a separate recovering
// "liveliness" so neglect only dims and never reduces progress.

import { localMinutesOfDay } from './engine';

export interface Stage {
  name: string;
  index: number;
  minGp: number;
}

/** Ascending by minGp; first stage is the baby dino at 0. Thresholds are tunable. */
export const STAGES: Stage[] = [
  { name: 'baby', index: 0, minGp: 0 },
  { name: 'juvenile', index: 1, minGp: 6 },
  { name: 'teen', index: 2, minGp: 21 },
  { name: 'adult', index: 3, minGp: 60 },
  { name: 'elder', index: 4, minGp: 150 },
  { name: 'ancient', index: 5, minGp: 360 },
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
