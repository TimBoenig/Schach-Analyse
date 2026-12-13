// Legal page (#/rechtliches): Impressum, privacy notice and licences. A site
// that is published in Germany needs the first two; the third carries the
// notices the bundled third-party parts require (MIT, BSD, CC BY-SA, OFL).
import type { JSX } from "preact";

import { BRAND, SUPPORT_EMAIL } from "../brand";
import { useState } from "preact/hooks";

import { countingOptedOut, setCountingOptOut } from "../app/siteStats";
import { PLUS_ENABLED, sendDeclaration, type DeclarationResult } from "../app/plus";
import { PageHeader } from "./Layout";
import { navigate, type LegalTab } from "./router";
import { ENGINE_NAME, ENGINE_VERSION } from "../engine/info";
import { commonsPage, LEGEND_PHOTOS } from "../domain/profile/legendPhotos";
import { LEGENDS } from "../domain/profile/lookalike";
import { licenseName } from "./wrapped/pictures";
import { changeLang, lang, t, tj } from "../i18n";

/**
 * Operator details for the Impressum (§ 5 DDG, § 18 MStV). The address must be
 * one where post and court documents reach the operator ("ladungsfähig").
 */
// i18n: name and address
export const OPERATOR = {
  name: "Tim Bönig",
  street: "Katzbachstraße 23",
  city: "22547 Hamburg",
  email: SUPPORT_EMAIL,
};

function Mail() {
  return <a href={`mailto:${OPERATOR.email}`}>{OPERATOR.email}</a>;
}

function Address() {
  return (
    <p>
      {OPERATOR.name}
      <br />
      {OPERATOR.street}
      <br />
      {OPERATOR.city}
      <br />
      
      {t("Deutschland")}
    </p>
  );
}

function Impressum() {
  return (
    <section class="card legal-text">
      <h2>{t("Impressum")}</h2>
      <p>{t("Angaben gemäß § 5 Digitale-Dienste-Gesetz (DDG)")}</p>
      <Address />
      <h3>{t("Kontakt")}</h3>
      <p>
        
        {t("E-Mail:")} <Mail />
      </p>
      <ContactForm />
      <h3>{t("Verantwortlich für den Inhalt nach § 18 Abs. 2 MStV")}</h3>
      <p>
        {t("{name}, Anschrift wie oben.", { name: OPERATOR.name })}
      </p>
      <h3>{t("Haftung für Inhalte")}</h3>
      <p>
        {t("{BRAND} ist ein privates, kostenloses Angebot ohne Werbung. Bewertungen, Einstufungen und Trainingsvorschläge entstehen automatisch durch eine Schach-Engine. Sie sind Hilfsmittel und ohne Gewähr für Richtigkeit und Vollständigkeit.", { BRAND })}
      </p>
      <h3>{t("Haftung für Links")}</h3>
      <p>
        
        {t("Für Inhalte verlinkter Seiten (zum Beispiel chess.com und Lichess) sind ausschließlich deren Betreiber verantwortlich. Zum Zeitpunkt der Verlinkung waren keine Rechtsverstöße erkennbar. Werden uns solche bekannt, entfernen wir den Link umgehend.")}
      </p>
      <h3>{t("Urheberrecht")}</h3>
      <p>
        
        {t("Programm und Gestaltung von {BRAND} sind urheberrechtlich geschützt. Enthaltene Fremdbestandteile und ihre Lizenzen stehen unter Lizenzen. Schachpartien und Ergebnisse stammen von den jeweiligen Spielern und Plattformen.", { BRAND })}
      </p>
    </section>
  );
}

type SendState = "idle" | "busy" | "sent" | "error" | "limit";

/** Second quick contact channel next to the e-mail address (§ 5 Abs. 1 Nr. 2 DDG, EuGH C-298/07). */
function ContactForm() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [website, setWebsite] = useState("");
  const [state, setState] = useState<SendState>("idle");
  if (state === "sent") return <p class="notice">{t("Danke, deine Nachricht ist angekommen. Die Antwort kommt an deine E-Mail-Adresse.")}</p>;
  const submit = async (e: Event) => {
    e.preventDefault();
    setState("busy");
    const r = await fetch("/api/contact", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, email, message, website }),
    }).catch(() => null);
    setState(r?.ok ? "sent" : r?.status === 429 ? "limit" : "error");
  };
  return (
    <form onSubmit={submit}>
      <p>{t("Oder schreib uns direkt hier:")}</p>
      <label class="field">
        <span>{t("Name (freiwillig)")}</span>
        <input type="text" autocomplete="name" maxLength={100} value={name} onInput={(e) => setName(e.currentTarget.value)} />
      </label>
      <label class="field">
        <span>{t("E-Mail für die Antwort")}</span>
        <input type="email" required autocomplete="email" inputMode="email" maxLength={254} value={email} onInput={(e) => setEmail(e.currentTarget.value)} />
      </label>
      <label class="field">
        <span>{t("Nachricht")}</span>
        <textarea required minLength={10} maxLength={5000} rows={5} value={message} onInput={(e) => setMessage(e.currentTarget.value)} />
      </label>
      {/* Trap for bots: hidden from people and screen readers, filled only by scripts. */}
      <input type="text" name="website" tabIndex={-1} autocomplete="off" aria-hidden="true" style={{ position: "absolute", left: "-9999px" }} value={website} onInput={(e) => setWebsite(e.currentTarget.value)} />
      <p class="small faint">{t("Deine Angaben gehen nur per E-Mail an uns und werden nicht auf der Website gespeichert. Mehr dazu im Datenschutz, Abschnitt 9.")}</p>
      {state === "error" && <p class="small error" role="alert">{t("Senden hat nicht geklappt. Bitte schreib uns direkt per E-Mail.")}</p>}
      {state === "limit" && <p class="small error" role="alert">{t("Zu viele Nachrichten in kurzer Zeit. Bitte versuch es später noch einmal.")}</p>}
      <button class="btn primary" type="submit" disabled={state === "busy"}>
        {state === "busy" ? t("Wird gesendet …") : t("Nachricht senden")}
      </button>
    </form>
  );
}

/** The visitor's own switch for the anonymous count (kept on this device only, at their request). */
function CountingSwitch() {
  const [off, setOff] = useState(countingOptedOut);
  return (
    <p class="row" style={{ gap: "10px", alignItems: "center", flexWrap: "wrap" }}>
      <button
        class="btn"
        onClick={() => {
          setCountingOptOut(!off);
          setOff(countingOptedOut());
        }}
      >
        {off ? t("Zählung wieder erlauben") : t("Auf diesem Gerät nicht mitzählen")}
      </button>
      <span class="small faint">{off ? t("Dieses Gerät wird nicht gezählt.") : t("Dieses Gerät wird anonym mitgezählt.")}</span>
    </p>
  );
}

function Datenschutz() {
  return (
    <section class="card legal-text">
      <h2>{t("Datenschutzerklärung")}</h2>
      <p>
        
        {t("Kurz gesagt: Die App läuft auf deinem Gerät. Ohne Konto verlässt nichts außer deinen Abrufen bei chess.com oder Lichess und einer anonymen Besuchszählung dein Gerät. Es gibt keine Werbung, keine Cookies, kein Tracking über Seiten oder Tage hinweg und keine fremden Analyse-Dienste.")}
      </p>

      <h3>{t("1. Verantwortlicher")}</h3>
      <Address />
      <p>
        
        {t("E-Mail:")} <Mail />
      </p>

      <h3>{t("2. Aufruf der Website (Hosting)")}</h3>
      <p>
        
        {t("Die Seite wird von Vercel Inc., 440 N Barranca Ave #4133, Covina, CA 91723, USA, ausgeliefert. Beim Aufruf verarbeitet Vercel technisch notwendige Daten: IP-Adresse, Zeitpunkt, aufgerufene Datei, Browser und Betriebssystem. Das ist nötig, um die Seite auszuliefern und vor Angriffen zu schützen (Art. 6 Abs. 1 lit. f DSGVO). Die Protokolle speichert Vercel nur für kurze Zeit. Vercel ist nach dem EU-US Data Privacy Framework zertifiziert; zusätzlich gilt ein Auftragsverarbeitungsvertrag mit EU-Standardvertragsklauseln. Die Namensauflösung der Domain (DNS) läuft über Cloudflare, Inc., USA, ebenfalls nach dem Data Privacy Framework zertifiziert.")}
      </p>

      <h3>{t("3. Daten auf deinem Gerät")}</h3>
      <p>
        
        {t("Partien, Analysen, Einstellungen und Trainingsfortschritt speichert die App im Speicher deines Browsers (IndexedDB, localStorage, Offline-Cache). Die Engine-Analyse läuft ebenfalls lokal. Diese Speicherung ist unbedingt nötig, damit die App tut, was du von ihr willst (§ 25 Abs. 2 Nr. 2 TDDDG). Darum gibt es kein Cookie-Banner. Du kannst alles unter Einstellungen → Daten & Export herunterladen oder löschen, oder die Website-Daten im Browser entfernen.")}
      </p>

      <h3>{t("4. Anonyme Besuchszählung")}</h3>
      <p>
        {t("Um zu sehen, wie viele Menschen die Seite besuchen und ob die Startseite verständlich ist, meldet die App unserem Server einige Schritte: Seite geöffnet, Startseite gesehen, welcher Bereich der App geöffnet wurde (etwa Spielen oder Training), Import gestartet, erste Analyse fertig, Konto angelegt. Dazu bildet der Server aus IP-Adresse und Browserkennung eine Prüfsumme, die er mit einem täglich neu erzeugten Zufallswert verschlüsselt und gekürzt speichert. IP-Adresse und Browserkennung selbst werden nicht gespeichert. Der Zufallswert wird um Mitternacht gelöscht, danach lässt sich kein Eintrag mehr einem Gerät zuordnen, auch nicht von uns. Gespeichert werden nur: Tag, Schritt, die gekürzte Prüfsumme, die grobe Herkunft (etwa „tiktok“, die Domain der verweisenden Seite oder ein utm_source-Wert) und die Geräteart (Handy, Tablet, PC). Auf deinem Gerät wird dafür keine Kennung gespeichert, es gibt keine Cookies und keine Wiedererkennung an späteren Tagen. Grundlage ist unser berechtigtes Interesse an einer datensparsamen Reichweitenmessung (Art. 6 Abs. 1 lit. f DSGVO). Die Einträge liegen bei Supabase in Frankfurt (siehe Abschnitt 7) und werden nach spätestens zwei Jahren gelöscht. Sendet dein Browser „Do Not Track“ oder „Global Privacy Control“, zählen wir dich nicht. Du kannst die Zählung hier auch selbst abschalten:")}
      </p>
      <CountingSwitch />

      <h3>{t("5. Import von chess.com und Lichess")}</h3>
      <p>
        
        {t("Wenn du Partien importierst oder Freunde hinzufügst, ruft dein Browser die öffentlichen Schnittstellen von chess.com (Chess.com, LLC, USA) bzw. Lichess (lichess.org, Frankreich) direkt auf. Dabei sehen diese Dienste deine IP-Adresse und den eingegebenen Benutzernamen; es gelten ihre Datenschutzbestimmungen. Die Abrufe startest du selbst (Art. 6 Abs. 1 lit. b DSGVO).")}{" "}
        {t("Für Freunde, die du hinzugefügt hast, wiederholt die App diesen Abruf von selbst, wenn du sie öffnest (höchstens alle drei Stunden pro Person).")}{" "}
        {t("Für die Profilbilder von chess.com-Konten (deins, die deiner Freunde und Gegner) fragt die App die öffentliche Profilschnittstelle von chess.com ab und lädt das Bild von deren Bildserver; die Bildadresse bleibt eine Woche auf deinem Gerät gespeichert.")}
      </p>

      <h3>{t("6. Daten anderer Spieler")}</h3>
      <p>
        
        {tj("Fügst du Freunde oder Gegner hinzu, lädt die App deren öffentlich einsehbare Partien und Benutzernamen und wertet sie für dich aus. Das geschieht auf deinem Gerät und, falls du ein Konto nutzt, in deiner Sicherung. Grundlage ist das berechtigte Interesse, öffentlich zugängliche Partien zu analysieren (Art. 6 Abs. 1 lit. f DSGVO). Wer nicht möchte, dass seine Partien hier ausgewertet werden, kann sich unter {mail} melden.", { mail: <Mail /> })}{" "}
        {t("Ein Einladungs-Link zur Liga enthält nur die Spielernamen deiner Liga bei Lichess und Chess.com. Du verschickst ihn selbst, über unsere Server läuft er nicht.")}
      </p>

      <h3>{t("7. Konto und Synchronisierung (freiwillig)")}</h3>
      <p>
        
        {t("Legst du ein Konto an, speichern wir deine E-Mail-Adresse, optional einen Anzeigenamen, ein gehashtes Passwort und eine kompakte Kopie deiner Partien, Analysen und Einstellungen. Zweck ist die Sicherung und der Abgleich zwischen deinen Geräten (Art. 6 Abs. 1 lit. b DSGVO). Anbieter ist Supabase Inc., USA, mit Servern in Frankfurt am Main (EU); es gilt ein Auftragsverarbeitungsvertrag mit EU-Standardvertragsklauseln. Außerdem merken wir uns, an welchen Tagen die App mit deinem Konto lief; das werten wir nur zusammengezählt aus, um zu sehen, wie regelmäßig die App genutzt wird (berechtigtes Interesse, Art. 6 Abs. 1 lit. f DSGVO). Diese Tage löschen wir nach 400 Tagen und mit dem Konto. Trittst du in der Arcade der Rangliste bei, sehen andere angemeldete Nutzer deinen Anzeigenamen (ohne ihn eine Kennung) und deine Bestwerte pro Minispiel; austreten löscht diese Einträge (Art. 6 Abs. 1 lit. a DSGVO). Die Daten bleiben gespeichert, bis du sie löschst. Unter Einstellungen → Konto kannst du die Online-Daten oder das ganze Konto jederzeit selbst sofort löschen.")}
      </p>

      <h3>{t("8. E-Mails")}</h3>
      <p>
        
        {t("Für Bestätigungs-, Anmelde- und Passwort-Links schicken wir dir E-Mails an die angegebene Adresse (Art. 6 Abs. 1 lit. b DSGVO). Der Versand läuft über Resend (Plus Five Five, Inc., USA) auf Grundlage eines Auftragsverarbeitungsvertrags mit EU-Standardvertragsklauseln. Newsletter oder Werbung verschicken wir nicht.")}
      </p>

      <h3>{t("9. Kontakt per E-Mail und Kontaktformular")}</h3>
      <p>
        
        {t("Schreibst du an")} <Mail />{t(", verarbeiten wir deine Adresse und Nachricht, um dir zu antworten (Art. 6 Abs. 1 lit. f DSGVO). Wir löschen sie, sobald die Anfrage erledigt ist und keine Aufbewahrungspflicht besteht.")}{" "}
        {t("Das Kontaktformular im Impressum schickt deine E-Mail-Adresse, deinen Namen (falls angegeben) und deine Nachricht über unseren Server als E-Mail an uns; der Versand läuft über Resend (siehe Abschnitt 8). Auf der Website oder in einer Datenbank speichern wir davon nichts. Deine IP-Adresse nutzt der Server nur kurz im Arbeitsspeicher, um massenhafte Nachrichten zu bremsen (höchstens 15 Minuten, Art. 6 Abs. 1 lit. f DSGVO). Für Antwort und Löschung gilt dasselbe wie bei E-Mails.")}
      </p>

      <h3>{t("10. Deine Rechte")}</h3>
      <p>
        
        {t("Du hast das Recht auf Auskunft (Art. 15 DSGVO), Berichtigung (Art. 16), Löschung (Art. 17), Einschränkung der Verarbeitung (Art. 18), Datenübertragbarkeit (Art. 20) und Widerspruch gegen Verarbeitungen auf Grundlage berechtigter Interessen (Art. 21). Eine kurze E-Mail an")} <Mail />  {t("genügt. Du kannst dich außerdem bei einer Datenschutz-Aufsichtsbehörde beschweren, zum Beispiel beim Hamburgischen Beauftragten für Datenschutz und Informationsfreiheit.")}
      </p>

      <h3>{t("11. Keine automatisierten Entscheidungen")}</h3>
      <p>
        
        {t("Die Engine-Bewertungen dienen nur deinem Training. Es gibt keine automatisierten Entscheidungen mit rechtlicher Wirkung und kein Profiling zu Werbezwecken.")}
      </p>
      <p class="faint small">{t("Stand: Dezember 2026")}</p>
    </section>
  );
}

function Lizenzen() {
  return (
    <section class="card legal-text">
      <h2>{t("Lizenzen")}</h2>
      <p>
        {t("{BRAND} enthält die folgenden Bestandteile anderer Urheber. Ihre Lizenzen erlauben die Nutzung in dieser App; die Hinweise unten erfüllen die geforderte Namensnennung.", { BRAND })}
      </p>
      <ul>
        <li>
          {tj("{ENGINE_NAME} {ENGINE_VERSION} (Schach-Engine) von Michał Witanowski – MIT-Lizenz, {x}, {x2}", { ENGINE_NAME: <strong>{ENGINE_NAME}</strong>, ENGINE_VERSION, x: <a href="https://github.com/Witek902/Caissa" target="_blank" rel="noopener">
            github.com/Witek902/Caissa
          </a>, x2: <a href={`${import.meta.env.BASE_URL}caissa/LICENSE.txt`} target="_blank" rel="noopener">
            
            {t("Lizenztext")}
          </a> })}
        </li>
        <li>
          {tj("{x} („Cburnett“) von Colin M. L. Burnett, über Wikimedia Commons – unverändert genutzt unter {x2}", { x: <strong>{t("Schachfiguren")}</strong>, x2: <a href="https://creativecommons.org/licenses/by-sa/3.0/deed.de" target="_blank" rel="noopener">
            CC BY-SA 3.0
          </a> })}
        </li>
        <li>
          {tj("{x} (Grundlage der Bewertungslogik) – MIT-Lizenz, © 2024–2026 imutkarsht und Mitwirkende", { x: <strong>Chess Analyzer Pro</strong> })}
        </li>
        <li>
          {tj("{x} – BSD-2-Clause; {x2}, {x3} und {x4} – MIT-Lizenz", { x: <strong>chess.js</strong>, x2: <strong>Preact</strong>, x3: <strong>supabase-js</strong>, x4: <strong>Workbox</strong> })}
        </li>
        <li>
          {tj("{x} und {x2} (Schriften) – SIL Open Font License 1.1", { x: <strong>Geist</strong>, x2: <strong>Instrument Serif</strong> })}
        </li>
        <li>
          {tj("{x} aus lichess-org/chess-openings – CC0 (gemeinfrei)", { x: <strong>{t("Eröffnungsnamen")}</strong> })}
        </li>
        <li>
          <strong>{t("Porträts im Spielerbericht")}</strong> {t("(Wikimedia Commons, quadratisch zugeschnitten und verkleinert):")}
          <ul class="legal-credits">
            {LEGENDS.filter((l) => LEGEND_PHOTOS[l.id]).map((l) => {
              const p = LEGEND_PHOTOS[l.id];
              return (
                <li key={l.id}>
                  {l.name} – {p.author ?? t("Urheber unbekannt")},{" "}
                  <a href={p.licenseUrl ?? commonsPage(p.file)} target="_blank" rel="noopener">
                    {licenseName(p.license)}
                  </a>
                  {" · "}
                  <a href={commonsPage(p.file)} target="_blank" rel="noopener">
                    {t("Original")}
                  </a>
                </li>
              );
            })}
          </ul>
        </li>
      </ul>
      <p class="faint small">
        
        {t("Die Texte der MIT-, BSD- und OFL-Lizenzen gewähren die Nutzung ohne Gewähr und verlangen, dass der Urheberhinweis erhalten bleibt. {BRAND} ist kein Angebot von chess.com oder Lichess und steht mit ihnen nicht in Verbindung.", { BRAND })}
      </p>
    </section>
  );
}

/**
 * Cancel button (§ 312k BGB, "Verträge hier kündigen" → "jetzt kündigen") and
 * withdraw button (§ 356a BGB, "Vertrag widerrufen" → "Widerruf bestätigen").
 * Both work without login; a withdrawal never asks for a reason.
 */
function Declaration({ kind }: { kind: "cancel" | "withdraw" }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [contract, setContract] = useState("");
  const [mode, setMode] = useState<"ordentlich" | "ausserordentlich">("ordentlich");
  const [reason, setReason] = useState("");
  const [step, setStep] = useState<"form" | "confirm" | "busy">("form");
  const [res, setRes] = useState<DeclarationResult | null>(null);
  const cancel = kind === "cancel";
  if (res?.ok)
    return (
      <section class="card">
        <h2>{cancel ? t("Kündigung eingegangen") : t("Widerruf eingegangen")}</h2>
        <p>{t("Eine Bestätigung ist an {email} unterwegs. Du kannst diese Seite auch speichern oder drucken.", { email })}</p>
        <pre class="legal-receipt" style={{ whiteSpace: "pre-wrap" }}>{res.receipt}</pre>
        <button class="btn" onClick={() => window.print()}>{t("Seite speichern oder drucken")}</button>
      </section>
    );
  const submit = async (e: Event) => {
    e.preventDefault();
    if (!cancel && step === "form") return setStep("confirm");
    setStep("busy");
    const r = await sendDeclaration({ action: kind, name, email, contract, mode, reason });
    setRes(r);
    setStep(cancel ? "form" : "confirm");
  };
  return (
    <section class="card">
      <h2>{cancel ? t("Verträge hier kündigen") : t("Vertrag widerrufen")}</h2>
      <p>
        {cancel
          ? t("Hier kündigst du dein EndGameKing-Plus-Abo. Ohne Angabe gilt die Kündigung zum nächstmöglichen Zeitpunkt, also zum Ende des laufenden Abrechnungszeitraums.")
          : t("Hier widerrufst du deinen Vertrag über EndGameKing Plus innerhalb von 14 Tagen nach Abschluss. Einen Grund musst du nicht angeben.")}
      </p>
      <form onSubmit={submit}>
        <label class="field">
          <span>{t("Dein Name")}</span>
          <input type="text" required autocomplete="name" maxLength={100} value={name} disabled={step !== "form"} onInput={(e) => setName(e.currentTarget.value)} />
        </label>
        <label class="field">
          <span>{t("E-Mail für die Bestätigung")}</span>
          <input type="email" required autocomplete="email" inputMode="email" maxLength={254} value={email} disabled={step !== "form"} onInput={(e) => setEmail(e.currentTarget.value)} />
        </label>
        <label class="field">
          <span>{t("E-Mail-Adresse deines Kontos, falls anders")}</span>
          <input type="email" maxLength={200} value={contract} disabled={step !== "form"} onInput={(e) => setContract(e.currentTarget.value)} />
        </label>
        {cancel && (
          <fieldset class="field" style={{ border: 0, padding: 0, margin: "0 0 12px" }}>
            <legend>{t("Art der Kündigung")}</legend>
            <label style={{ display: "block", padding: "6px 0" }}>
              <input type="radio" name="mode" checked={mode === "ordentlich"} onChange={() => setMode("ordentlich")} /> {t("Ordentlich, zum nächstmöglichen Zeitpunkt")}
            </label>
            <label style={{ display: "block", padding: "6px 0" }}>
              <input type="radio" name="mode" checked={mode === "ausserordentlich"} onChange={() => setMode("ausserordentlich")} /> {t("Außerordentlich, aus wichtigem Grund")}
            </label>
          </fieldset>
        )}
        {cancel && mode === "ausserordentlich" && (
          <label class="field">
            <span>{t("Grund der außerordentlichen Kündigung")}</span>
            <textarea required maxLength={2000} rows={3} value={reason} onInput={(e) => setReason(e.currentTarget.value)} />
          </label>
        )}
        {res?.error && (
          <p class="small error" role="alert">
            {res.error === "locked" ? t("Zu viele Anfragen in kurzer Zeit. Bitte versuch es später noch einmal.") : t("Das hat nicht geklappt. Bitte schreib uns per E-Mail an {SUPPORT_EMAIL}, das gilt genauso.", { SUPPORT_EMAIL })}
          </p>
        )}
        {!cancel && step !== "form" && <p>{t("Bitte prüfe deine Angaben und bestätige den Widerruf.")}</p>}
        <div class="row" style={{ gap: "8px", flexWrap: "wrap" }}>
          <button class="btn primary" type="submit" disabled={step === "busy"}>
            {cancel ? t("jetzt kündigen") : step === "form" ? t("Weiter") : t("Widerruf bestätigen")}
          </button>
          {!cancel && step === "confirm" && (
            <button class="btn ghost" type="button" onClick={() => setStep("form")}>
              {t("Angaben ändern")}
            </button>
          )}
        </div>
      </form>
    </section>
  );
}

const TABS: [LegalTab, string, () => JSX.Element][] = [
  ["impressum", t("Impressum"), Impressum],
  ["datenschutz", t("Datenschutz"), Datenschutz],
  ["lizenzen", t("Lizenzen"), Lizenzen],
  ...(PLUS_ENABLED
    ? ([
        ["kuendigen", t("Verträge hier kündigen"), () => <Declaration kind="cancel" />],
        ["widerrufen", t("Vertrag widerrufen"), () => <Declaration kind="withdraw" />],
      ] as [LegalTab, string, () => JSX.Element][])
    : []),
];

export function LegalView({ tab }: { tab: LegalTab }) {
  const Body = (TABS.find(([tk]) => tk === tab) ?? TABS[0])[2];
  return (
    <div>
      <PageHeader />
      <div class="segmented" role="tablist" style={{ marginBottom: "14px" }}>
        {TABS.map(([tk, label]) => (
          <button
            key={tk}
            role="tab"
            aria-selected={tk === tab}
            class={tk === tab ? "active" : ""}
            onClick={() => navigate({ view: "legal", tab: tk }, true)}
          >
            {label}
          </button>
        ))}
      </div>
      {lang() === "en" && tab !== "lizenzen" && (
        <p class="notice small legal-lang-note">
          {t("Übersetzung zur Information. Rechtlich maßgeblich ist die deutsche Fassung.")}{" "}
          <button class="link-btn" onClick={() => changeLang("de")} lang="de">
            Deutsche Fassung
          </button>
        </p>
      )}
      <Body />
    </div>
  );
}
