// The picture on each arcade card: a small board with the idea of the game
// drawn on it. Squares take the card's ink, the idea takes the accent.
import type { JSX } from "preact";

import type { ArcadeGame } from "../../domain/arcade";

const N = 4;
const cells = Array.from({ length: N * N }, (_, i) => ({ x: i % N, y: Math.floor(i / N) })).filter((c) => (c.x + c.y) % 2 === 1);

const IDEAS: Record<ArcadeGame, JSX.Element> = {
  // A bolt.
  storm: <path d="M2.3 0.4 L1.1 2.2 H1.9 L1.5 3.6 L2.9 1.7 H2.1 Z" fill="var(--accent)" />,
  // A scale: one side weighs more.
  eval: (
    <g fill="none" stroke="var(--accent)" stroke-width="0.16" stroke-linecap="round">
      <path d="M0.7 1.5 L3.3 1" />
      <path d="M2 1.25 V3.3 M1.4 3.3 H2.6" />
      <circle cx="0.7" cy="2.1" r="0.42" fill="var(--accent)" stroke="none" />
      <circle cx="3.3" cy="1.5" r="0.3" />
    </g>
  ),
  // A piece in the crosshairs.
  hanging: (
    <g fill="none" stroke="var(--accent)" stroke-width="0.16" stroke-linecap="round">
      <circle cx="2.5" cy="1.5" r="0.75" />
      <path d="M2.5 0.4 V0.9 M2.5 2.1 V2.6 M1.4 1.5 H1.9 M3.1 1.5 H3.6" />
      <circle cx="2.5" cy="1.5" r="0.22" fill="var(--accent)" stroke="none" />
    </g>
  ),
  // Checks: plus signs.
  checks: (
    <g fill="none" stroke="var(--accent)" stroke-width="0.22" stroke-linecap="round">
      <path d="M1 1.1 V2.1 M0.5 1.6 H1.5" />
      <path d="M2.6 0.5 V1.3 M2.2 0.9 H3" opacity="0.6" />
      <path d="M2.9 2.3 V3.5 M2.3 2.9 H3.5" />
    </g>
  ),
  // One square called out.
  squares: (
    <g>
      <rect x="2" y="1" width="1" height="1" fill="var(--accent)" />
      <path d="M0.5 1.5 H1.6 M2.5 3.5 V2.4" fill="none" stroke="var(--accent)" stroke-width="0.12" stroke-dasharray="0.18 0.18" />
    </g>
  ),
  // The knight's L.
  knight: (
    <g fill="none" stroke="var(--accent)" stroke-width="0.18" stroke-linecap="round" stroke-linejoin="round">
      <path d="M0.5 3.5 V1.5 H1.5 M1.5 1.5 H3.5 V0.5" />
      <circle cx="0.5" cy="3.5" r="0.28" fill="var(--accent)" stroke="none" />
      <circle cx="3.5" cy="0.5" r="0.3" />
    </g>
  ),
  // Light or dark.
  colors: (
    <g>
      <circle cx="2" cy="2" r="1.15" fill="none" stroke="var(--accent)" stroke-width="0.16" />
      <path d="M2 0.85 A1.15 1.15 0 0 1 2 3.15 Z" fill="var(--accent)" />
    </g>
  ),
};

export function GameArt({ game }: { game: ArcadeGame }) {
  return (
    <svg class="arc-art" viewBox="0 0 4 4" aria-hidden="true">
      {cells.map((c) => (
        <rect key={`${c.x}${c.y}`} x={c.x} y={c.y} width="1" height="1" fill="currentColor" opacity="0.09" />
      ))}
      {IDEAS[game]}
    </svg>
  );
}
