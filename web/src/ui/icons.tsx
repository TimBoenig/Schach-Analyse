// Minimal stroke icons (24px grid) so the app needs no icon font.
const base = { fill: "none", stroke: "currentColor", "stroke-width": 2, "stroke-linecap": "round", "stroke-linejoin": "round", viewBox: "0 0 24 24" } as const;

export const IconHome = () => (
  <svg {...base}><path d="M3 11l9-7 9 7M5 9.5V20h5v-6h4v6h5V9.5" /></svg>
);
export const IconGames = () => (
  <svg {...base}><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M7 9h10M7 13h10M7 17h6" /></svg>
);
export const IconBoard = () => (
  <svg {...base}><rect x="3" y="3" width="18" height="18" rx="2" /><path d="M3 9h18M3 15h18M9 3v18M15 3v18" /></svg>
);
export const IconProfile = () => (
  <svg {...base}><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4 4-7 8-7s8 3 8 7" /></svg>
);
export const IconTraining = () => (
  <svg {...base}><path d="M12 2l3 6 6 1-4.5 4.5L18 20l-6-3-6 3 1.5-6.5L3 9l6-1z" /></svg>
);
export const IconSettings = () => (
  <svg {...base}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></svg>
);
export const IconDuel = () => (
  <svg {...base}><path d="M14.5 3.5l6 6M20 4l-9 9M9 15l-4.5 4.5M4 20l3.5-3.5M9.5 12.5L13 16M5.5 4.5l5 5M4 4l5 5" /></svg>
);
export const IconPlayers = () => (
  <svg {...base}><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.3c2.2.7 3.5 2.8 3.5 5.7" /></svg>
);
export const IconFirst = () => (<svg {...base}><path d="M18 18l-6-6 6-6M8 6v12" /></svg>);
export const IconPrev = () => (<svg {...base}><path d="M15 18l-6-6 6-6" /></svg>);
export const IconNext = () => (<svg {...base}><path d="M9 18l6-6-6-6" /></svg>);
export const IconLast = () => (<svg {...base}><path d="M6 18l6-6-6-6M16 6v12" /></svg>);
export const IconFlip = () => (<svg {...base}><path d="M7 4v16M7 20l-3-3M7 20l3-3M17 20V4M17 4l-3 3M17 4l3 3" /></svg>);
export const IconPlus = () => (<svg {...base}><path d="M12 5v14M5 12h14" /></svg>);
export const IconPlay = () => (<svg {...base}><path d="M7 4l13 8-13 8z" /></svg>);
export const IconStop = () => (<svg {...base}><rect x="6" y="6" width="12" height="12" rx="1" /></svg>);
export const IconTrash = () => (<svg {...base}><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14" /></svg>);
export const IconSync = () => (<svg {...base}><path d="M21 12a9 9 0 0 1-15.5 6.2M3 12A9 9 0 0 1 18.5 5.8M18 2v4h-4M6 22v-4h4" /></svg>);
export const IconBack = () => (<svg {...base}><path d="M19 12H5M12 19l-7-7 7-7" /></svg>);
export const IconSpark = () => (<svg {...base}><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z" /></svg>);
export const IconInsights = () => (<svg {...base}><path d="M3 20h18M6 16v-5M10 16V7M14 16v-3M18 16V4" /></svg>);
export const IconMoves = () => (<svg {...base}><path d="M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.4 6.7 19.4l1.2-6L3.4 9.3l6-.7z" /></svg>);
export const IconSearch = () => (<svg {...base}><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>);
export const IconKeyboard = () => (<svg {...base}><rect x="2" y="6" width="20" height="12" rx="2" /><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10" /></svg>);
export const IconOpenings = () => (<svg {...base}><path d="M4 5a2 2 0 0 1 2-2h5v18H6a2 2 0 0 0-2 2zM20 5a2 2 0 0 0-2-2h-5v18h5a2 2 0 0 1 2 2z" /></svg>);
export const IconArrow = () => (
  <svg {...base}><path d="M5 19L18 6M10 6h8v8" /></svg>
);
export const IconFreeBoard = () => (
  <svg {...base}><path d="M9 21h6M10 21l.5-4h3l.5 4M12 3a2.5 2.5 0 0 1 1.6 4.4L15 13H9l1.4-5.6A2.5 2.5 0 0 1 12 3zM8 13h8" /></svg>
);
export const IconReset = () => (
  <svg {...base}><path d="M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5" /></svg>
);
export const IconClose = () => (<svg {...base}><path d="M6 6l12 12M18 6L6 18" /></svg>);
export const IconMore = () => (<svg {...base}><circle cx="5" cy="12" r="1.6" /><circle cx="12" cy="12" r="1.6" /><circle cx="19" cy="12" r="1.6" /></svg>);
export const IconChevron = () => (<svg {...base}><path d="M9 6l6 6-6 6" /></svg>);
export const IconUpload = () => (<svg {...base}><path d="M12 15V4M7 9l5-5 5 5M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4" /></svg>);
export const IconFilter = () => (<svg {...base}><path d="M4 5h16l-6 7.5V19l-4 1.5v-8z" /></svg>);
export const IconAccount = () => (
  <svg {...base}><circle cx="12" cy="12" r="9.5" /><circle cx="12" cy="10" r="3.2" /><path d="M6.2 18.6c1.2-2.3 3.3-3.6 5.8-3.6s4.6 1.3 5.8 3.6" /></svg>
);
export const IconCloud = () => (
  <svg {...base}><path d="M7 18.5h10.5a4 4 0 0 0 .6-8 6 6 0 0 0-11.5 1.6A3.3 3.3 0 0 0 7 18.5z" /></svg>
);
export const IconEye = () => (<svg {...base}><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></svg>);
export const IconEyeOff = () => (<svg {...base}><path d="M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4M6.6 6.6A17 17 0 0 0 2 12s3.6 7 10 7a9.6 9.6 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2" /></svg>);
export const IconBolt = () => (<svg {...base}><path d="M13 2L4 14h7l-1 8 9-12h-7z" /></svg>);
export const IconCpu = () => (<svg {...base}><rect x="6" y="6" width="12" height="12" rx="2" /><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4" /></svg>);
export const IconGauge = () => (<svg {...base}><path d="M4 18a8 8 0 1 1 16 0M12 18l4-6" /></svg>);
export const IconPalette = () => (<svg {...base}><path d="M12 3a9 9 0 1 0 0 18c1.1 0 1.6-.8 1.6-1.6 0-1.2-1-1.5-1-2.6 0-.9.7-1.6 1.6-1.6H17a4 4 0 0 0 4-4c0-4.6-4-8.2-9-8.2z" /><circle cx="7.5" cy="11" r="1" /><circle cx="10" cy="7" r="1" /><circle cx="15" cy="7.5" r="1" /></svg>);
export const IconInfo = () => (<svg {...base}><circle cx="12" cy="12" r="9" /><path d="M12 11v6M12 7.5h.01" /></svg>);
export const IconGlobe = () => (<svg {...base}><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3z" /></svg>);
export const IconTimer = () => (<svg {...base}><circle cx="12" cy="14" r="7" /><path d="M12 14V10M9 3h6" /></svg>);
export const IconTrophy = () => (
  <svg {...base}><path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H4.5a3 3 0 0 0 3.5 4M16 6h3.5a3 3 0 0 1-3.5 4M12 13v4M8.5 20h7M10 17h4" /></svg>
);
export const IconCrown = () => (
  <svg {...base}><path d="M3.5 8l4.5 4 4-6 4 6 4.5-4-2 10h-13zM6 21h12" /></svg>
);
export const IconFlame = () => (
  <svg {...base}><path d="M12 21c-3.9 0-6.5-2.6-6.5-6.2 0-3.4 2.5-5.4 3.6-8.3.9 1.6 1.4 2.8 1.4 4.2C12.6 9 14 7 14 4c3 2.2 4.5 6 4.5 10.3 0 4-2.6 6.7-6.5 6.7z" /></svg>
);
export const IconCheck = () => (
  <svg {...base}><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
);
export const IconShield = () => (
  <svg {...base}><path d="M12 3l7 3v5c0 4.5-3 8.2-7 10-4-1.8-7-5.5-7-10V6zM9 12l2 2 4-4" /></svg>
);
export const IconStar = () => (
  <svg {...base}><path d="M12 3.5l2.6 5.3 5.9.9-4.2 4.1 1 5.8L12 16.9l-5.3 2.7 1-5.8-4.2-4.1 5.9-.9z" /></svg>
);
export const IconRise = () => (
  <svg {...base}><path d="M3 17l6-6 4 4 8-8M15 7h6v6" /></svg>
);
export const IconSwords = () => (
  <svg {...base}><path d="M4 4l9.5 9.5M4 4v4l9 9M4 4h4l9 9M20 4l-6 6M20 4v4l-3 3M20 4h-4l-3 3M14.5 17.5l3 3M17.5 14.5l3 3M6.5 17.5l-3 3M9.5 17.5l-3-3" /></svg>
);
export const IconMoon = () => (<svg {...base}><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z" /></svg>);
export const IconSun = () => (<svg {...base}><circle cx="12" cy="12" r="4" /><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8" /></svg>);
export const IconHourglass = () => (<svg {...base}><path d="M6 3h12M6 21h12M7 3c0 4.5 3 5.5 5 9-2 3.5-5 4.5-5 9M17 3c0 4.5-3 5.5-5 9 2 3.5 5 4.5 5 9" /></svg>);
export const IconKnight = () => (<svg {...base}><path d="M6.5 20.5h11M8 20.5c0-3 1.2-4.6 3-6.2-2-.6-3.6-2.4-3.6-4.8L11 4.5l1.6 1.4c3.6.4 5.9 3.6 5.9 8v6.6" /><path d="M10.2 8.6h.01" /></svg>);
export const IconPawn = () => (<svg {...base}><circle cx="12" cy="6.5" r="3" /><path d="M9.5 20.5h5M8.5 20.5c.2-3 1.6-4.2 2.4-6.5h2.2c.8 2.3 2.2 3.5 2.4 6.5M9 12.5h6" /></svg>);
export const IconSkull = () => (<svg {...base}><path d="M12 3.5c-4.4 0-7.5 3-7.5 7 0 2.4 1.1 4 2.5 5v3.5h10V15.5c1.4-1 2.5-2.6 2.5-5 0-4-3.1-7-7.5-7z" /><path d="M9.5 11h.01M14.5 11h.01M10.5 20v-2M13.5 20v-2" /></svg>);
export const IconCalendar = () => (<svg {...base}><rect x="3.5" y="5" width="17" height="15.5" rx="2" /><path d="M3.5 10h17M8 3v4M16 3v4" /></svg>);
export const IconLock = () => (<svg {...base}><rect x="5" y="10.5" width="14" height="10" rx="2" /><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" /></svg>);
export const IconShare = () => (<svg {...base}><path d="M12 3v12M7 8l5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" /></svg>);
export const IconPause = () => (<svg {...base}><path d="M9 5v14M15 5v14" /></svg>);
