// "Videoplan": the week's videos without writing a script. Ideas come from the
// user's and friends' analysed games and from the trap library; one click builds
// the finished edit, "build all" and "export all" do the whole week, and the post
// texts for TikTok, Reels and Shorts are ready to copy.
import { useEffect, useMemo, useState } from "preact/hooks";

import { FILE_PREFIX } from "../../brand";
import { loadPlayers } from "../../app/players";
import { playerUsernames } from "../../domain/players/models";
import { getSetting, listGames } from "../../storage/db";
import { lang, loadDict, t } from "../../i18n";
import { buildAiPrompt } from "./aiScript";
import { exportProjectFile } from "./batchExport";
import { fitToSong } from "./beatFit";
import { SoundLibrary, useSoundLibrary } from "./SoundLibraryDialog";
import { assignSounds, markUsed, needOf, withSound, type LibrarySound } from "./soundLibrary";
import { download } from "./record";
import { gameIdeas, ideaProject, libraryIdeas, pgnOf, POST_PLATFORMS, postFor, type IdeaFormat, type PostPlatform, type VideoIdea } from "./videoIdeas";
import { dayOf, loadPlan, PER_WEEK, PLAN_ASPECTS, planDay, planProgress, planWeek, replan, restyle, savePlan, slotFromStart, swapIdea, updateSlot, type PlanSlot, type PlanState } from "./videoPlan";
import { REEL_LOOK_LABEL, type StudioProject } from "./model";
import { compile } from "./timeline";

const PLATFORM_NAME: Record<PostPlatform, string> = { tiktok: "TikTok", reels: "Reels", shorts: "Shorts" };
type Filter = "all" | VideoIdea["source"] | "classic";

function sourceLabel(i: VideoIdea): string {
  return i.source === "mine" ? t("Deine Partie") : i.source === "friend" ? t("Freund") : i.kind === "classic" ? t("Klassiker") : t("Falle");
}

/** One line about the idea for the list (inside the app only, so names may appear). */
function pitch(i: VideoIdea): string {
  if (i.source === "library") return i.kind === "classic" ? t("Berühmte Partie: Opfer und Matt") : i.mate ? t("Bekannte Eröffnungsfalle, endet mit Matt") : t("Bekannte Eröffnungsfalle, gewinnt Material");
  const p = { san: i.keySan, opp: i.opponent ?? "?", date: i.date ?? "" };
  const line = i.kind === "mate" ? t("Matt mit {san} gegen {opp}, {date}", p) : i.kind === "punish" ? t("Fehler von {opp} mit {san} bestraft, {date}", p) : t("Starker Zug {san} gegen {opp}, {date}", p);
  return i.source === "friend" && i.player ? `${i.player}: ${line}` : line;
}

const formatLabel = (f: IdeaFormat) => (f === "puzzle" ? t("Rätsel") : t("Edit"));

const locale = () => (lang() === "en" ? "en-GB" : "de-DE");
const dayLabel = (week: string, day: number) => dayOf(week, day).toLocaleDateString(locale(), { weekday: "short", day: "2-digit", month: "2-digit" });

function fileSlug(s: string): string {
  return (
    s
      .toLowerCase()
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 40) || "video"
  );
}

async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function VideoPlan({
  projects,
  onClose,
  onOpen,
  onAdd,
  onAiAnswer,
}: {
  projects: StudioProject[];
  onClose: () => void;
  /** Adds a new project (when given) and opens it. */
  onOpen: (p: StudioProject, isNew: boolean) => void;
  /** Adds projects without opening them. */
  onAdd: (list: StudioProject[]) => void;
  /** The prompt for a long YouTube video was copied: open the AI dialog at the answer step. */
  onAiAnswer: () => void;
}) {
  const [ideas, setIdeas] = useState<VideoIdea[] | null>(null);
  const [plan, setPlanRaw] = useState<PlanState>(() => loadPlan(new Date()));
  const [filter, setFilter] = useState<Filter>("all");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<{ label: string; k: number } | null>(null);
  const [cancel, setCancel] = useState({ v: false });
  // Projects built in this dialog, before the editor's list has them.
  const [made, setMade] = useState<Record<string, StudioProject>>({});
  const { list: library } = useSoundLibrary();
  const [libOpen, setLibOpen] = useState(false);

  const setPlan = (next: PlanState) => {
    savePlan(next);
    setPlanRaw(next);
  };

  useEffect(() => {
    let live = true;
    void (async () => {
      let own: VideoIdea[] = [];
      try {
        const [games, names, players] = await Promise.all([listGames(), getSetting<string[]>("usernames", []), loadPlayers()]);
        const friends = players.filter((p) => p.friend && !p.hidden).map((p) => ({ name: p.name, usernames: playerUsernames(p) }));
        own = gameIdeas(games, { mine: names, friends });
      } catch {
        // no game store (private window): the library alone still makes a plan
      }
      const all = [...own, ...libraryIdeas()];
      if (!live) return;
      setIdeas(all);
      setPlan(planWeek(loadPlan(new Date()), all, new Date()));
    })();
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const byId = useMemo(() => new Map((ideas ?? []).map((i) => [i.id, i])), [ideas]);
  const projectOf = (s: PlanSlot) => (s.projectId ? (made[s.projectId] ?? projects.find((p) => p.id === s.projectId)) : undefined);
  const today = planDay(plan, new Date());

  const build = (idea: VideoIdea, format: IdeaFormat, slot?: PlanSlot): StudioProject | null => {
    const p = ideaProject(idea, { format, aspect: plan.aspect, look: slot?.look, hook: slot?.hook, fromStart: slot ? slotFromStart(plan, slot) : plan.fromStart });
    if (!p) setNote(t("„{name}“ ließ sich nicht bauen: Die Züge der Partie sind nicht vollständig.", { name: idea.name }));
    return p;
  };

  /**
   * Songs from the sound library for freshly built clips: every clip its own song, the best fitting pairs first, songs the
   * week's other clips already have only when the library runs short. The edit is then cut onto its song.
   */
  const withSongs = (list: StudioProject[]): StudioProject[] => {
    if (!plan.sounds || !library?.length || !list.length) return list;
    const taken = new Set(plan.slots.map((s) => projectOf(s)?.video.soundId).filter((x): x is string => !!x));
    const free = library.filter((s) => !taken.has(s.id));
    const pool = free.length >= list.length ? free : library;
    const ids = assignSounds(
      list.map((p) => needOf(p, compile(p))),
      pool,
    );
    const out = list.map((p, i) => {
      const s = pool.find((x) => x.id === ids[i]);
      return s ? songOn(p, s) : p;
    });
    void markUsed(ids.filter((x): x is string => !!x));
    return out;
  };

  const buildSlot = (s: PlanSlot, open: boolean): StudioProject | null => {
    const have = projectOf(s);
    if (have) {
      if (open) onOpen(have, false);
      return have;
    }
    const idea = byId.get(s.ideaId);
    const built = idea && build(idea, s.format, s);
    if (!built) return null;
    const p = withSongs([built])[0];
    setMade((m) => ({ ...m, [p.id]: p }));
    setPlan(updateSlot(plan, s.day, { projectId: p.id }));
    if (open) onOpen(p, true);
    return p;
  };

  const buildAll = (): { items: { slot: PlanSlot; project: StudioProject }[]; next: PlanState } => {
    let next = plan;
    const fresh: StudioProject[] = [];
    const out: { slot: PlanSlot; project: StudioProject }[] = [];
    const raw: { slot: PlanSlot; project: StudioProject; fresh: boolean }[] = [];
    for (const s of plan.slots) {
      const have = projectOf(s);
      if (have) {
        raw.push({ slot: s, project: have, fresh: false });
        continue;
      }
      const idea = byId.get(s.ideaId);
      const p = idea ? build(idea, s.format, s) : null;
      if (p) raw.push({ slot: s, project: p, fresh: true });
    }
    // The week's new clips share out the songs together, so two clips never get the same one while others are free.
    const dressed = withSongs(raw.filter((r) => r.fresh).map((r) => r.project));
    let k = 0;
    for (const r of raw) {
      const p = r.fresh ? dressed[k++] : r.project;
      if (r.fresh) {
        fresh.push(p);
        next = updateSlot(next, r.slot.day, { projectId: p.id });
      }
      out.push({ slot: { ...r.slot, projectId: p.id }, project: p });
    }
    if (fresh.length) {
      setMade((m) => ({ ...m, ...Object.fromEntries(fresh.map((p) => [p.id, p])) }));
      onAdd(fresh);
      setPlan(next);
      setNote(t("{n} Videos gebaut. Sie stehen oben in der Projektliste.", { n: fresh.length }));
    } else setNote(t("Alle Videos der Woche sind schon gebaut."));
    return { items: out, next };
  };

  const postsSheet = (items: { slot: PlanSlot; project: StudioProject; file: string }[]) =>
    items
      .map(({ slot, file }) => {
        const idea = byId.get(slot.ideaId);
        const head = `${dayLabel(plan.week, slot.day)} · ${file}`;
        if (!idea) return head;
        return [head, ...POST_PLATFORMS.map((pl) => `--- ${PLATFORM_NAME[pl]} ---\n${postFor(idea, pl, slot.format)}`)].join("\n\n");
      })
      .join("\n\n==========\n\n");

  const exportAll = async () => {
    const built = buildAll();
    const items = built.items;
    if (!items.length) return;
    const token = { v: false };
    setCancel(token);
    const done: { slot: PlanSlot; project: StudioProject; file: string }[] = [];
    let next = built.next;
    for (const [n, it] of items.entries()) {
      if (token.v) break;
      const label = t("Video {n} von {total}: {name}", { n: n + 1, total: items.length, name: it.project.name });
      setBusy({ label, k: 0 });
      let blob: Blob | null = null;
      try {
        blob = await exportProjectFile(it.project, (k) => setBusy({ label, k }), () => token.v);
      } catch {
        blob = null;
      }
      if (token.v) break;
      if (!blob) {
        setBusy(null);
        setNote(t("Dieser Browser kann die Videos nicht im Schnellverfahren exportieren. Öffne sie einzeln (Bauen › Öffnen) und exportiere dort, am besten in Chrome."));
        return;
      }
      const file = `${FILE_PREFIX}-${plan.week}-${it.slot.day + 1}-${fileSlug(it.project.name)}.mp4`;
      download(blob, file);
      done.push({ ...it, file });
      next = updateSlot(next, it.slot.day, { exported: true, projectId: it.project.id });
      setPlan(next);
    }
    setBusy(null);
    if (done.length) {
      download(new Blob([postsSheet(done)], { type: "text/plain" }), `${FILE_PREFIX}-${plan.week}-posts.txt`);
      setNote(t("{n} Videos und die Beitragstexte sind heruntergeladen. Der Browser fragt eventuell einmal, ob mehrere Downloads erlaubt sind.", { n: done.length }));
    }
  };

  const youtubePrompt = async (idea: VideoIdea) => {
    await loadDict().catch(() => undefined);
    const prompt = buildAiPrompt({
      topic: idea.source === "library" ? idea.name : `${idea.name} (${idea.keySan})`,
      platform: "youtube",
      length: 240,
      notes: "",
      side: idea.side,
      scenario: "lesson",
      answers: { game: pgnOf(idea.sans.slice(0, idea.end)), language: "en", level: "club" },
    });
    if (await copy(prompt)) {
      setNote(t("Prompt kopiert. Füg ihn in ChatGPT, Claude oder Gemini ein und die Antwort hier im nächsten Schritt."));
      onAiAnswer();
    } else setNote(t("Kopieren ging nicht. Erlaub den Zugriff auf die Zwischenablage und versuch es nochmal."));
  };

  const copyPost = async (idea: VideoIdea, format: IdeaFormat, pl: PostPlatform) =>
    setNote((await copy(postFor(idea, pl, format))) ? t("Beitragstext für {x} kopiert.", { x: PLATFORM_NAME[pl] }) : t("Kopieren ging nicht. Erlaub den Zugriff auf die Zwischenablage und versuch es nochmal."));

  const inPlan = new Set(plan.slots.map((s) => s.ideaId));
  const pool = (ideas ?? []).filter((i) => !inPlan.has(i.id) && !plan.used.includes(i.id) && (filter === "all" || (filter === "classic" ? i.kind === "classic" : i.source === filter && !(filter === "library" && i.kind === "classic"))));
  const ownCount = (ideas ?? []).filter((i) => i.source !== "library").length;

  return (
    <div class="studio-modal" role="dialog" aria-modal="true" onClick={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div class="studio-modal-card wide vplan">
        <div class="vplan-head">
          <h3>{t("Videoplan")}</h3>
          <p class="muted small">{t("Jede Woche fertige Videos ohne Skript: aus deinen Partien, denen deiner Freunde und bekannten Fallen. Ein Klick baut den Clip (Englisch, harte Schnitte auf jeden Zug, 10 bis 16 Sekunden, ohne Emojis und Kopfzeile), die Beitragstexte für TikTok, Reels und Shorts liegen bereit.")}</p>
        </div>

        <div class="vplan-bar">
          <div class="ai-field">
            <span>{t("Videos pro Woche")}</span>
            <div class="studio-speed">
              {PER_WEEK.map((n) => (
                <button key={n} class={plan.perWeek === n ? "on" : ""} onClick={() => ideas && setPlan(planWeek({ ...plan, perWeek: n }, ideas, new Date()))} disabled={!!busy}>
                  {n}
                </button>
              ))}
            </div>
          </div>
          <div class="ai-field">
            <span>{t("Format")}</span>
            <div class="studio-speed">
              {PLAN_ASPECTS.map((k) => (
                <button key={k} class={plan.aspect === k ? "on" : ""} onClick={() => setPlan({ ...plan, aspect: k })} disabled={!!busy} title={k === "9:16" ? t("TikTok, Reels, Shorts") : k === "4:5" ? t("Instagram-Feed") : t("Quadrat für Feed und X")}>
                  {k}
                </button>
              ))}
            </div>
          </div>
          <div class="ai-field">
            <span>{t("Start")}</span>
            <div class="studio-speed">
              <button class={!plan.fromStart ? "on" : ""} onClick={() => setPlan({ ...plan, fromStart: false })} disabled={!!busy} title={t("Das Video beginnt direkt in der spannenden Stellung.")}>
                {t("Im Höhepunkt")}
              </button>
              <button class={plan.fromStart ? "on" : ""} onClick={() => setPlan({ ...plan, fromStart: true })} disabled={!!busy} title={t("Das Video beginnt in der Grundstellung und spielt die Partie schnell bis zur spannenden Stellung.")}>
                {t("Aus der Startposition")}
              </button>
            </div>
          </div>
          <div class="ai-field">
            <span>{t("Ton")}</span>
            <div class="studio-speed">
              <button class={!plan.sounds || !library?.length ? "on" : ""} onClick={() => setPlan({ ...plan, sounds: false })} disabled={!!busy} title={t("Der Beat, den das Studio selbst macht")}>
                {t("Beat vom Studio")}
              </button>
              <button
                class={plan.sounds && !!library?.length ? "on" : ""}
                onClick={() => (library?.length ? setPlan({ ...plan, sounds: true }) : setLibOpen(true))}
                disabled={!!busy}
                title={t("Jedes Video bekommt einen eigenen Sound aus deiner Bibliothek, den, der am besten passt, und wird auf dessen Beat geschnitten.")}
              >
                {library?.length ? t("Meine Sounds ({n})", { n: library.length }) : t("Meine Sounds …")}
              </button>
              <button onClick={() => setLibOpen(true)} disabled={!!busy}>
                {t("Bibliothek")}
              </button>
            </div>
          </div>
          <button class="btn ghost" onClick={() => ideas && setPlan(replan(plan, ideas, new Date()))} disabled={!ideas || !!busy} title={t("Plant die sieben Tage ab heute neu. Videos, die schon gebaut sind, bleiben.")}>
            {t("Neu planen")}
          </button>
        </div>
        {ideas && plan.slots.length > 0 && (
          <p class="small muted vplan-progress">
            {(() => {
              const g = planProgress(plan);
              return t("{built} von {total} gebaut, {exported} exportiert, {posted} gepostet", { built: g.built, total: g.total, exported: g.exported, posted: g.posted });
            })()}
          </p>
        )}

        {!ideas && <p class="muted">{t("Suche die besten Momente in deinen Partien …")}</p>}
        {ideas && !ownCount && <p class="muted small">{t("Noch keine analysierten Partien mit starken Momenten: Der Plan nimmt so lange Fallen und berühmte Partien. Sobald Partien analysiert sind, kommen deine eigenen Momente dazu.")}</p>}

        {ideas && (
          <ol class="vplan-week">
            {plan.slots.map((s) => {
              const idea = byId.get(s.ideaId);
              const project = projectOf(s);
              if (!idea) return null;
              return (
                <li key={s.day} class={`vplan-slot ${s.day === today ? "today" : ""} ${s.posted ? "posted" : ""}`}>
                  <div class="vplan-day">
                    <b>{dayLabel(plan.week, s.day)}</b>
                    {s.day === today && <em>{t("heute")}</em>}
                  </div>
                  <div class="vplan-body">
                    <div class="vplan-title">
                      <b>{idea.name}</b>
                      <span class="vplan-chip">{sourceLabel(idea)}</span>
                      <span class="vplan-chip">{formatLabel(s.format)}</span>
                      {s.look && <span class="vplan-chip">{REEL_LOOK_LABEL[s.look].split(" – ")[0]}</span>}
                      {slotFromStart(plan, s) && <span class="vplan-chip">{t("ab Startposition")}</span>}
                      {project && <span class="vplan-chip">{`${Math.round(compile(project).total)} s`}</span>}
                      {project?.video.music === "file" && project.video.musicName && <span class="vplan-chip">{`♪ ${project.video.musicName}`}</span>}
                      {s.exported && <span class="vplan-chip ok">{t("exportiert")}</span>}
                    </div>
                    <small class="muted">{pitch(idea)}</small>
                    <div class="vplan-actions">
                      <button class="btn primary" onClick={() => buildSlot(s, true)} disabled={!!busy}>
                        {project ? t("Öffnen") : t("Bauen")}
                      </button>
                      {!project && (
                        <button class="btn ghost" onClick={() => setPlan(swapIdea(plan, ideas, s.day))} disabled={!!busy}>
                          {t("Andere Idee")}
                        </button>
                      )}
                      {!project && s.format === "edit" && (
                        <button class="btn ghost" onClick={() => setPlan(restyle(plan, s.day))} disabled={!!busy} title={t("Anderer Look und anderer Einstieg für dieses Video")}>
                          {t("Stil wechseln")}
                        </button>
                      )}
                      {!project && (
                        <button class="btn ghost" onClick={() => setPlan(updateSlot(plan, s.day, { fromStart: !slotFromStart(plan, s) }))} disabled={!!busy} title={t("Dieses Video aus der Startposition beginnen oder im Höhepunkt")}>
                          {slotFromStart(plan, s) ? t("Im Höhepunkt starten") : t("Aus der Startposition")}
                        </button>
                      )}
                      <span class="vplan-copy" role="group" aria-label={t("Beitragstext kopieren")}>
                        <span class="faint">{t("Text:")}</span>
                        {POST_PLATFORMS.map((pl) => (
                          <button key={pl} onClick={() => void copyPost(idea, s.format, pl)}>
                            {PLATFORM_NAME[pl]}
                          </button>
                        ))}
                      </span>
                      <label class="vplan-posted">
                        <input type="checkbox" checked={!!s.posted} onChange={() => setPlan(updateSlot(plan, s.day, { posted: !s.posted }))} /> {t("gepostet")}
                      </label>
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        )}

        {busy && (
          <div class="vplan-busy">
            <small>{busy.label}</small>
            <div class="studio-bar">
              <span style={{ width: `${Math.round(busy.k * 100)}%` }} />
            </div>
            <button class="btn ghost" onClick={() => (cancel.v = true)}>
              {t("Abbrechen")}
            </button>
          </div>
        )}
        {note && <p class="small vplan-note">{note}</p>}

        <div class="studio-modal-actions">
          <button class="btn primary" onClick={() => buildAll()} disabled={!ideas || !!busy}>
            {t("Alle bauen")}
          </button>
          <button class="btn" onClick={() => void exportAll()} disabled={!ideas || !!busy} title={t("Baut alle Videos der Woche, lädt sie als MP4 herunter und dazu eine Textdatei mit allen Beitragstexten.")}>
            {t("Alle exportieren (MP4 + Texte)")}
          </button>
          <span class="studio-controls-gap" />
          <button class="btn ghost" onClick={onClose} disabled={!!busy}>
            {t("Schließen")}
          </button>
        </div>

        {ideas && (
          <details class="vplan-more">
            <summary>{t("Weitere Ideen ({n})", { n: pool.length })}</summary>
            <div class="studio-speed wrap">
              {(
                [
                  ["all", t("Alle")],
                  ["mine", t("Deine Partien")],
                  ["friend", t("Freunde")],
                  ["library", t("Fallen")],
                  ["classic", t("Klassiker")],
                ] as [Filter, string][]
              ).map(([k, label]) => (
                <button key={k} class={filter === k ? "on" : ""} onClick={() => setFilter(k)}>
                  {label}
                </button>
              ))}
            </div>
            <ul class="vplan-ideas">
              {pool.slice(0, 16).map((i) => (
                <li key={i.id}>
                  <div>
                    <b>{i.name}</b> <span class="vplan-chip">{sourceLabel(i)}</span>
                    <small class="muted">{pitch(i)}</small>
                  </div>
                  <div class="vplan-actions">
                    {(["edit", "puzzle"] as IdeaFormat[]).map((f) => (
                      <button
                        key={f}
                        class="btn ghost"
                        onClick={() => {
                          const p = build(i, f);
                          if (p) onOpen(p, true);
                        }}
                      >
                        {f === "edit" ? t("Edit bauen") : t("Rätsel bauen")}
                      </button>
                    ))}
                    <button class="btn ghost" onClick={() => void youtubePrompt(i)} title={t("Kopiert einen fertigen Prompt für eine YouTube-Lektion (etwa 4 Minuten, quer) zu genau dieser Partie.")}>
                      {t("YouTube lang (KI)")}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
      {libOpen && <SoundLibrary onClose={() => setLibOpen(false)} />}
    </div>
  );
}

/** A clip cut onto a library song, mixed like the clip maker does it (song up front, a light kick on the beat). */
function songOn(p: StudioProject, s: LibrarySound): StudioProject {
  const base = withSound(p, s);
  return fitToSong({ ...base, video: { ...base.video, musicVolume: 0.9, beatPulse: 0.55 } }, s.map).project;
}
