import type { ReactNode } from 'react';
import type { Stage } from '@/lib/creature/growth';

// Code-drawn placeholder art (the "hybrid" layer). Warm, calm, no sad/sick
// states. The egg is a special case; later stages share one parameterized dino
// that grows with stage.index. Swap this file for real sprites later.
const GLOW = 'rgba(255,214,170,0.95)';
const BODY = '#f0b27a';
const BODY_DK = '#d68b4a';
export function dinoArt(stage: Stage): ReactNode {
  // Always a dino now (no egg) — it grows from a small baby as stage.index rises.
  const s = 0.6 + stage.index * 0.13; // baby 0.6 .. ancient 1.25
  return (
    <svg viewBox="0 0 160 160" width="160" height="160" aria-hidden>
      <g transform={`translate(80 96) scale(${s}) translate(-80 -96)`}>
        {/* tail */}
        <path d="M44 104 Q22 100 30 120 Q40 112 52 110 Z" fill={BODY_DK} />
        {/* body */}
        <ellipse cx="78" cy="104" rx="34" ry="24" fill={BODY} />
        {/* legs */}
        <rect x="66" y="118" width="9" height="16" rx="4" fill={BODY_DK} />
        <rect x="86" y="118" width="9" height="16" rx="4" fill={BODY_DK} />
        {/* neck + head */}
        <path d="M96 96 Q108 70 96 58 Q114 60 116 80 Q116 96 104 102 Z" fill={BODY} />
        <circle cx="106" cy="64" r="16" fill={BODY} />
        {/* eye (a single friendly dot — calm, not cartoonish) */}
        <circle cx="112" cy="60" r="3" fill="#3a2a1a" />
        {/* soft glow seed */}
        <circle cx="78" cy="100" r="6" fill={GLOW} opacity="0.5" />
      </g>
    </svg>
  );
}
