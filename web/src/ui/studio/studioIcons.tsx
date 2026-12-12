// Small line icons for the studio's panels and menus (24px grid, stroke follows the text colour).
import type { ComponentChildren } from "preact";

const PATHS: Record<string, ComponentChildren> = {
  scene: <path d="M4 5h16v14H4zM4 9h16M8 5v4M16 5v4" />,
  layers: <path d="M12 3 3 8l9 5 9-5zM3 13l9 5 9-5M3 17.5l9 5 9-5" />,
  look: <path d="M12 3a9 9 0 1 0 0 18c1.3 0 2-.8 2-1.8 0-1.2-1-1.5-1-2.7 0-1 .8-1.5 1.8-1.5H17a4 4 0 0 0 4-4C21 6.6 17 3 12 3zM7.5 11h.01M10 7.5h.01M14.5 7.5h.01" />,
  sound: <path d="M4 10v4h4l5 4V6L8 10zM16.5 9a4 4 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11" />,
  magic: <path d="M4 20 15 9M17 3v3M15.5 4.5h3M20 9v2M19 10h2M11 3v1.5M10.25 3.75h1.5" />,
  tools: <path d="M14.7 6.3a4 4 0 0 0-5.4 5L3 17.6 6.4 21l6.3-6.3a4 4 0 0 0 5-5.4L15 12l-3-3z" />,
  plus: <path d="M12 5v14M5 12h14" />,
  chevron: <path d="m6 9 6 6 6-6" />,
  spark: <path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M18 6l-2.5 2.5M8.5 15.5 6 18" />,
  bolt: <path d="M13 2 4 14h7l-1 8 9-12h-7z" />,
  more: (
    <>
      <circle cx="5.5" cy="12" r="1.3" fill="currentColor" />
      <circle cx="12" cy="12" r="1.3" fill="currentColor" />
      <circle cx="18.5" cy="12" r="1.3" fill="currentColor" />
    </>
  ),
  export: <path d="M12 15V3m0 0L7.5 7.5M12 3l4.5 4.5M5 14v5h14v-5" />,
  undo: <path d="M9 7 4 12l5 5M4 12h10a6 6 0 0 1 6 6" />,
  redo: <path d="m15 7 5 5-5 5M20 12H10a6 6 0 0 0-6 6" />,
  back: <path d="m15 6-6 6 6 6" />,
  shield: <path d="M12 3 5 6v5c0 4.5 3 8 7 10 4-2 7-5.5 7-10V6z" />,
  speed: <path d="M12 14l4-5M4.5 17a8.5 8.5 0 1 1 15 0" />,
  clock: <path d="M12 7v5l3 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z" />,
  media: <path d="M4 4h16v16H4zM8 4v16M16 4v16M4 8h4M4 12h4M4 16h4M16 8h4M16 12h4M16 16h4" />,
  // editor shell (menu bar, tool bar, docks)
  file: <path d="M14 3H6v18h12V7zM14 3v4h4M12 11v6M9 14h6" />,
  folder: <path d="M3 6h6l2 2h10v11H3z" />,
  save: <path d="M5 3h11l3 3v15H5zM8 3v5h7V3M8 14h8v7H8z" />,
  import: <path d="M12 3v12m0 0-4.5-4.5M12 15l4.5-4.5M5 14v5h14v-5" />,
  fullscreen: <path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />,
  keyboard: <path d="M3 6h18v12H3zM7 10h.01M11 10h.01M15 10h.01M7 14h10" />,
  play: <path d="M7 5v14l11-7z" />,
  pause: <path d="M8 5v14M16 5v14" />,
  stop: <path d="M6 6h12v12H6z" />,
  skipBack: <path d="M6 5v14M19 5 9 12l10 7z" />,
  skipFwd: <path d="M18 5v14M5 5l10 7-10 7z" />,
  text: <path d="M5 6V4h14v2M12 4v16M9 20h6" />,
  help: <path d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6M12 17h.01" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  history: <path d="M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 2" />,
  forward: <path d="m9 6 6 6-6 6" />,
  arrow: <path d="M5 19 19 5M10 5h9v9" />,
  dock: <path d="M3 4h18v16H3zM9 4v16M9 14h12" />,
  gallery: <path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM16.5 13v7M13 16.5h7" />,
};

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  return (
    <svg class="sicon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      {PATHS[name]}
    </svg>
  );
}
