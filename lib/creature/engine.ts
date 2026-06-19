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
