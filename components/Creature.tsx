'use client';

import { useEffect, useRef, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { creatureStateAt, type BondConfig } from '@/lib/creature/state';
import {
  stageAt,
  livelinessAt,
  canFeed,
  type DinoSnapshot,
} from '@/lib/creature/growth';
import { Dino } from './Dino';

function snapFromRow(row: {
  growth_points: number;
  fed_morning_on: string | null;
  fed_night_on: string | null;
  last_tended_at: string | null;
}): DinoSnapshot {
  return {
    growthPoints: row.growth_points,
    fedMorningOn: row.fed_morning_on,
    fedNightOn: row.fed_night_on,
    lastTendedAt: row.last_tended_at,
  };
}

export function Creature({
  bond,
  viewerId,
  names,
  initialNow,
  initialDino,
}: {
  bond: BondConfig;
  viewerId: string;
  names: Record<string, string>;
  initialNow: number;
  initialDino: DinoSnapshot;
}) {
  const [now, setNow] = useState(() => new Date(initialNow));
  const [dino, setDino] = useState<DinoSnapshot>(initialDino);
  const [justGrew, setJustGrew] = useState(false);
  const [pulseKey, setPulseKey] = useState(0);
  const [pulseKind, setPulseKind] = useState<'fed' | 'pet' | null>(null);
  const [fullMsg, setFullMsg] = useState(false);
  const fullTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevStageIndex = useRef(stageAt(initialDino.growthPoints).index);

  // Tick the clock so liveliness/daylight stay correct without a reload.
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);

  function applySnapshot(next: DinoSnapshot) {
    const grew = stageAt(next.growthPoints).index > prevStageIndex.current;
    prevStageIndex.current = stageAt(next.growthPoints).index;
    setDino(next);
    if (grew) {
      setJustGrew(true);
      setTimeout(() => setJustGrew(false), 4000);
    }
  }

  // On open: record presence (may grant the daily mutual bonus) and refresh state.
  useEffect(() => {
    (async () => {
      const supabase = createClient();
      const { data } = await supabase.rpc('touch_presence');
      if (data) applySnapshot(snapFromRow(data));
    })();
  }, []);

  async function feed() {
    const supabase = createClient();
    const before = dino.growthPoints;
    const { data } = await supabase.rpc('feed_dino');
    if (data) {
      const next = snapFromRow(data);
      applySnapshot(next);
      if (next.growthPoints > before) {
        // It ate and grew — a happy bounce.
        setPulseKind('fed');
        setFullMsg(false);
      } else {
        // Already fed this slot — a contented pet plus an "I'm full" note.
        setPulseKind('pet');
        setFullMsg(true);
        if (fullTimer.current) clearTimeout(fullTimer.current);
        fullTimer.current = setTimeout(() => setFullMsg(false), 2200);
      }
      setPulseKey((k) => k + 1);
    }
  }

  const stage = stageAt(dino.growthPoints);
  const liveliness = livelinessAt(
    dino.lastTendedAt ? new Date(dino.lastTendedAt) : null,
    now,
  );
  const canFeedNow = canFeed(dino.fedMorningOn, dino.fedNightOn, bond.anchorTz, now);

  const owner = creatureStateAt(bond, now);
  const withViewer = owner.ownerUserId === viewerId;
  const label = withViewer ? 'With you' : `With ${names[owner.ownerUserId] ?? 'them'}`;

  return (
    <main className="min-h-dvh grid place-items-center">
      <div className="flex flex-col items-center gap-10">
        <Dino
          stage={stage}
          liveliness={liveliness}
          canFeedNow={canFeedNow}
          justGrew={justGrew}
          pulseKey={pulseKey}
          pulseKind={pulseKind}
          message={fullMsg ? "I'm full!" : null}
          onFeed={feed}
        />
        <p className="text-sm tracking-widest uppercase text-neutral-500">{label}</p>
      </div>
    </main>
  );
}
