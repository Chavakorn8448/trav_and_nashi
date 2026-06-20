'use client';

import type { Stage } from '@/lib/creature/growth';
import { dinoArt } from './dinoArt';

export function Dino({
  stage,
  liveliness,
  canFeedNow,
  justGrew,
  onFeed,
}: {
  stage: Stage;
  liveliness: number;
  canFeedNow: boolean;
  justGrew: boolean;
  onFeed: () => void;
}) {
  // Low liveliness reads as "asleep/dim" — never sad or sick. Opacity floors at
  // 0.45 so the dino is always present, just dozing.
  const brightness = 0.45 + liveliness * 0.55;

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
        {dinoArt(stage)}
      </div>
      {justGrew && (
        <span className="pointer-events-none absolute -top-2 text-lg select-none animate-pulse">
          ✨
        </span>
      )}
    </button>
  );
}
