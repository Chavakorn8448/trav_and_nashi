import type { ReactNode } from 'react';
import type { Stage } from '@/lib/creature/growth';

// Code-drawn placeholder art (the "hybrid" layer). Warm, calm, no sad/sick
// states. The egg is a special case; later stages share one parameterized dino
// that grows with stage.index. Swap this file for real sprites later.
const GLOW = 'rgba(255,214,170,0.95)';
const BODY = '#f0b27a';
const BODY_DK = '#d68b4a';
const EGG = '#f3ddc2';

export function dinoArt(stage: Stage): ReactNode {
  if (stage.index === 0) {
    return (
      <svg viewBox="0 0 160 160" width="160" height="160" aria-hidden>
        <ellipse cx="80" cy="92" rx="42" ry="54" fill={EGG} />
        <ellipse cx="68" cy="78" rx="9" ry="13" fill="#fff" opacity="0.5" />
        <circle cx="92" cy="104" r="6" fill={BODY} opacity="0.55" />
        <circle cx="74" cy="116" r="4" fill={BODY} opacity="0.55" />
      </svg>
    );
  }
  // Grow with stage: scale up and lengthen the neck/tail as index rises.
  const s = 0.7 + stage.index * 0.12; // 0.82 .. 1.3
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
