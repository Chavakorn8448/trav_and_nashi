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
  it('returns the baby at 0 GP', () => {
    expect(stageAt(0).name).toBe('baby');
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

  it('treats negative/garbage GP as the baby, never crashing', () => {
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
