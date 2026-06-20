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
  it('returns the egg at 0 GP', () => {
    expect(stageAt(0).name).toBe('egg');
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

  it('treats negative/garbage GP as the egg, never crashing', () => {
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
