import type { ReactNode } from 'react';
import type { Stage } from '@/lib/creature/growth';

// Code-drawn placeholder art (the "hybrid" layer). Warm, calm, no sad/sick
// states. The egg is a special case; later stages share one parameterized dino
// that grows with stage.index. Swap this file for real sprites later.
const GLOW = 'rgba(255,214,170,0.95)';
const BODY = '#f0b27a';
const BODY_DK = '#d68b4a';
export function dinoArt(stage: Stage): ReactNode {
  const s = 0.6 + stage.index * 0.13; // baby 0.6 .. ancient 1.25
  // Chibi cuteness: babies get a proportionally bigger head + eye; this fades to
  // 0 by the teen stage, so the dino matures into better proportions as it grows.
  const cute = Math.max(0, 1 - stage.index / 2); // 1 (baby) -> 0 (teen+)
  const headR = 20 + cute * 8; // baby ~28 -> teen+ 20
  const headCy = 78 - cute * 6; // baby head sits a touch higher
  const eyeR = 3.4 + cute * 1.8; // baby ~5.2
  const eyeCx = 102 + headR * 0.42;
  const eyeCy = headCy - headR * 0.05;
  return (
    <svg viewBox="0 0 160 160" width="160" height="160" aria-hidden>
      <g transform={`translate(80 96) scale(${s}) translate(-80 -96)`}>
        {/* tail */}
        <path d="M52 112 Q30 106 36 126 Q46 118 60 118 Z" fill={BODY_DK} />
        {/* stubby legs */}
        <rect x="66" y="122" width="11" height="15" rx="5" fill={BODY_DK} />
        <rect x="86" y="122" width="11" height="15" rx="5" fill={BODY_DK} />
        {/* round, chubby body */}
        <ellipse cx="80" cy="108" rx="30" ry="25" fill={BODY} />
        {/* belly highlight */}
        <ellipse cx="76" cy="114" rx="15" ry="11" fill="#f6c79a" opacity="0.6" />
        {/* big round head */}
        <circle cx="102" cy={headCy} r={headR} fill={BODY} />
        {/* soft cheek blush */}
        <circle cx={eyeCx - eyeR * 1.7} cy={eyeCy + eyeR * 1.5} r={eyeR * 0.9} fill="#ff968c" opacity="0.3" />
        {/* big eye + sparkle */}
        <circle cx={eyeCx} cy={eyeCy} r={eyeR} fill="#3a2a1a" />
        <circle cx={eyeCx + eyeR * 0.35} cy={eyeCy - eyeR * 0.4} r={eyeR * 0.35} fill="#fff" opacity="0.9" />
        {/* soft glow seed */}
        <circle cx="80" cy="106" r="6" fill={GLOW} opacity="0.5" />
      </g>
    </svg>
  );
}
