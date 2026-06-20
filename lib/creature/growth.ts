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
