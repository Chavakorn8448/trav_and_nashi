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
    expect(whoHasCreature(win, new Date('2026-07-01T11:59:00Z'))).toBe('anchor');
    expect(whoHasCreature(win, new Date('2026-07-01T12:00:00Z'))).toBe('other');
    expect(whoHasCreature(win, new Date('2026-01-01T11:59:00Z'))).toBe('anchor');
    expect(whoHasCreature(win, new Date('2026-01-01T12:00:00Z'))).toBe('other');
  });
});
