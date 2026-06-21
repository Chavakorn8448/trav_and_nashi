'use client';

import type { Stage } from '@/lib/creature/growth';
import { dinoArt } from './dinoArt';

export function Dino({
  stage,
  liveliness,
  canFeedNow,
  justGrew,
  pulseKey,
  pulseKind,
  message,
  onFeed,
}: {
  stage: Stage;
  liveliness: number;
  canFeedNow: boolean;
  justGrew: boolean;
  pulseKey: number;
  pulseKind: 'fed' | 'pet' | null;
  message: string | null;
  onFeed: () => void;
}) {
  // Low liveliness reads as "asleep/dim" — never sad or sick. Opacity floors at
  // 0.45 so the dino is always present, just dozing.
  const brightness = 0.45 + liveliness * 0.55;
  const pulseClass = pulseKind === 'fed' ? 'dino-fed' : pulseKind === 'pet' ? 'dino-pet' : '';

  return (
    <button
      type="button"
      onClick={onFeed}
      aria-label={canFeedNow ? 'Feed the dino' : 'Pet the dino'}
      className="relative grid place-items-center bg-transparent border-0 cursor-pointer rounded-full outline-none focus-visible:ring-2 focus-visible:ring-amber-200/40"
    >
      <div
        className="creature-glow transition-opacity duration-700"
        style={{ opacity: brightness }}
      >
        {/* Keyed so each tap remounts this wrapper and replays the one-shot feed animation. */}
        <span key={pulseKey} className={`inline-block ${pulseClass}`}>
          {dinoArt(stage)}
        </span>
      </div>
      {justGrew && (
        <span className="pointer-events-none absolute -top-2 text-lg select-none animate-pulse">
          ✨
        </span>
      )}
      {message && (
        <span className="dino-msg pointer-events-none absolute left-1/2 top-0 -translate-x-1/2 -translate-y-[150%] whitespace-nowrap rounded-full bg-neutral-800/85 px-3 py-1 text-xs text-neutral-200 ring-1 ring-white/10">
          {message}
        </span>
      )}
    </button>
  );
}
