// The admin area as a page of its own: a side rail on wide screens, a tab row
// on phones. Usage numbers, the social media dashboard and the video studio.
import type { ComponentChildren } from "preact";

import { clearAdmin } from "../../app/adminApi";
import { BRAND } from "../../brand";
import { t } from "../../i18n";
import { IconBack, IconInsights } from "../icons";
import { navigate, type AdminSection } from "../router";
import { AdminPanel } from "./AdminPanel";
import { SocialView } from "./social/SocialView";

const svg = { width: 20, height: 20, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": 1.8, "stroke-linecap": "round", "stroke-linejoin": "round" } as const;
const IconSocial = () => (
  <svg {...svg}>
    <circle cx="18" cy="5" r="3" />
    <circle cx="6" cy="12" r="3" />
    <circle cx="18" cy="19" r="3" />
    <path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4" />
  </svg>
);
const IconFilm = () => (
  <svg {...svg}>
    <rect x="3" y="4" width="18" height="16" rx="2" />
    <path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4" />
  </svg>
);
const IconLock = () => (
  <svg {...svg}>
    <rect x="5" y="11" width="14" height="10" rx="2" />
    <path d="M8 11V7a4 4 0 0 1 8 0v4" />
  </svg>
);

interface NavItem {
  key: AdminSection | "studio";
  label: string;
  icon: () => ComponentChildren;
  sub?: { key: AdminSection; label: string }[];
}

const NAV: NavItem[] = [
  { key: "usage", label: t("Nutzung"), icon: IconInsights },
  {
    key: "social",
    label: t("Social Media"),
    icon: IconSocial,
    sub: [
      { key: "social", label: t("Überblick") },
      { key: "compare", label: t("Vergleich und Verlauf") },
      { key: "posts", label: t("Beiträge") },
      { key: "findings", label: t("Erkenntnisse") },
      { key: "feedback", label: t("Feedback") },
      { key: "export", label: t("KI-Export") },
      { key: "reddit", label: t("Reddit") },
      { key: "connections", label: t("Verbindungen") },
    ],
  },
  { key: "studio", label: t("Videostudio"), icon: IconFilm },
];

const SOCIAL: AdminSection[] = ["social", "compare", "posts", "findings", "feedback", "export", "connections", "reddit"];

export function AdminShell({ section }: { section: AdminSection }) {
  const inSocial = SOCIAL.includes(section);
  const go = (key: AdminSection | "studio") => navigate(key === "studio" ? { view: "studio" } : { view: "admin", section: key });
  const signOut = () => {
    clearAdmin();
    navigate({ view: "settings" });
  };
  return (
    <div class="adm">
      <aside class="adm-side">
        <div class="adm-brand">
          <img src="/icons/logo.svg" alt="" width={30} height={30} />
          <div>
            <strong>{BRAND}</strong>
            <span>{t("Admin")}</span>
          </div>
        </div>
        <nav class="adm-nav" aria-label={t("Admin-Bereich")}>
          {NAV.map((item) => {
            const active = item.key === "social" ? inSocial : item.key === section;
            return (
              <div key={item.key} class="adm-nav-group">
                <button class={`adm-nav-item${active ? " active" : ""}`} aria-current={active ? "page" : undefined} onClick={() => go(item.key)}>
                  <item.icon />
                  <span>{item.label}</span>
                  {item.key === "studio" && <span class="adm-nav-tag">{t("öffnet groß")}</span>}
                </button>
                {item.sub && active && (
                  <div class="adm-nav-sub">
                    {item.sub.map((s) => (
                      <button key={s.key} class={s.key === section ? "active" : ""} aria-current={s.key === section ? "page" : undefined} onClick={() => go(s.key)}>
                        {s.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </nav>
        <div class="adm-side-foot">
          <button class="adm-nav-item" onClick={() => navigate({ view: "home" })}>
            <IconBack />
            <span>{t("Zur App")}</span>
          </button>
          <button class="adm-nav-item" onClick={signOut}>
            <IconLock />
            <span>{t("Abmelden")}</span>
          </button>
        </div>
      </aside>
      {/* Phones: the sections as one scrolling tab row on top. */}
      <nav class="adm-tabs" aria-label={t("Admin-Bereich")}>
        <button class="adm-tab-back" onClick={() => navigate({ view: "home" })} aria-label={t("Zur App")}>
          <IconBack />
        </button>
        {NAV.map((item) => {
          const active = item.key === "social" ? inSocial : item.key === section;
          return (
            <button key={item.key} class={active ? "active" : ""} onClick={() => go(item.key)}>
              {item.label}
            </button>
          );
        })}
      </nav>
      <main class="adm-main">
        {section === "usage" ? (
          <>
            <header class="adm-head">
              <div>
                <span class="adm-eyebrow">{t("Admin")}</span>
                <h1>{t("Nutzung")}</h1>
                <p class="muted small">{t("Konten, Aktivität und Besucher der App. Nur Summen, keine persönlichen Daten.")}</p>
              </div>
            </header>
            <section class="card adm-card" data-in="">
              <AdminPanel />
            </section>
          </>
        ) : (
          <SocialView tab={section} onTab={(s) => go(s)} />
        )}
      </main>
    </div>
  );
}
