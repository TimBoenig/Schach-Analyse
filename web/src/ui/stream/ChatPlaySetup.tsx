// Setup card for "Chat vs Bot" on the stream page: room code, the board and input
// addresses, and the steps for the TikTok chat reader on the PC (stream-bridge/).
import { useEffect, useState } from "preact/hooks";

import { newRoom, relayAddress, validRoom } from "../../app/chatRelay";
import { t } from "../../i18n";

const KEY = "schach.chatplay.setup";

interface Setup {
  room: string;
  tiktok: string;
  secs: number;
}

function load(): Setup {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? "") as Setup;
    if (validRoom(s.room)) return { room: s.room, tiktok: s.tiktok ?? "", secs: s.secs || 30 };
  } catch {
    // first visit
  }
  return { room: newRoom(), tiktok: "", secs: 30 };
}

function Line({ label, text, open }: { label: string; text: string; open?: boolean }) {
  const [done, setDone] = useState(false);
  return (
    <div class="stream-url">
      <div>
        <b>{label}</b>
        <code>{text}</code>
      </div>
      <span>
        {open && (
          <a class="btn small" href={text} target="_blank" rel="noopener">
            {t("Öffnen")}
          </a>
        )}
        <button
          class="btn small"
          onClick={() =>
            void navigator.clipboard?.writeText(text).then(() => {
              setDone(true);
              window.setTimeout(() => setDone(false), 1500);
            })
          }
        >
          {done ? t("Kopiert") : t("Kopieren")}
        </button>
      </span>
    </div>
  );
}

export function ChatPlaySetup() {
  const [s, setS] = useState<Setup>(load);
  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(s));
    } catch {
      // storage blocked: settings last for this visit
    }
  }, [s]);
  const origin = location.origin;
  const q = `?room=${s.room}${s.secs !== 30 ? `&secs=${s.secs}` : ""}`;
  const board = `${origin}/#/stream/chatplay${q}`;
  const input = `${origin}/#/stream/chatplay-input?room=${s.room}`;
  const relay = relayAddress();
  const name = s.tiktok.replace(/^@/, "");
  const install = [`mkdir egk-bridge; cd egk-bridge`, `iwr ${origin}/stream-bridge/package.json -OutFile package.json`, `iwr ${origin}/stream-bridge/tiktok-bridge.mjs -OutFile tiktok-bridge.mjs`, `npm install`].join("\n");
  const start = relay && name ? `node tiktok-bridge.mjs ${name} ${s.room} ${relay.url} ${relay.key}` : "";

  return (
    <section class="card steps">
      <h3>{t("TikTok LIVE: Chat gegen Bot")}</h3>
      <p class="faint">
        {t("Ein Brett im Hochformat: Der Chat stimmt über den nächsten Zug ab, der Bot antwortet, und bei einem Sieg geht es eine Stufe höher (sieben Bots von Spark bis Leviathan). Die Partie und die Stufe bleiben gespeichert, auch wenn die Seite neu lädt. Strg+Umschalt+R auf dem Brett startet die Leiter von vorn.")}
      </p>
      {!relay && <p class="faint">{t("Hier fehlt die Verbindung zum Server; der Chat kommt nur auf der fertigen Seite an.")}</p>}
      <div class="stream-grid">
        <label class="field">
          <span>{t("Dein TikTok-Name")}</span>
          <input type="text" autocapitalize="off" autocorrect="off" maxLength={25} value={s.tiktok} placeholder="@endgameking" onInput={(e) => setS({ ...s, tiktok: e.currentTarget.value.replace(/[^\w.@]/g, "") })} />
        </label>
        <label class="field">
          <span>{t("Sekunden zum Abstimmen")}</span>
          <input type="number" min={8} max={90} value={s.secs} onInput={(e) => setS({ ...s, secs: Math.min(90, Math.max(8, Math.round(Number(e.currentTarget.value) || 30))) })} />
        </label>
        <label class="field">
          <span>{t("Raum-Code (verbindet Brett, Chat-Leser und Eingabe)")}</span>
          <span class="stream-color">
            <code>{s.room}</code>
            <button class="btn small" onClick={() => setS({ ...s, room: newRoom() })}>
              {t("Neuer Code")}
            </button>
          </span>
        </label>
      </div>
      <Line label={t("Brett (Browser-Quelle 1080 x 1920 oder im Handy öffnen)")} text={board} open />
      <Line label={t("Endszene zum Schluss (eigene Szene, gleicher Browser wie das Brett)")} text={`${origin}/#/stream/chatplay-end`} open />
      <Line label={t("Vorschau mit Test-Chat")} text={`${origin}/#/stream/chatplay?demo=1`} open />
      <Line label={t("Eingabe für dich oder einen Helfer (Züge von Hand)")} text={input} open />

      <h4>{t("So kommt das Brett zu TikTok")}</h4>
      <ol>
        <li>{t("Vom PC mit TikTok LIVE Studio oder OBS: Brett-Adresse als Browser-Quelle (Link-Quelle) mit 1080 x 1920 einfügen, Stream im Hochformat.")}</li>
        <li>{t("Vom Handy: Brett-Adresse im Handy-Browser öffnen, in der TikTok-App LIVE mit Bildschirm teilen starten und zum Browser wechseln. Der Chat-Leser läuft dabei trotzdem auf dem PC.")}</li>
      </ol>

      <h4>{t("Chat-Leser auf dem PC (Windows)")}</h4>
      <ol>
        <li>{t("Einmalig Node.js installieren (nodejs.org, Version 22 oder neuer).")}</li>
        <li>{t("Einmalig: PowerShell öffnen und diese Zeilen einfügen. Sie legen den Ordner egk-bridge an und laden den Chat-Leser herunter.")}</li>
      </ol>
      <Line label={t("Installieren")} text={install} />
      <ol start={3}>
        <li>{t("Vor jedem LIVE: in PowerShell im Ordner egk-bridge diese Zeile starten und das Fenster offen lassen. Er verbindet sich von selbst, sobald dein LIVE läuft. Was du in dieses Fenster tippst, zählt als deine Stimme.")}</li>
      </ol>
      {start ? <Line label={t("Starten")} text={start} /> : <p class="faint small">{t("Trag oben deinen TikTok-Namen ein, dann steht hier die Startzeile.")}</p>}
      <p class="faint small">
        {t("Wichtig: TikTok bietet keinen offiziellen Weg, den LIVE-Chat zu lesen. Der Chat-Leser nutzt das inoffizielle Paket tiktok-live-connector (AGPL-3.0, läuft nur bei dir, ist nicht Teil der Website). Das verstößt gegen TikToks Nutzungsbedingungen und kann im schlimmsten Fall dein Konto einschränken. Er liest nur und schreibt nie etwas in den Chat. Fällt er aus, tippst du die Züge über die Eingabe-Seite.")}
      </p>
    </section>
  );
}
