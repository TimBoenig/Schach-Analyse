// Spielen > Echtes Brett: connect an electronic board (Bluetooth or USB), then
// play the computer on it or play a friend with clock, evaluation bar and move
// ratings. Without a board the two-player game runs on this screen.
import { useEffect, useState } from "preact/hooks";

import {
  brightness,
  connectEboard,
  disconnectEboard,
  eboardSupport,
  resumeEboard,
  retryEboard,
  setBrightness,
  testLights,
  turnBoard,
  type LinkKind,
} from "../../../app/eboard";
import { placementFen } from "../../../domain/eboard/chesslink";
import type { BoardHint } from "../../../domain/eboard/support";
import { t } from "../../../i18n";
import { Toggle } from "../../AnalysisSettingsCard";
import { Board } from "../../Board";
import { IconChevron } from "../../icons";
import { Foot } from "../../kit";
import { PageHeader } from "../../Layout";
import { navigate } from "../../router";
import { TIME_CONTROLS } from "../timeControls";
import { clearDuel, DuelScreen, readDuel, type DuelConfig } from "./DuelScreen";
import { loadFun, saveFun, type FunPrefs } from "./extras";
import { useEboard } from "./useBoardSync";

const SETUP_KEY = "schach.eboard.setup";

const HINTS: Record<BoardHint, () => string> = {
  ios: () =>
    t("Safari auf iPhone und iPad lässt Webseiten nicht an Bluetooth oder USB. Öffne EndGameKing im Browser „Bluefy“ (App Store), dann geht das Brett per Bluetooth. Ohne Brett kannst du unten trotzdem zu zweit spielen."),
  brave: () => t("Brave hat Bluetooth für Webseiten ausgeschaltet. Gib brave://flags/#brave-web-bluetooth-api in die Adresszeile ein, stell es auf „Enabled“ und starte Brave neu. Oder nimm Chrome oder Edge."),
  linux: () => t("Chrome auf Linux braucht für Bluetooth einen Schalter: chrome://flags/#enable-experimental-web-platform-features auf „Enabled“, dann neu starten. Per USB-Kabel geht es sofort."),
  "firefox-old": () => t("Firefox verbindet Bretter erst ab Version 151, und nur per USB-Kabel. Aktualisiere Firefox oder nimm Chrome oder Edge, dort geht auch Bluetooth."),
  "firefox-usb": () => t("Firefox verbindet Bretter nur per USB-Kabel. Für Bluetooth nimm Chrome oder Edge."),
  "android-other": () => t("Dieser Browser auf Android kann keine Bretter verbinden. Nimm Chrome, Edge oder Samsung Internet."),
  none: () => t("Dieser Browser kann keine Bretter verbinden. Nimm Chrome oder Edge (Bluetooth und USB) oder Firefox ab Version 151 (USB). Ohne Brett kannst du unten trotzdem zu zweit spielen."),
};

const ERRORS: Record<string, () => string> = {
  lost: () => t("Die Verbindung ist abgebrochen. Ist das Brett an und der Schalter auf Bluetooth oder USB?"),
  "bt-off": () => t("Bluetooth ist an diesem Gerät aus. Schalte es ein und versuche es noch mal."),
  range: () => t("Das Brett antwortet nicht. Ist es an, in der Nähe und nicht gerade mit einer anderen App verbunden?"),
  busy: () => t("Der USB-Anschluss ist belegt. Schließe andere Programme oder Tabs, die das Brett nutzen, und versuche es noch mal."),
  blocked: () => t("Der Browser erlaubt den Zugriff hier nicht. Prüfe die Website-Berechtigungen für Bluetooth und USB."),
  timeout: () => t("Das Brett hat zu lange nicht geantwortet. Schalte es kurz aus und wieder an und versuche es noch mal."),
};

interface DuelSetup {
  white: string;
  black: string;
  tcWhite: string;
  /** "same" = like White. */
  tcBlack: string;
}

function loadSetup(): DuelSetup {
  const fallback: DuelSetup = { white: "", black: "", tcWhite: "10+0", tcBlack: "same" };
  try {
    return { ...fallback, ...(JSON.parse(localStorage.getItem(SETUP_KEY) ?? "null") as Partial<DuelSetup> | null) };
  } catch {
    return fallback;
  }
}

function ConnectCard() {
  const eb = useEboard();
  const support = eboardSupport();
  const [lastKind, setLastKind] = useState<LinkKind>(support.ble ? "ble" : "usb");
  const [light, setLight] = useState(brightness);
  const connect = (kind: LinkKind, all = false) => {
    setLastKind(kind);
    void connectEboard(kind, all);
  };
  const on = eb.status === "on";

  return (
    <div class="card eb-connect">
      <div class="eb-connect-head">
        <span class={`eb-dot ${eb.status}`} aria-hidden="true" />
        <div>
          <h3>
            {on
              ? t("Verbunden mit {name}", { name: eb.name })
              : eb.status === "connecting"
                ? t("Verbinde …")
                : eb.status === "lost"
                  ? t("Verbindung verloren, ich versuche es erneut …")
                  : t("Kein Brett verbunden")}
          </h3>
          <span class="muted small">
            {on
              ? [eb.kind === "ble" ? t("Bluetooth") : t("USB-Kabel"), eb.version ? t("Firmware {v}", { v: eb.version }) : null].filter(Boolean).join(" · ")
              : t("Millennium Supreme T2, eONE, Exclusive und andere ChessLink-Bretter")}
          </span>
        </div>
      </div>

      {!on && eb.status !== "connecting" && (
        <>
          <div class="eb-connect-buttons">
            {support.ble && (
              <button class="btn primary" onClick={() => connect("ble")}>
                {t("Per Bluetooth verbinden")}
              </button>
            )}
            {support.usb && (
              <button class={`btn${support.ble ? "" : " primary"}`} onClick={() => connect("usb")}>
                {t("Per USB-Kabel verbinden")}
              </button>
            )}
          </div>
          {(support.ble || support.usb) && (
            <button class="btn small ghost eb-all" onClick={() => connect(lastKind, true)}>
              {t("Brett taucht nicht auf? Alle Geräte zeigen")}
            </button>
          )}
          {support.hint && <p class="small eb-nosupport">{HINTS[support.hint]()}</p>}
          {eb.error && (
            <p class="small eb-error">
              {ERRORS[eb.error]?.() ?? t("Verbinden hat nicht geklappt: {e}", { e: eb.error })}
              {eb.error === "lost" && (
                <>
                  {" "}
                  <button class="btn small ghost" onClick={retryEboard}>
                    {t("Erneut verbinden")}
                  </button>
                </>
              )}
            </p>
          )}
        </>
      )}

      {on && (
        <div class="eb-live">
          <div class="eb-preview" aria-label={t("Was das Brett gerade sieht")}>
            {eb.real ? <Board fen={placementFen(eb.real)} /> : <p class="muted small">{t("Warte auf das Brett …")}</p>}
          </div>
          <div class="eb-live-side">
            <p class="small">
              {eb.oriented ? t("Richtung erkannt. Weiß steht unten in der Vorschau, wenn Weiß bei dir unten steht.") : t("Stell einmal die Grundstellung auf, dann erkenne ich, wie herum das Brett liegt.")}
            </p>
            <label class="eb-slider">
              <span class="pl-label">{t("Helligkeit der Lichter")}</span>
              <input
                type="range"
                min={0}
                max={15}
                value={light}
                onInput={(e) => setLight(Number(e.currentTarget.value))}
                onChange={(e) => setBrightness(Number(e.currentTarget.value))}
              />
            </label>
            <div class="eb-connect-buttons">
              <button class="btn small" onClick={testLights}>
                {t("Lichter testen")}
              </button>
              <button class="btn small" onClick={turnBoard} title={t("Falls die Vorschau verkehrt herum ist")}>
                {t("Brett drehen")}
              </button>
              <button class="btn small ghost" onClick={() => void disconnectEboard()}>
                {t("Trennen")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function TimeChips({ label, value, onChange, same }: { label: string; value: string; onChange: (v: string) => void; same?: boolean }) {
  const options = [...(same ? [{ key: "same", label: t("Gleich") }] : []), { key: "none", label: t("Ohne Uhr") }, ...TIME_CONTROLS.map((c) => ({ key: c.key, label: c.key }))];
  return (
    <div class="pl-field">
      <span class="pl-label">{label}</span>
      <div class="pl-times" role="group" aria-label={label}>
        {options.map((o) => (
          <button key={o.key} class={value === o.key ? "on" : ""} aria-pressed={value === o.key} onClick={() => onChange(o.key)}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function Seg<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { key: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div class="pl-field">
      <span class="pl-label">{label}</span>
      <div class="pl-seg" role="group" aria-label={label}>
        {options.map((o) => (
          <button key={o.key} class={value === o.key ? "on" : ""} aria-pressed={value === o.key} onClick={() => onChange(o.key)}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function ExtrasCard({ prefs, onChange }: { prefs: FunPrefs; onChange: (p: FunPrefs) => void }) {
  const set = (patch: Partial<FunPrefs>) => onChange({ ...prefs, ...patch });
  return (
    <details class="card eb-extras">
      <summary>
        <h3>{t("Extras")}</h3>
        <IconChevron />
      </summary>
      <p class="muted small">{t("Gelten für beide Modi. Gegen den Computer nur mit verbundenem Brett.")}</p>
      <Seg
        label={t("Zugbewertung")}
        value={prefs.ratings}
        options={[
          { key: "off", label: t("Aus") },
          { key: "big", label: t("Große Momente") },
          { key: "all", label: t("Jeder Zug") },
        ]}
        onChange={(ratings) => set({ ratings })}
      />
      <Seg
        label={t("Hilfe beim Anheben")}
        value={prefs.assist}
        options={[
          { key: "off", label: t("Aus") },
          { key: "3", label: t("3 pro Spieler") },
          { key: "all", label: t("Immer") },
        ]}
        onChange={(assist) => set({ assist })}
      />
      <Seg
        label={t("Reaktionszeit des Bretts")}
        value={prefs.reaction}
        options={[
          { key: "fast", label: t("Schnell") },
          { key: "normal", label: t("Zuverlässig") },
          { key: "safe", label: t("Sehr sicher") },
        ]}
        onChange={(reaction) => set({ reaction })}
      />
      <p class="muted small">{t("Ein Zug zählt erst, wenn das Brett so lange ruhig steht. Langsamer verhindert, dass eine über ein Feld gehaltene oder darüber geschobene Figur als Zug gilt. Stellst du eine Figur zurück, wird der Zug zurückgenommen.")}</p>
      <Toggle checked={prefs.focus} onChange={(focus) => set({ focus })} title={t("Brett-Modus")}>
        {t("Das Handy zeigt kein Brett, nur große Uhr, Bewertung und den letzten Zug. Der Bildschirm bleibt an, solange das Brett verbunden ist.")}
      </Toggle>
      <Toggle checked={prefs.evalBar} onChange={(evalBar) => set({ evalBar })} title={t("Bewertungsleiste")}>
        {t("Wer steht besser, live neben dem Brett.")}
      </Toggle>
      <Toggle checked={prefs.bestMove} onChange={(bestMove) => set({ bestMove })} title={t("Besseren Zug zeigen")}>
        {t("Nach einem schwächeren Zug zeigt ein Pfeil, was besser war.")}
      </Toggle>
      <Toggle checked={prefs.threats} onChange={(threats) => set({ threats })} title={t("Drohungen zeigen")}>
        {t("Ein roter Pfeil warnt, wenn der Gegner etwas Starkes vorhat.")}
      </Toggle>
      <Toggle checked={prefs.points} onChange={(points) => set({ points })} title={t("Punkte-Duell")}>
        {t("Brillant +5, bester Zug +2, Patzer −4: Wer spielt besser, nicht nur wer gewinnt.")}
      </Toggle>
      <Toggle checked={prefs.lightShow} onChange={(lightShow) => set({ lightShow })} title={t("Lichtshow auf dem Brett")}>
        {t("Brillante Züge lassen eine Welle über das Brett laufen, Patzer flackern.")}
      </Toggle>
    </details>
  );
}

export function BoardPage() {
  const eb = useEboard();
  const [prefs, setPrefs] = useState(loadFun);
  const [setup, setSetup] = useState(loadSetup);
  const [duel, setDuel] = useState<(DuelConfig & { id: number }) | null>(null);
  const [saved, setSaved] = useState(readDuel);
  useEffect(() => void resumeEboard(), []);
  useEffect(() => window.scrollTo(0, 0), [duel?.id]);
  useEffect(() => {
    try {
      localStorage.setItem(SETUP_KEY, JSON.stringify(setup));
    } catch {
      // Not kept.
    }
  }, [setup]);
  const changePrefs = (p: FunPrefs) => {
    setPrefs(p);
    saveFun(p);
  };

  const white = setup.white.trim() || t("Weiß");
  const black = setup.black.trim() || t("Schwarz");
  const tcKey = (k: string) => (k === "none" ? null : k);
  const start = () => {
    clearDuel();
    setSaved(null);
    setDuel({ id: Date.now(), white, black, tcWhite: tcKey(setup.tcWhite), tcBlack: tcKey(setup.tcBlack === "same" ? setup.tcWhite : setup.tcBlack) });
  };
  // A rematch swaps colours: names and times change sides.
  const rematch = () => {
    clearDuel();
    setDuel((d) => d && { id: Date.now(), white: d.black, black: d.white, tcWhite: d.tcBlack, tcBlack: d.tcWhite });
  };

  if (duel) {
    return (
      <div class="pl-page">
        <PageHeader title={t("{white} gegen {black}", { white: duel.white, black: duel.black })} tabs={false} />
        <DuelScreen
          key={duel.id}
          config={duel}
          prefs={prefs}
          onExit={() => {
            setDuel(null);
            setSaved(readDuel());
          }}
          onRematch={rematch}
        />
      </div>
    );
  }

  return (
    <div class="pl-page eb-page">
      <PageHeader />
      <div class="eb-grid">
        <div class="eb-col">
          <ConnectCard />
          <div class="card eb-mode">
            <h3>{t("Gegen den Computer")}</h3>
            <p class="muted small">
              {eb.status === "on"
                ? t("Der Computerzug blinkt auf dem Brett: Figur vom blinkenden Feld nehmen und auf das andere stellen. Deinen Zug liest das Brett selbst.")
                : t("Verbinde zuerst ein Brett. Ohne Brett spielst du wie gewohnt am Bildschirm.")}
            </p>
            <button class={`btn${eb.status === "on" ? " primary" : ""}`} onClick={() => navigate({ view: "play" })}>
              {t("Gegner wählen")}
            </button>
          </div>
          <ExtrasCard prefs={prefs} onChange={changePrefs} />
        </div>

        <div class="eb-col">
          {saved && (
            <div class="card pl-resume">
              <div class="pl-resume-text">
                <strong>{t("{white} gegen {black} läuft noch", { white: saved.white, black: saved.black })}</strong>
                <span class="muted small">{t("{plies} Halbzüge gespielt. Du kannst genau dort weitermachen.", { plies: saved.ucis.length })}</span>
              </div>
              <button class="btn primary" onClick={() => setDuel({ id: Date.now(), white: saved.white, black: saved.black, tcWhite: saved.tcWhite, tcBlack: saved.tcBlack, resume: saved })}>
                {t("Weiterspielen")}
              </button>
              <button
                class="btn ghost"
                onClick={() => {
                  clearDuel();
                  setSaved(null);
                }}
              >
                {t("Verwerfen")}
              </button>
            </div>
          )}
          <div class="card eb-mode eb-duel-setup">
            <h3>{t("Zwei Spieler")}</h3>
            <div class="eb-names">
              <label class="pl-field">
                <span class="pl-label">{t("Weiß")}</span>
                <input maxLength={24} value={setup.white} placeholder={t("Name")} onInput={(e) => setSetup({ ...setup, white: e.currentTarget.value })} />
              </label>
              <label class="pl-field">
                <span class="pl-label">{t("Schwarz")}</span>
                <input maxLength={24} value={setup.black} placeholder={t("Name")} onInput={(e) => setSetup({ ...setup, black: e.currentTarget.value })} />
              </label>
            </div>
            <TimeChips label={t("Bedenkzeit Weiß")} value={setup.tcWhite} onChange={(tcWhite) => setSetup({ ...setup, tcWhite })} />
            <TimeChips label={t("Bedenkzeit Schwarz")} value={setup.tcBlack} same onChange={(tcBlack) => setSetup({ ...setup, tcBlack })} />
            <button class={`btn big pl-start${eb.status === "on" || !(eboardSupport().ble || eboardSupport().usb) ? " primary" : ""}`} onClick={start}>
              {eb.status === "on" ? t("Partie am Brett starten") : t("Partie am Bildschirm starten")}
            </button>
          </div>
          <Foot label={t("Welche Geräte gehen?")}>
            {t("Bluetooth: Chrome, Edge oder Opera auf Windows, Mac, Android und Chromebook, Samsung Internet auf Android.")}
            <br />
            {t("USB-Kabel: Chrome oder Edge am Computer, Firefox ab Version 151 am Computer, Chrome auf Android ab Version 148.")}
            <br />
            {t("iPhone und iPad: Safari kann es nicht. Im Browser „Bluefy“ geht Bluetooth, sonst spielt ihr ohne Brett am Bildschirm.")}
            <br />
            {t("Unterstützt wird das Protokoll der Millennium-Bretter (ChessLink). Das Brett muss auf Bluetooth oder USB gestellt sein und darf nicht gerade mit einer anderen App verbunden sein.")}
          </Foot>
        </div>
      </div>
    </div>
  );
}
