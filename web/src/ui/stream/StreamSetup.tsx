// Setup page for the stream overlays (#/stream): settings, live preview, the
// addresses to paste into Streamlabs / OBS, a scene collection file, and the
// steps. The overlays themselves are in StreamApp.tsx.
import { useEffect, useMemo, useState } from "preact/hooks";

import {
  COLLECTION_SCENES,
  DEFAULT_CONFIG,
  PROMO_KINDS,
  SOURCE_SIZE,
  obsSceneCollection,
  streamQuery,
  streamUrl,
  type CamSide,
  type PromoKind,
  type StreamConfig,
  type StreamScene,
  type StreamSource,
} from "../../domain/stream";
import { BRAND, FILE_PREFIX } from "../../brand";
import { t } from "../../i18n";
import { navigate } from "../router";
import { StreamApp, type PromoTest } from "./StreamApp";
import { ChatPlaySetup } from "./ChatPlaySetup";
import { sampleAlert } from "./chat";
import type { AlertKind, StreamAlert } from "../../domain/streamChat";
import "../styles.css";
import "./stream.css";

const KEY = "schach.stream.config";

function load(): StreamConfig {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? { ...DEFAULT_CONFIG, ...(JSON.parse(raw) as Partial<StreamConfig>) } : DEFAULT_CONFIG;
  } catch {
    return DEFAULT_CONFIG;
  }
}

const SCENE_LABEL = (): [StreamScene, string, string][] => [
  ["live", t("Live"), t("Brett, Webcam-Rahmen, Zugliste, Chat, Alerts, Ticker und die Einblendungen. Das ist die Hauptszene.")],
  ["start", t("Gleich geht's los"), t("Countdown, Demo-Partie und wechselnde Karten.")],
  ["brb", t("Pause"), t("Gleich zurück, mit Fun Facts und wechselnden Karten.")],
  ["end", t("Ende"), t("Danke, Adresse und deine Profile.")],
  ["board", t("Nur Brett"), t("Einzelne Ebene, falls du selbst anordnen willst.")],
  ["cam", t("Nur Webcam-Rahmen"), t("Einzelne Ebene mit dem animierten Rahmen.")],
  ["ticker", t("Nur Ticker"), t("Einzelne Ebene mit dem wechselnden Textband.")],
  ["promo", t("Nur Einblendungen"), t("Einzelne Ebene: regelmäßige EndGameKing-Einblendungen.")],
  ["chat", t("Nur Chat"), t("Einzelne Ebene mit dem Twitch-Chat im Seitenstil.")],
  ["alerts", t("Nur Alerts"), t("Einzelne Ebene mit Abo-, Raid- und Bits-Alerts.")],
  ["pc", t("Alles ohne Brett"), t("Hintergrund, Webcam-Rahmen, Chat, Alerts, Ticker und Einblendungen. Das Brett kommt aus einer Fensteraufnahme, zum Beispiel von chess.com.")],
];

function Copy({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      class="btn small"
      onClick={() => {
        void navigator.clipboard?.writeText(text).then(() => {
          setDone(true);
          window.setTimeout(() => setDone(false), 1500);
        });
      }}
    >
      {done ? t("Kopiert") : t("Kopieren")}
    </button>
  );
}

export function StreamSetup() {
  const [cfg, setCfg] = useState<StreamConfig>(load);
  const [scene, setScene] = useState<StreamScene>("live");
  const [test, setTest] = useState<PromoTest | undefined>();
  const [alertTest, setAlertTest] = useState<StreamAlert | undefined>();
  const origin = typeof location === "undefined" ? "" : location.origin;
  const set = <K extends keyof StreamConfig>(k: K, v: StreamConfig[K]) => setCfg((c) => ({ ...c, [k]: v }));
  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(cfg));
    } catch {
      // Storage blocked: the settings last for this visit only.
    }
  }, [cfg]);
  const query = useMemo(() => streamQuery(cfg), [cfg]);
  // The preview plays the Opera Game when no account is set, so it always shows something.
  const previewQuery = useMemo(() => streamQuery({ ...cfg, source: cfg.user ? cfg.source : "demo" }), [cfg]);

  const download = () => {
    const blob = new Blob([JSON.stringify(obsSceneCollection(origin, cfg), null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${FILE_PREFIX}-stream-scenes.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const play = (kind: PromoKind, style: "corner" | "takeover") => setTest({ id: Date.now(), kind, style });
  const sources: [StreamSource, string][] = [
    ["lichess", t("Lichess (live, Zug für Zug)")],
    ["chesscom", t("chess.com (letzte Partie als Wiederholung)")],
    ["demo", t("Demo-Partie")],
  ];
  const cams: [CamSide, string][] = [
    ["left", t("Webcam links")],
    ["right", t("Webcam rechts")],
    ["off", t("Ohne Webcam")],
  ];

  return (
    <div class="stream-setup">
      <header>
        <button class="btn small" onClick={() => navigate({ view: "home" })}>
          {t("Zurück")}
        </button>
        <h1>{t("Stream-Overlays")}</h1>
        <p class="faint">
          {t("Fertige Ebenen für Streamlabs und OBS: Live-Brett, Webcam-Rahmen, Szenen für Start, Pause und Ende und regelmäßige animierte Einblendungen für {brand}. Du fügst sie als Browser-Quelle ein.", { brand: BRAND })}
        </p>
      </header>

      <ChatPlaySetup />

      <section class="card">
        <h3>{t("1. Einstellungen")}</h3>
        <div class="segmented">
          {sources.map(([k, l]) => (
            <button key={k} class={cfg.source === k ? "active" : ""} onClick={() => set("source", k)}>
              {l}
            </button>
          ))}
        </div>
        <div class="stream-grid">
          <label class="field">
            <span>{cfg.source === "chesscom" ? t("Dein chess.com-Name") : t("Dein Lichess-Name")}</span>
            <input type="text" autocapitalize="off" autocorrect="off" value={cfg.user} onInput={(e) => set("user", e.currentTarget.value.replace(/[^\w-]/g, ""))} />
          </label>
          <label class="field">
            <span>{t("Dein Twitch-Kanal (für Chat und Alerts)")}</span>
            <input type="text" autocapitalize="off" autocorrect="off" maxLength={25} value={cfg.channel} onInput={(e) => set("channel", e.currentTarget.value.replace(/[^\w]/g, ""))} />
          </label>
          <label class="field">
            <span>{t("Name auf dem Webcam-Rahmen")}</span>
            <input type="text" maxLength={30} value={cfg.name} placeholder={BRAND} onInput={(e) => set("name", e.currentTarget.value)} />
          </label>
          <label class="field">
            <span>{t("Einblendung alle … Minuten (0 = nie)")}</span>
            <input type="number" min={0} max={60} value={cfg.every} onInput={(e) => set("every", Math.min(60, Math.max(0, Math.round(Number(e.currentTarget.value) || 0))))} />
          </label>
          <label class="field">
            <span>{t("Countdown in Minuten")}</span>
            <input type="number" min={0} max={120} value={cfg.minutes} onInput={(e) => set("minutes", Math.min(120, Math.max(0, Math.round(Number(e.currentTarget.value) || 0))))} />
          </label>
          <label class="field">
            <span>{t("Eigene Zeile im Ticker und auf dem Endbild")}</span>
            <input type="text" maxLength={90} value={cfg.msg} onInput={(e) => set("msg", e.currentTarget.value)} />
          </label>
          <label class="field">
            <span>{t("Text unter dem Countdown (z. B. Thema des Streams)")}</span>
            <input type="text" maxLength={60} value={cfg.next} onInput={(e) => set("next", e.currentTarget.value)} />
          </label>
          <label class="field">
            <span>{t("Akzentfarbe (leer = Standard)")}</span>
            <span class="stream-color">
              <input type="color" value={`#${cfg.accent || "8d9aff"}`} onInput={(e) => set("accent", e.currentTarget.value.replace("#", "").toLowerCase())} />
              {cfg.accent && (
                <button class="btn small" onClick={() => set("accent", "")}>
                  {t("Zurücksetzen")}
                </button>
              )}
            </span>
          </label>
        </div>
        <div class="segmented">
          {cams.map(([k, l]) => (
            <button key={k} class={cfg.cam === k ? "active" : ""} onClick={() => set("cam", k)}>
              {l}
            </button>
          ))}
        </div>
        <label class="check">
          <input type="checkbox" checked={cfg.bg} onChange={(e) => set("bg", e.currentTarget.checked)} />
          {t("Animierter Hintergrund (aus = durchsichtig, zum Drüberlegen)")}
        </label>
        <label class="check">
          <input type="checkbox" checked={cfg.flip} onChange={(e) => set("flip", e.currentTarget.checked)} />
          {t("Brett drehen (Schwarz unten)")}
        </label>
      </section>

      <section class="card">
        <h3>{t("2. Vorschau")}</h3>
        <div class="segmented wrap">
          {SCENE_LABEL().map(([k, l]) => (
            <button key={k} class={scene === k ? "active" : ""} onClick={() => setScene(k)}>
              {l}
            </button>
          ))}
        </div>
        <StreamApp key={`${scene}${previewQuery}`} scene={scene} query={previewQuery} embedded test={test} alertTest={alertTest} />
        <div class="stream-promos">
          <b>{t("Alert testen")}</b>
          {(["sub", "gift", "raid", "cheer"] as AlertKind[]).map((k) => (
            <button key={k} class="btn small" onClick={() => setAlertTest(sampleAlert(k))}>
              {k}
            </button>
          ))}
        </div>
        <div class="stream-promos">
          <b>{t("Einblendung testen")}</b>
          {PROMO_KINDS.map((k) => (
            <span key={k}>
              <button class="btn small" onClick={() => play(k, "corner")}>
                {k}
              </button>
              <button class="btn small" onClick={() => play(k, "takeover")}>
                {k} {t("(Vollbild)")}
              </button>
            </span>
          ))}
        </div>
      </section>

      <section class="card">
        <h3>{t("3. Adressen für die Browser-Quellen")}</h3>
        <p class="faint">{t("Jede Adresse ist eine Ebene mit {w} x {h} Pixeln. Die Einstellungen von oben stecken schon drin.", { w: SOURCE_SIZE.width, h: SOURCE_SIZE.height })}</p>
        {SCENE_LABEL().map(([k, l, d]) => {
          const url = streamUrl(origin, k, cfg);
          return (
            <div class="stream-url" key={k}>
              <div>
                <b>{l}</b>
                <span class="faint small"> {d}</span>
                <code>{url}</code>
              </div>
              <Copy text={url} />
            </div>
          );
        })}
        <p class="faint small">{query ? "" : t("Tipp: Trag oben deinen Namen ein, dann zeigt das Brett deine Partie.")}</p>
      </section>

      <section class="card">
        <h3>{t("4. Szenensammlung als Datei")}</h3>
        <p>
          {t("Die Datei enthält vier fertige Szenen ({scenes}), jede mit den richtigen Browser-Quellen und einem leeren Webcam-Platz. Sie ist für OBS Studio gedacht (Szenensammlung > Importieren). Streamlabs Desktop kann OBS-Sammlungen übernehmen, aber nur über seine OBS-Importfunktion; klappt das bei dir nicht, nimm den Weg unten mit den Adressen, der dauert zwei Minuten.", {
            scenes: COLLECTION_SCENES.map((s) => s.name.replace("EGK ", "")).join(", "),
          })}
        </p>
        <button class="btn primary" onClick={download}>
          {t("Szenensammlung herunterladen")}
        </button>
      </section>

      <section class="card steps">
        <h3>{t("5. Schritt für Schritt in Streamlabs")}</h3>
        <ol>
          <li>{t("Streamlabs Desktop öffnen und unten links bei Szenen auf das Plus klicken. Nenne die erste Szene \"Live\".")}</li>
          <li>{t("Bei Quellen auf das Plus klicken, \"Videoaufnahmegerät\" wählen und deine Webcam auswählen. Ziehe sie auf die Größe des Rahmens (900 x 506 Pixel, links oben bei 60 / 100).")}</li>
          <li>{t("Wieder Plus, dann \"Browser-Quelle\". Füge die Adresse der Szene \"Live\" aus Abschnitt 3 ein, setze Breite 1920 und Höhe 1080 und bestätige. Die Browser-Quelle muss in der Liste über der Webcam stehen, damit der Rahmen vorne liegt.")}</li>
          <li>{t("Lege auf dieselbe Art die Szenen \"Start\", \"Pause\" und \"Ende\" an, jeweils nur mit der passenden Browser-Quelle (ohne Webcam).")}</li>
          <li>{t("Spielst du auf Lichess, zeigt das Brett deine Partie von selbst. Für chess.com wiederholt das Brett deine letzte beendete Partie, denn chess.com bietet keinen öffentlichen Live-Zugriff. Wer live von chess.com streamt, nimmt zusätzlich das Browserfenster auf und lässt unser Brett weg (Szene \"Nur Webcam-Rahmen\" plus Ticker und Einblendungen).")}</li>
          <li>{t("Chat und Alerts: Trag oben deinen Twitch-Kanal ein, dann zeigt die Live-Szene den Chat und Alerts für Abos, Geschenk-Abos, Raids und Bits im Stil der Seite, ohne Anmeldung. Follows meldet Twitch nur mit Anmeldung; dafür kannst du zusätzlich die Alert-Box von Streamlabs nutzen. YouTube-Chat ist hier nicht dabei, nimm dafür die Chatbox von Streamlabs.")}</li>
          <li>{t("Unter Einstellungen > Stream verbindest du Twitch und YouTube. Mehrere Ziele gleichzeitig (Multistream) gibt es in Streamlabs je nach Tarif; sonst hilft ein Dienst wie Restream.")}</li>
          <li>{t("Vor dem Start: Szenen durchschalten, Ton prüfen, kurz den Test-Stream oder eine Aufnahme laufen lassen.")}</li>
        </ol>
        <p class="faint small">{t("Die Overlays laden sich nicht selbst neu und fragen nie etwas. Die Browser-Quellen brauchen Internet nur für die Lichess-Partie.")}</p>
      </section>
    </div>
  );
}
