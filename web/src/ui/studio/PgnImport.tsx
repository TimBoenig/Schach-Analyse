// "Partie laden": paste or open a PGN file (one game or a whole database),
// pick the game, choose how the video should look and feel, and get a project
// with one scene per move, ready for a voice-over.
import { useEffect, useMemo, useState } from "preact/hooks";

import { buildGameProject, defaultGameOptions, GAME_FORMATS, gameSubtitle, gameTitle, lastMoveNo, type CommentUse, type GameFormat, type GameVideoOptions, type VariationUse } from "./gameVideo";
import { THEMES, VIEW_LABEL, VIEWS, type BoardView, type StudioProject, type ThemeId } from "./model";
import { gameInfo, gameStats, parsePgnGames, type PgnGame } from "./pgnGame";
import { Field, Section, Seg, Slider, Toggle } from "./studioUi";
import { compile } from "./timeline";
import { dec, t } from "../../i18n";

const FORMAT_LABEL: Record<GameFormat, () => string> = {
  lesson: () => t("YouTube 16:9 (Lehrvideo)"),
  portrait: () => t("Hochformat 9:16"),
  feed: () => t("Feed 4:5"),
  square: () => t("Quadrat 1:1"),
};
const COMMENT_LABEL: Record<CommentUse, () => string> = { speech: () => t("Als Sprechtext"), subtitle: () => t("Als Untertitel"), both: () => t("Beides"), off: () => t("Weglassen") };
const VARIATION_LABEL: Record<VariationUse, () => string> = { off: () => t("Keine"), main: () => t("Nur Hauptvarianten"), all: () => t("Auch Untervarianten") };

// i18n: theme ids
const GAME_THEMES: ThemeId[] = ["turnier", "holz", "walnuss", "marmor", "nova", "neon"];

const SAMPLE = `[Event "Paris"]
[Site "Paris FRA"]
[Date "1858.??.??"]
[White "Morphy, Paul"]
[Black "Duke Karl / Count Isouard"]
[Result "1-0"]
[ECO "C41"]
[Opening "Philidor Defense"]

1. e4 e5 2. Nf3 d6 3. d4 Bg4?! 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3! Qe7 8. Nc3 c6 9. Bg5 b5? 10. Nxb5! cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7! Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+!! Nxb8 17. Rd8# 1-0`;

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;

export function PgnImport({ initialText = "", onClose, onCreate }: { initialText?: string; onClose: () => void; onCreate: (p: StudioProject) => void }) {
  const [text, setText] = useState(initialText);
  const [query, setQuery] = useState("");
  const [pick, setPick] = useState(0);
  const games = useMemo(() => (text.trim() ? parsePgnGames(text) : []), [text]);
  const game: PgnGame | undefined = games[Math.min(pick, games.length - 1)];
  const [opts, setOpts] = useState<GameVideoOptions>(() => defaultGameOptions());
  // A new game brings its own sensible defaults (clocks, quick opening), the look chosen so far stays.
  useEffect(() => {
    if (!game) return;
    const d = defaultGameOptions(game);
    setOpts((o) => ({ ...o, from: 1, to: 0, clocks: d.clocks, quickUntil: d.quickUntil }));
  }, [game]);
  const set = (patch: Partial<GameVideoOptions>) => setOpts((o) => ({ ...o, ...patch }));
  const built = useMemo(() => (game && game.moves.length ? buildGameProject(game, opts) : null), [game, opts]);
  const total = useMemo(() => (built ? compile(built).total : 0), [built]);
  const info = game ? gameInfo(game) : null;
  const stats = game ? gameStats(game) : null;
  const last = game ? lastMoveNo(game) : 1;

  const readFile = async (file: File) => {
    // A big database is cut: the picker shows at most 500 games anyway.
    setText((await file.text()).slice(0, 4_000_000));
    setPick(0);
  };
  const list = games
    .map((g, i) => ({ g, i, info: gameInfo(g) }))
    .filter(({ info: x }) => !query.trim() || `${x.white} ${x.black} ${x.event} ${x.year}`.toLowerCase().includes(query.trim().toLowerCase()))
    .slice(0, 200);

  return (
    <div class="studio-modal" role="dialog" aria-modal="true" aria-label={t("Partie aus PGN laden")} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div class="studio-modal-card wide pgn-import">
        <div class="pgn-head">
          <h3>{t("Partie aus PGN laden")}</h3>
          <p class="muted small">{t("Für kommentierte Partien mit deiner Stimme: jeder Halbzug wird eine Szene, die du einzeln timen, beschriften und mit Bildern versehen kannst.")}</p>
        </div>
        <div
          class={`pgn-drop ${text.trim() ? "filled" : ""}`}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const f = e.dataTransfer?.files?.[0];
            if (f) void readFile(f);
          }}
        >
          <textarea
            rows={text.trim() ? 4 : 7}
            value={text}
            placeholder={t("PGN hier einfügen (Strg+V) oder eine .pgn-Datei hierher ziehen …")}
            spellcheck={false}
            onInput={(e) => {
              setText(e.currentTarget.value);
              setPick(0);
            }}
          />
          <div class="pgn-drop-actions">
            <label class="btn ghost">
              {t("Datei öffnen…")}
              <input type="file" accept=".pgn,.txt,application/x-chess-pgn,text/plain" hidden onChange={(e) => e.currentTarget.files?.[0] && void readFile(e.currentTarget.files[0])} />
            </label>
            {!text.trim() && (
              <button class="btn ghost" onClick={() => setText(SAMPLE)}>
                {t("Beispiel: Opernpartie 1858")}
              </button>
            )}
            {text.trim() && (
              <button class="btn ghost" onClick={() => setText("")}>
                {t("Leeren")}
              </button>
            )}
          </div>
        </div>

        {text.trim() && !games.length && <p class="studio-warn">{t("In diesem Text steht keine lesbare Partie.")}</p>}

        {games.length > 1 && (
          <div class="pgn-games">
            <div class="pgn-games-head">
              <b>{t("{n} Partien in der Datei", { n: games.length })}</b>
              <input value={query} placeholder={t("Spieler, Turnier oder Jahr suchen")} onInput={(e) => setQuery(e.currentTarget.value)} />
            </div>
            <ol>
              {list.map(({ i, info: x, g }) => (
                <li key={i}>
                  <button class={i === pick ? "on" : ""} onClick={() => setPick(i)}>
                    <span class="pgn-game-title">{gameTitle(x)}</span>
                    <span class="pgn-game-meta">
                      {[x.event, x.year, x.result, t("{n} Züge", { n: lastMoveNo(g) })].filter(Boolean).join(" · ")}
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          </div>
        )}

        {game && info && stats && (
          <>
            <div class="pgn-summary">
              <div>
                <b class="pgn-title">{gameTitle(info)}</b>
                <span class="muted small">{[gameSubtitle(info), [info.eco, info.opening].filter(Boolean).join(" ")].filter(Boolean).join(" · ")}</span>
              </div>
              <ul class="pgn-facts">
                <li>{t("{n} Züge", { n: last })}</li>
                {info.result && <li>{info.result}</li>}
                {stats.comments > 0 && <li>{stats.comments === 1 ? t("1 Kommentar") : t("{n} Kommentare", { n: stats.comments })}</li>}
                {stats.variations > 0 && <li>{stats.variations === 1 ? t("1 Variante") : t("{n} Varianten", { n: stats.variations })}</li>}
                {stats.drawings > 0 && <li>{stats.drawings === 1 ? t("1 Pfeil-Markierung") : t("{n} Pfeil-Markierungen", { n: stats.drawings })}</li>}
                {stats.clocks && <li>{t("mit Uhrzeiten")}</li>}
              </ul>
              {game.error && <p class="studio-warn small">{t("Ab „{error}“ ging es nicht weiter: die Züge davor sind übernommen.", { error: game.error })}</p>}
            </div>

            <div class="studio-form pgn-options">
              <Section id="pgn-look" defaultOpen title={t("Format und Look")} summary={`${FORMAT_LABEL[opts.format]()} · ${THEMES[opts.theme].label}`}>
                <Field label={t("Format")}>
                  <Seg value={opts.format} options={GAME_FORMATS.map((f) => [f, FORMAT_LABEL[f]()] as [GameFormat, string])} onChange={(format) => set({ format, view: format === "lesson" ? "2d" : opts.view })} />
                </Field>
                <Field label={t("Brett")}>
                  <Seg value={opts.view} options={VIEWS.filter((v) => v !== "reel").map((v) => [v, VIEW_LABEL[v]] as [BoardView, string])} onChange={(view) => set({ view })} />
                </Field>
                <Field label={t("Farben")}>
                  <div class="pgn-themes">
                    {GAME_THEMES.map((id) => (
                      <button key={id} class={opts.theme === id ? "on" : ""} onClick={() => set({ theme: id })} title={THEMES[id].label}>
                        <span style={{ background: `linear-gradient(135deg, ${THEMES[id].light} 50%, ${THEMES[id].dark} 50%)` }} />
                        {THEMES[id].label}
                      </button>
                    ))}
                  </div>
                </Field>
                <Field label={t("Brett von")}>
                  <Seg value={opts.perspective} options={[["white", t("Weiß")], ["black", t("Schwarz")]]} onChange={(perspective) => set({ perspective })} />
                </Field>
                <Toggle label={t("Namensschilder am Brett (Titel, Name, Elo)")} checked={opts.nameplates} onChange={(nameplates) => set({ nameplates })} />
                {stats.clocks && <Toggle label={t("Bedenkzeit auf den Schildern")} checked={opts.clocks} onChange={(clocks) => set({ clocks })} />}
                <Toggle label={t("Titelkarte mit Spielern, Turnier und Jahr")} checked={opts.intro} onChange={(intro) => set({ intro })} />
                <Toggle label={t("Ergebnis am Ende")} checked={opts.result} onChange={(result) => set({ result })} />
                {opts.format === "lesson" && <Toggle label={t("Kapitel nach Partiephase (Eröffnung, Mittelspiel, Endspiel)")} checked={opts.chapters} onChange={(chapters) => set({ chapters })} />}
              </Section>

              <Section id="pgn-range" title={t("Ausschnitt und Tempo")} summary={t("Zug {a} bis {b} · {s} s pro Zug", { a: opts.from, b: opts.to || last, s: String(opts.hold).replace(".", dec()) })}>
                <div class="pgn-range">
                  <Field label={t("Ab Zug")}>
                    <input type="number" min={1} max={last} value={opts.from} onInput={(e) => set({ from: Math.max(1, Math.min(last, Number(e.currentTarget.value) || 1)) })} />
                  </Field>
                  <Field label={t("Bis Zug")}>
                    <input type="number" min={opts.from} max={last} value={opts.to || last} onInput={(e) => {
                      const v = Number(e.currentTarget.value) || last;
                      set({ to: v >= last ? 0 : Math.max(opts.from, v) });
                    }} />
                  </Field>
                </div>
                {opts.from > 1 && <Toggle label={t("Züge davor schnell vom Start an zeigen")} checked={opts.runUp} onChange={(runUp) => set({ runUp })} />}
                <Slider label={t("Zeit pro Zug")} value={opts.hold} min={0.8} max={10} step={0.1} unit=" s" onChange={(hold) => set({ hold })} />
                <Slider label={t("Extra für kommentierte Züge")} value={opts.commentExtra} min={0} max={8} step={0.5} unit=" s" onChange={(commentExtra) => set({ commentExtra })} />
                <Slider label={t("Bekannte Eröffnung zügig bis Zug")} value={opts.quickUntil} min={0} max={20} step={1} unit="" onChange={(quickUntil) => set({ quickUntil })} />
                <p class="studio-hint">{t("Die genaue Länge jedes Zuges legst du später im Tab Partie fest, am bequemsten mit dem Sprecher-Modus: Du sprichst und tippst bei jedem Zug weiter.")}</p>
              </Section>

              <Section id="pgn-notes" title={t("Kommentare, Varianten, Symbole")} summary={`${COMMENT_LABEL[opts.comments]()} · ${VARIATION_LABEL[opts.variations]()}`}>
                <Field label={t("Kommentare aus der PGN")} hint={t("Als Sprechtext stehen sie im Teleprompter, nicht im Bild.")}>
                  <Seg value={opts.comments} options={(["speech", "subtitle", "both", "off"] as CommentUse[]).map((c) => [c, COMMENT_LABEL[c]()] as [CommentUse, string])} onChange={(comments) => set({ comments })} />
                </Field>
                <Field label={t("Varianten")} hint={t("Werden gespielt und danach zurückgenommen, dann geht die Partie weiter.")}>
                  <Seg value={opts.variations} options={(["off", "main", "all"] as VariationUse[]).map((c) => [c, VARIATION_LABEL[c]()] as [VariationUse, string])} onChange={(variations) => set({ variations })} />
                </Field>
                {opts.variations !== "off" && <Slider label={t("Längste Variante (Halbzüge)")} value={opts.variationPlies} min={1} max={20} step={1} unit="" onChange={(variationPlies) => set({ variationPlies })} />}
                <Toggle label={t("Symbole als Bewertungs-Abzeichen (!!, !, ?, ??)")} checked={opts.badges} onChange={(badges) => set({ badges })} />
                <Toggle label={t("Pfeile und Felder aus der PGN ([%cal], [%csl])")} checked={opts.drawings} onChange={(drawings) => set({ drawings })} />
                <Toggle label={t("Leise Zuggeräusche")} checked={opts.sounds} onChange={(sounds) => set({ sounds })} />
              </Section>
            </div>
          </>
        )}

        <div class="studio-modal-actions pgn-actions">
          <button class="btn primary" disabled={!built} onClick={() => built && onCreate(built)}>
            {t("Video erstellen")}
          </button>
          <button class="btn ghost" onClick={onClose}>
            {t("Abbrechen")}
          </button>
          {built && <span class="muted small pgn-len">{t("{n} Szenen · etwa {time}", { n: built.scenes.length, time: fmt(total) })}</span>}
        </div>
      </div>
    </div>
  );
}
