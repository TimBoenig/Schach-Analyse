// "Follow EndGameKing": a small note in the corner that shows now and then
// (rules in domain/socialNote.ts), plus the same links as a row for
// Settings › Über. Only platforms with a link in brand.ts appear.
import type { JSX } from "preact";
import { useEffect, useState } from "preact/hooks";

import { BRAND, type SocialId, socialLinks } from "../../brand";
import { EMPTY_SOCIAL_STATE, markDone, markShown, mayShowSocial, parseSocialState, recordVisit, type SocialNoteState } from "../../domain/socialNote";
import { localDay } from "../../domain/profile/history";
import { t } from "../../i18n";
import { IconClose } from "../icons";
import { type Route } from "../router";
import { currentShow, takeAuto } from "../stage/store";

const KEY = "schach.social";
// Wait a little: the note should never be the first thing someone sees.
const DELAY_MS = 25000;
// Pages where a note in the corner would cover work (board, studio, a running session).
const QUIET_VIEWS: Route["view"][] = ["analysis", "board", "play", "eboard", "arcade", "training", "studio", "admin", "landing", "legal", "account"];

const base = { fill: "none", stroke: "currentColor", "stroke-width": 2, "stroke-linecap": "round", "stroke-linejoin": "round", viewBox: "0 0 24 24" } as const;
const ICONS: Record<SocialId, () => JSX.Element> = {
  youtube: () => (
    <svg {...base}>
      <rect x="2.5" y="5.5" width="19" height="13" rx="4" />
      <path d="M10 9.3v5.4l4.6-2.7z" fill="currentColor" />
    </svg>
  ),
  tiktok: () => (
    <svg {...base}>
      <path d="M14 3v11.5a3.5 3.5 0 1 1-3.5-3.5M14 3c.4 2.6 2.2 4.4 5 4.6" />
    </svg>
  ),
  x: () => (
    <svg {...base}>
      <path d="M4 4l16 16M20 4L4 20" />
    </svg>
  ),
  instagram: () => (
    <svg {...base}>
      <rect x="3.5" y="3.5" width="17" height="17" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="17.2" cy="6.8" r="0.6" fill="currentColor" />
    </svg>
  ),
};

function read(): SocialNoteState | null {
  try {
    return parseSocialState(JSON.parse(localStorage.getItem(KEY) ?? "null"));
  } catch {
    // Storage blocked: without memory the note would come back every visit, so it stays away.
    return null;
  }
}

function write(s: SocialNoteState): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // Not saved; the note already stays away while storage is blocked.
  }
}

/** The platforms as link buttons; `onFollow` runs when one is opened. */
export function SocialLinks({ onFollow }: { onFollow?: () => void }) {
  const links = socialLinks();
  if (!links.length) return null;
  return (
    <div class="social-links">
      {links.map((l) => {
        const Icon = ICONS[l.id];
        return (
          <a key={l.id} href={l.url} target="_blank" rel="noopener noreferrer" onClick={onFollow}>
            <Icon />
            {l.name}
          </a>
        );
      })}
    </div>
  );
}

/** Remembers that the player followed, so the note never asks again. */
export function markFollowed(): void {
  const s = read();
  if (s) write(markDone(s));
}

export function SocialNote({ view }: { view: Route["view"] }) {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<SocialNoteState>(EMPTY_SOCIAL_STATE);
  const links = socialLinks().length;

  useEffect(() => {
    const stored = read();
    if (!stored || !links) return;
    const s = recordVisit(stored, localDay(Date.now() / 1000));
    write(s);
    setState(s);
    if (!mayShowSocial(s, Date.now(), links)) return;
    const timer = window.setTimeout(() => {
      // Lucena's explanations come first; at most one unasked thing per visit.
      if (currentShow() || QUIET_VIEWS.includes(currentView) || !takeAuto()) return;
      const shown = markShown(s, Date.now());
      write(shown);
      setState(shown);
      setOpen(true);
    }, DELAY_MS);
    return () => window.clearTimeout(timer);
  }, []);

  currentView = view;
  if (!open) return null;
  const close = (forever: boolean) => {
    if (forever) {
      const done = markDone(state);
      write(done);
      setState(done);
    }
    setOpen(false);
  };
  return (
    <aside class="social-note" role="dialog" aria-label={t("{BRAND} folgen", { BRAND })}>
      <button class="btn small ghost social-close" onClick={() => close(false)} aria-label={t("Schließen")}>
        <IconClose />
      </button>
      <h3>{t("Folge {BRAND}", { BRAND })}</h3>
      <p>{t("Kurze Schachclips, Fallen und Lektionen aus echten Partien. Neue Funktionen siehst du dort zuerst.")}</p>
      <SocialLinks onFollow={() => close(true)} />
      <div class="social-later">
        <button class="btn small ghost" onClick={() => close(false)}>
          {t("Später")}
        </button>
        <button class="btn small ghost" onClick={() => close(true)}>
          {t("Nicht mehr zeigen")}
        </button>
      </div>
    </aside>
  );
}

// The page shown when the timer fires (the effect above runs once per load).
let currentView: Route["view"] = "home";
