'use client';

import { useEffect, useState } from 'react';
import { creatureStateAt, type BondConfig } from '@/lib/creature/state';

export function Creature({ bond, viewerId, names, initialNow }: {
  bond: BondConfig;
  viewerId: string;
  names: Record<string, string>;
  initialNow: number;
}) {
  // Seed from the server's timestamp so the first client render matches SSR
  // (no hydration mismatch right at a handoff boundary); then tick on the client.
  const [now, setNow] = useState(() => new Date(initialNow));
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);

  const state = creatureStateAt(bond, now);
  const withViewer = state.ownerUserId === viewerId;
  const label = withViewer ? 'With you' : `With ${names[state.ownerUserId] ?? 'them'}`;

  return (
    <main className="min-h-dvh grid place-items-center">
      <div className="flex flex-col items-center gap-10">
        <div
          className="creature-glow h-40 w-40 rounded-full"
          style={{
            background:
              'radial-gradient(circle, rgba(255,214,170,0.95) 0%, rgba(255,180,120,0.35) 40%, rgba(255,160,90,0.0) 70%)',
            filter: 'blur(2px)',
          }}
        />
        <p className="text-sm tracking-widest uppercase text-neutral-500">{label}</p>
      </div>
    </main>
  );
}
