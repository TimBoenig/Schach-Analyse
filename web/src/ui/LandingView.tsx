// The front door: what new visitors see first (at "/" on a fresh device, and
// at /hello from social media). It shows the product before asking for
// anything: a showreel of puzzles and games that play themselves with the
// app's badges, the pattern many games reveal, a fair comparison, the sample
// report and the 3D king and cup. That it is completely free is said in the
// hero (with the start form and the list of what is free), in the table and in the price answer.
// Price, privacy and the person behind it are answered where a visitor looks
// for them; the founder only shows when someone opens that question.
import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";

import { BRAND, SUPPORT_EMAIL } from "../brand";
import { COACH_NAME, CoachAvatar } from "./Coach";
import { IconBolt, IconCheck, IconChevron } from "./icons";
import { MAKER, PRICE, QUOTES } from "./landing/content";
import { HeroStage } from "./landing/HeroStage";
import { CompareTable } from "./landing/CompareTable";
import { PatternLab } from "./landing/PatternLab";
import { Privacy } from "./landing/Privacy";
import { Specimen } from "./landing/Specimen";
import { Model3D } from "./Model3D";
import { LangToggle } from "./LangSwitch";
import { navigate } from "./router";
import { markSeen, openStage } from "./stage/store";
import { t } from "../i18n";
import { track } from "../app/siteStats";
import { PLUS_ENABLED } from "../app/plus";

/** Marks the front door as seen, so the next visit at "/" opens the app. */
function openApp(): void {
  markSeen("landing");
  navigate({ view: "home" });
}

/** Lucena's guided start, fullscreen: the same one a new device gets inside the app. */
function startAnalysis(): void {
  markSeen("landing");
  openStage({ kind: "onboarding" });
}

/**
 * Asks the one thing the analysis needs right where the visitor reads about
 * it, so the first click is already the start: site and name go into Lucena's
 * walk, which begins fetching games at once instead of asking again.
 */
function StartForm({ id }: { id: string }) {
  const [site, setSite] = useState<"chesscom" | "lichess">("chesscom");
  const [name, setName] = useState("");
  const submit = (e: Event) => {
    e.preventDefault();
    const who = name.trim();
    if (!who) return startAnalysis();
    markSeen("landing");
    openStage({ kind: "onboarding", prefill: { site, name: who } });
  };
  return (
    <form class="ld-start" onSubmit={submit}>
      <div class="ld-start-sites" role="group" aria-label={t("Wo spielst du?")}>
        {(["chesscom", "lichess"] as const).map((k) => (
          <button type="button" key={k} aria-pressed={site === k} onClick={() => setSite(k)}>
            {k === "chesscom" ? "chess.com" : "Lichess"}
          </button>
        ))}
      </div>
      <div class="ld-start-row">
        <input
          id={id}
          value={name}
          onInput={(e) => setName((e.target as HTMLInputElement).value)}
          placeholder={site === "chesscom" ? t("Dein Benutzername bei chess.com") : t("Dein Benutzername bei Lichess")}
          autocomplete="username"
          autocapitalize="off"
          spellcheck={false}
          enterkeyhint="go"
          aria-label={t("Benutzername")}
        />
        <button class="btn primary big" type="submit">
          <IconBolt />
          {t("Kostenlos analysieren")}
        </button>
      </div>
      <p class="ld-start-note">
        <IconCheck />
        <span>{t("Kostenlos, ohne Konto und ohne Passwort. Nur dein öffentlicher Benutzername.")}</span>
      </p>
      <button type="button" class="ld-start-other" onClick={startAnalysis}>
        {t("Ich spiele woanders oder habe meine Partien als Datei (PGN)")}
      </button>
    </form>
  );
}

function scrollTo(id: string): void {
  const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  document.getElementById(id)?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
}

const STEPS: { title: string; text: string }[] = [
  { title: t("Benutzernamen eingeben"), text: t("Dein Benutzername bei chess.com oder Lichess. Kein Passwort, keine Anmeldung.") },
  { title: t("Partien prüfen lassen"), text: t("{COACH_NAME}, dein Coach in der App, lädt deine Partien und prüft jeden Zug: erst schnell, dann gründlich.", { COACH_NAME }) },
  { title: t("Ersten Befund ansehen"), text: t("Nach wenigen Minuten siehst du deinen teuersten Fehler und welche Fehler du immer wieder machst.") },
  { title: t("Gezielt trainieren"), text: t("Stellungen, in denen du danebengegriffen hast, werden zu Übungen für ein paar Minuten am Tag.") },
];

// On phones this is a swipeable row under the top bar, so the page has a table of contents.
const NAV: [string, string][] = [
  ["so-gehts", t("So geht's")],
  ["vergleich", t("Vergleich")],
  ["profil", t("Beispielprofil")],
  ["datenschutz", t("Datenschutz")],
  ["fragen", t("Fragen")],
];

/** Phone only: a start button that stays reachable once the hero is out of view. */
function StickyCta() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const hero = document.querySelector(".ld-hero");
    const end = document.querySelector(".ld-final");
    if (!hero || !end || !("IntersectionObserver" in window)) return;
    let heroIn = true;
    let endIn = false;
    const update = () => setShow(!heroIn && !endIn);
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (e.target === hero) heroIn = e.isIntersecting;
        else endIn = e.isIntersecting;
      }
      update();
    });
    io.observe(hero);
    io.observe(end);
    return () => io.disconnect();
  }, []);
  return (
    <div class={`ld-sticky${show ? " show" : ""}`} aria-hidden={!show}>
      <button class="btn primary big" tabIndex={show ? 0 : -1} onClick={startAnalysis}>
        <IconBolt />
        {t("Kostenlos analysieren")}
      </button>
    </div>
  );
}

function Faq({ q, children, open = false }: { q: string; children: ComponentChildren; open?: boolean }) {
  return (
    <details class="ld-faq-item" open={open}>
      <summary>
        <span>{q}</span>
        <IconChevron />
      </summary>
      <div class="ld-faq-body">{children}</div>
    </details>
  );
}

export function LandingView() {
  useEffect(() => track("landing"), []);
  return (
    <div class="landing">
      <header class="ld-top">
        <a class="ld-brand" href="#/hello" aria-label={BRAND}>
          <img src={`${import.meta.env.BASE_URL}icons/logo.svg`} alt="" />
          <span>{BRAND}</span>
        </a>
        <nav class="ld-nav" aria-label={t("Abschnitte")}>
          {NAV.map(([id, label]) => (
            <button key={id} onClick={() => scrollTo(id)}>
              {label}
            </button>
          ))}
        </nav>
        <LangToggle class="ld-lang" />
        <button class="btn ghost ld-open ld-open-app" onClick={openApp}>
          {t("App öffnen")}
        </button>
        <button class="btn primary ld-open ld-open-start" onClick={startAnalysis}>
          {t("Kostenlos starten")}
        </button>
      </header>

      <section class="ld-hero">
        <div class="ld-hero-text">
          <p class="ld-pill">
            <IconCheck />
            {t("Komplett kostenlos")}
          </p>
          <h1>{t("Finde heraus, warum du Partien verlierst.")}</h1>
          <p class="ld-lead">
            {t("{BRAND} lädt deine Partien von chess.com oder Lichess, findet die Fehler, die du immer wieder machst, und macht daraus Übungen. Du trainierst mit Stellungen aus deinen eigenen Partien statt mit zufälligen Rätseln.", { BRAND })}
          </p>
          <StartForm id="ld-name-hero" />
          <ul class="ld-trust" aria-label={t("Komplett kostenlos")}>
            {[t("Kein Abo"), t("Keine Werbung"), t("Keine Kreditkarte"), t("Unbegrenzt viele Partien")].map((x) => (
              <li key={x}>
                <IconCheck />
                {x}
              </li>
            ))}
          </ul>
        </div>
        <HeroStage />
      </section>

      <section class="ld-steps" id="so-gehts" aria-labelledby="ld-steps-title">
        <h2 id="ld-steps-title">{t("In wenigen Minuten zum ersten Befund.")}</h2>
        <ol>
          {STEPS.map((s, i) => (
            <li key={s.title}>
              <span class="ld-step-no" aria-hidden="true">
                {i + 1}
              </span>
              <h3>{s.title}</h3>
              <p>{s.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section class="ld-why" id="muster" aria-labelledby="ld-why-title">
        <div class="ld-why-head">
          <h2 id="ld-why-title">{t("Eine Partie zeigt dir einen Fehler. Viele Partien zeigen dir dein Muster.")}</h2>
          <p class="ld-lead">{t("Die Analyse nach der Partie ist gut für den Moment. Woran du arbeiten solltest, sieht man erst über viele Partien: Jedes Kästchen ist eine Partie, und erst wenn genug zusammenkommen, nenne ich ein Muster.")}</p>
        </div>
        <div class="ld-why-grid">
          <PatternLab />
          <div class="ld-cmp-block" id="vergleich">
            <h3>{t("Im Vergleich zum Game Review auf Chess.com")}</h3>
            <CompareTable />
          </div>
        </div>
      </section>

      <section class="ld-get" id="profil" aria-labelledby="ld-get-title">
        <div class="ld-get-text">
          <h2 id="ld-get-title">{t("Dein Profil, berechnet aus deinen eigenen Partien.")}</h2>
          <p class="ld-lead">{t("Du siehst, in welcher Phase du Punkte verlierst, welche Eröffnungen dir liegen und welcher Zug dich am meisten gekostet hat. Bei jeder Aussage steht, auf wie vielen Partien sie beruht.")}</p>
          <div class="ld-get-king">
            <Model3D kind="king" size={150} label={t("Schachkönig in 3D, zum Drehen ziehen")} />
            <span>{t("Zieh am König, er dreht sich.")}</span>
          </div>
        </div>
        <Specimen />
      </section>

      <section class="ld-league" aria-labelledby="ld-league-title">
        <div class="ld-league-cup">
          <Model3D kind="trophy" size={220} label={t("Pokal in 3D, zum Drehen ziehen")} />
        </div>
        <div class="ld-league-text">
          <h2 id="ld-league-title">{t("Spiel um den Pokal, gegen deine Freunde.")}</h2>
          <p class="ld-lead">{t("Füge Freunde hinzu und ihr spielt eine eigene Wochenliga. Jeder Sieg bringt Punkte, gegen stärkere Gegner mehr, Niederlagen kosten nichts. Es zählen deine 10 besten Partien der Woche.")}</p>
          <ul class="ld-league-points">
            <li>{t("Wochentabelle mit Podium und Medaillen")}</li>
            <li>{t("Duell-Seite für jeden Freund: wer wo besser ist")}</li>
            <li>{t("Was dir für den nächsten Platz fehlt")}</li>
          </ul>
        </div>
      </section>

      <section class="ld-private" id="datenschutz" aria-labelledby="ld-private-title">
        <div class="ld-private-text">
          <h2 id="ld-private-title">{t("Deine Partien gehören dir.")}</h2>
          <p class="ld-lead">{t("Die Schach-Engine rechnet in deinem Browser. Ein Konto brauchst du nur, wenn du deine Analysen auf mehreren Geräten haben willst.")}</p>
          <a class="ld-link" href="#/rechtliches/datenschutz">
            {t("Datenschutzerklärung lesen")}
          </a>
        </div>
        <Privacy />
      </section>

      {QUOTES.length > 0 && (
        <section class="ld-quotes" aria-label={t("Was Spieler sagen")}>
          {QUOTES.map((q) => (
            <blockquote key={q.who}>
              <p>{q.text}</p>
              <cite>{q.who}</cite>
            </blockquote>
          ))}
        </section>
      )}

      <section class="ld-faq" id="fragen" aria-labelledby="ld-faq-title">
        <h2 id="ld-faq-title">{t("Fragen, bevor du loslegst")}</h2>
        <div class="ld-faq-list">
          <Faq q={t("Ist das wirklich kostenlos?")} open>
            <p>{PRICE.text}</p>
          </Faq>
          <Faq q={t("Brauche ich ein Konto?")}>
            <p>{t("Nein. Dein Benutzername bei chess.com oder Lichess reicht. Ein Konto ist freiwillig und nur dafür da, deine Analysen auf Handy und PC gleich zu haben.")}</p>
          </Faq>
          <Faq q={t("Wie lange dauert die erste Analyse?")}>
            <p>{t("Den ersten Überblick hast du nach wenigen Minuten. Danach prüft die Engine im Hintergrund gründlicher, während du dich schon umsiehst.")}</p>
          </Faq>
          <Faq q={t("Funktioniert das auf dem Handy?")}>
            <p>{t("Ja. {BRAND} läuft im Browser auf Handy, Tablet und PC und lässt sich wie eine App auf den Startbildschirm legen.", { BRAND })}</p>
          </Faq>
          <Faq q={t("Wer steckt dahinter?")}>
            <div class="ld-maker">
              <span class="ld-maker-mark" aria-hidden="true">
                {MAKER.initials}
              </span>
              <div>
                <b>{MAKER.name}</b>
                <span>{MAKER.place}</span>
              </div>
            </div>
            <p>{MAKER.text}</p>
            <a class="ld-link" href={`mailto:${SUPPORT_EMAIL}`}>
              {SUPPORT_EMAIL}
            </a>
          </Faq>
        </div>
      </section>

      <section class="ld-final">
        <CoachAvatar mood="happy" size={96} />
        <h2>{t("Finde heraus, was dich Punkte kostet.")}</h2>
        <p class="ld-lead">{t("Gib deinen Benutzernamen ein. {COACH_NAME} holt deine Partien und zeigt dir deinen ersten Befund.", { COACH_NAME })}</p>
        <StartForm id="ld-name-final" />
        <p class="ld-assure ld-assure-final">{t("Komplett kostenlos, ohne Anmeldung, in wenigen Minuten.")}</p>
      </section>

      <StickyCta />

      <footer class="ld-foot">
        <a href="#/rechtliches">{t("Impressum")}</a>
        <a href="#/rechtliches/datenschutz">{t("Datenschutz")}</a>
        {PLUS_ENABLED && <a href="#/rechtliches/kuendigen">{t("Verträge hier kündigen")}</a>}
        {PLUS_ENABLED && <a href="#/rechtliches/widerrufen">{t("Vertrag widerrufen")}</a>}
        <button onClick={openApp}>{t("{BRAND} öffnen", { BRAND })}</button>
      </footer>
    </div>
  );
}
