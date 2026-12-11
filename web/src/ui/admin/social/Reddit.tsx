// Reddit tab: scans new posts of chosen subreddits, lists keyword matches and
// builds a copy-ready draft pack per post. Reads only; the admin posts by hand.
import { useMemo, useState } from "preact/hooks";

import { redditScan } from "../../../app/socialApi";
import { buildDraftPack, DEFAULT_KEYWORDS, logSet, matchKeywords, type LogEntry, type LogStatus, type RedditPost } from "../../../domain/social/reddit";
import { t } from "../../../i18n";
import { fmtAgo, Panel } from "./parts";

const KEY = "schach.admin.reddit";
const STATUS: Record<LogStatus, string> = { drafted: t("Entwurf kopiert"), posted: t("Gepostet"), skipped: t("Übersprungen") };

interface Saved {
  subs: string;
  keywords: string;
  log: LogEntry[];
}
const read = (): Saved => {
  try {
    return { subs: "chess, chessbeginners", keywords: DEFAULT_KEYWORDS.join(", "), log: [], ...(JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Saved>) };
  } catch {
    return { subs: "chess, chessbeginners", keywords: DEFAULT_KEYWORDS.join(", "), log: [] };
  }
};
const split = (s: string) => s.split(/[,\n]/).map((x) => x.trim()).filter(Boolean);

export function Reddit() {
  const [saved, setSaved] = useState(read);
  const [posts, setPosts] = useState<RedditPost[] | null>(null);
  const [mode, setMode] = useState<"oauth" | "public" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [hideDone, setHideDone] = useState(true);
  const [open, setOpen] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  const update = (next: Partial<Saved>) => {
    const s = { ...saved, ...next };
    setSaved(s);
    localStorage.setItem(KEY, JSON.stringify(s));
  };
  const status = (id: string) => saved.log.find((e) => e.id === id)?.status;
  const mark = (p: RedditPost, st: LogStatus) => update({ log: logSet(saved.log, p, st) });

  const scan = async () => {
    setBusy(true);
    setProblem(null);
    const r = await redditScan(split(saved.subs));
    setBusy(false);
    if (!r.ok) return setProblem(r.reason === "unconfigured" ? t("Der Admin-Zugang ist auf dem Server noch nicht eingerichtet.") : t("Der Abruf hat nicht geklappt.") + (r.detail ? ` [${r.detail}]` : ""));
    setPosts(r.stats.posts);
    setMode(r.stats.mode);
    const errs = Object.entries(r.stats.errors);
    if (errs.length) setProblem(errs.map(([s, m]) => `r/${s}: ${m}`).join(" · "));
  };

  const hits = useMemo(() => {
    const kw = split(saved.keywords);
    return (posts ?? []).map((p) => ({ p, found: matchKeywords(p, kw) })).filter((h) => h.found.length && !(hideDone && status(h.p.id)));
  }, [posts, saved.keywords, saved.log, hideDone]);

  const copy = async (p: RedditPost) => {
    await navigator.clipboard.writeText(buildDraftPack(p));
    setCopied(p.id);
    if (!status(p.id)) mark(p, "drafted");
    window.setTimeout(() => setCopied(null), 2500);
  };

  return (
    <div class="soc-grid">
      <Panel wide title={t("Reddit-Scanner")} sub={t("Liest neue Beiträge der gewählten Subreddits und zeigt Treffer zu deinen Stichwörtern. Es wird nichts gepostet: Du kopierst den Entwurfs-Auftrag in eine KI, prüfst den Text und postest selbst von deinem Konto.")}>
        <div class="row">
          <label class="small" style="flex:1;min-width:14rem">
            {t("Subreddits (Komma getrennt, höchstens 8)")}
            <input class="input" value={saved.subs} onInput={(e) => update({ subs: (e.target as HTMLInputElement).value })} />
          </label>
          <label class="small" style="flex:2;min-width:14rem">
            {t("Stichwörter (Wortanfänge reichen)")}
            <input class="input" value={saved.keywords} onInput={(e) => update({ keywords: (e.target as HTMLInputElement).value })} />
          </label>
        </div>
        <div class="row">
          <button class="btn primary" disabled={busy || !split(saved.subs).length} onClick={() => void scan()}>
            {busy ? t("Lädt …") : t("Neue Beiträge abrufen")}
          </button>
          <label class="small">
            <input type="checkbox" checked={hideDone} onChange={(e) => setHideDone((e.target as HTMLInputElement).checked)} /> {t("Bearbeitete ausblenden")}
          </label>
          {mode && <span class="small faint">{mode === "oauth" ? t("Über die Reddit-API") : t("Über die öffentlichen Reddit-Adressen")}</span>}
        </div>
        {problem && <p class="soc-banner bad">{problem}</p>}
      </Panel>

      {posts && (
        <Panel wide title={t("Treffer")} sub={t("{n} von {all} Beiträgen passen zu den Stichwörtern.", { n: hits.length, all: posts.length })}>
          {hits.length === 0 && <p class="muted">{t("Keine Treffer. Andere Stichwörter oder Subreddits probieren.")}</p>}
          {hits.map(({ p, found }) => {
            const st = status(p.id);
            return (
              <article key={p.id} class="soc-reddit-hit" style="border-top:1px solid var(--line, #8883);padding:.75rem 0">
                <h4 style="margin:0">
                  <a href={p.url} target="_blank" rel="noopener noreferrer">
                    {p.title}
                  </a>
                </h4>
                <p class="small muted">
                  r/{p.sub} · {fmtAgo(p.created)} · {t("{n} Punkte", { n: p.score })} · {t("{n} Kommentare", { n: p.comments })} · {found.join(", ")}
                  {st && <strong> · {STATUS[st]}</strong>}
                </p>
                {open === p.id ? (
                  <>
                    <p class="small">{p.text.slice(0, 400) || t("Kein Text, nur Titel.")}</p>
                    <textarea class="input" readOnly rows={12} style="width:100%;font-family:monospace;font-size:.8rem" value={buildDraftPack(p)} onFocus={(e) => (e.target as HTMLTextAreaElement).select()} />
                  </>
                ) : null}
                <div class="row">
                  <button class="btn primary" onClick={() => void copy(p)}>
                    {copied === p.id ? t("Kopiert") : t("Alles für die KI kopieren")}
                  </button>
                  <button class="btn ghost" onClick={() => setOpen(open === p.id ? null : p.id)}>
                    {open === p.id ? t("Vorschau schließen") : t("Vorschau")}
                  </button>
                  <button class="btn" onClick={() => mark(p, "posted")}>
                    {t("Habe gepostet")}
                  </button>
                  <button class="btn ghost" onClick={() => mark(p, "skipped")}>
                    {t("Überspringen")}
                  </button>
                </div>
              </article>
            );
          })}
        </Panel>
      )}

      <Panel wide title={t("Bearbeitet")} sub={t("Kurzlog auf diesem Gerät: welche Beiträge du schon angefasst hast.")} actions={saved.log.length ? <button class="btn ghost" onClick={() => update({ log: [] })}>{t("Log leeren")}</button> : undefined}>
        {saved.log.length === 0 && <p class="muted">{t("Noch nichts bearbeitet.")}</p>}
        {saved.log.map((e) => (
          <p key={e.id} class="small">
            <strong>{STATUS[e.status]}</strong> · {fmtAgo(e.at)} · r/{e.sub} ·{" "}
            <a href={e.url} target="_blank" rel="noopener noreferrer">
              {e.title}
            </a>
          </p>
        ))}
      </Panel>
    </div>
  );
}
