import { describe, it, expect } from 'vitest';
import { creatureStateAt, type BondConfig } from './state';

const bond: BondConfig = {
  userA: 'thai-user',
  userB: 'pitt-user',
  dayAnchorUser: 'thai-user',
  anchorTz: 'Asia/Bangkok',
  dayStartMin: 420,
  dayEndMin: 1140,
};

describe('creatureStateAt', () => {
  it('gives the creature to the anchor during their day', () => {
    const s = creatureStateAt(bond, new Date('2026-06-19T03:00:00Z')); // 10:00 BKK
    expect(s.ownerUserId).toBe('thai-user');
    expect(s.ownerIsDay).toBe(true);
  });

  it('gives the creature to the other partner during the complement', () => {
    const s = creatureStateAt(bond, new Date('2026-06-19T15:00:00Z')); // 22:00 BKK
    expect(s.ownerUserId).toBe('pitt-user');
    expect(s.ownerIsDay).toBe(true);
  });

  it('resolves correctly when the anchor is userB', () => {
    const flipped: BondConfig = { ...bond, dayAnchorUser: 'pitt-user' };
    const s = creatureStateAt(flipped, new Date('2026-06-19T03:00:00Z')); // anchor's day
    expect(s.ownerUserId).toBe('pitt-user');
  });
});
