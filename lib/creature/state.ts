import { whoHasCreature } from './engine';

export interface BondConfig {
  userA: string;
  userB: string;
  dayAnchorUser: string;
  anchorTz: string;
  dayStartMin: number;
  dayEndMin: number;
}

export interface CreatureView {
  ownerUserId: string;
  /** In clock-window mode the owner is always in daylight. */
  ownerIsDay: boolean;
}

export function creatureStateAt(bond: BondConfig, at: Date): CreatureView {
  const holder = whoHasCreature(
    { anchorTz: bond.anchorTz, dayStartMin: bond.dayStartMin, dayEndMin: bond.dayEndMin },
    at,
  );
  const otherUser = bond.dayAnchorUser === bond.userA ? bond.userB : bond.userA;
  return {
    ownerUserId: holder === 'anchor' ? bond.dayAnchorUser : otherUser,
    ownerIsDay: true,
  };
}
