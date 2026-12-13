// The week's end: shown once on the first visit after Sunday with the podium,
// the user's place, the week duel and the goals met, and a picture to share.
import { useMemo, useState } from "preact/hooks";

import { type Account, pictureAccount } from "../../app/avatars";
import { BRAND, BRAND_DOMAIN, FILE_PREFIX } from "../../brand";
import { type LigaPlayer, type LigaRow, ligaTable, seasonOf, type TrackedPlayer, weekEndOf, weekGoals, weekNumber, weekRival, weekStartOf } from "../../domain/players";
import { locale, t } from "../../i18n";
import { IconShare } from "../icons";
import { fit, font, roundRect, shareCanvas, type ShareOutcome } from "../wrapped/shareCard";
import { Avatar, toneOf } from "./common";
import { pts } from "./Liga";

const SEEN_KEY = "schach.liga.wrap";

function readSeen(): number {
  try {
    return Number(localStorage.getItem(SEEN_KEY)) || 0;
  } catch {
    // Blocked storage: the wrap-up then shows on every visit until the next week.
    return 0;
  }
}

/** The table as a picture (1080 × 1350, fits a group chat), in the app's black and lime. */
function drawTable(title: string, rows: LigaRow[]): HTMLCanvasElement {
  const W = 1080;
  const H = 1350;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, W, H);
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#c6f24e";
  ctx.font = font(700, 40);
  ctx.fillText(`${BRAND} · ${t("Liga")}`, 80, 130);
  ctx.fillStyle = "#fff";
  fit(ctx, title, 760, 96, W - 160);
  ctx.fillText(title, 80, 250);
  rows.slice(0, 6).forEach((r, i) => {
    const y = 330 + i * 140;
    ctx.fillStyle = r.is_me ? "#c6f24e" : "#161616";
    roundRect(ctx, 80, y, W - 160, 116, 28);
    ctx.fill();
    ctx.fillStyle = r.is_me ? "#0b0d02" : "#fff";
    ctx.font = font(760, 52);
    ctx.fillText(String(r.rank), 120, y + 76);
    fit(ctx, r.name, 650, 52, W - 560);
    ctx.fillText(r.name, 210, y + 76);
    ctx.font = font(760, 52);
    ctx.textAlign = "right";
    ctx.fillText(pts(r.points), W - 120, y + 76);
    ctx.textAlign = "left";
  });
  ctx.fillStyle = "#8a8a8a";
  ctx.font = font(500, 36);
  ctx.textAlign = "center";
  ctx.fillText(BRAND_DOMAIN, W / 2, H - 70);
  return canvas;
}

export function WeekWrap({ league, players, now, mePic }: { league: LigaPlayer[]; players: TrackedPlayer[]; now: number; mePic: Account | null }) {
  const [seen, setSeen] = useState(readSeen);
  const [share, setShare] = useState<ShareOutcome | "busy" | null>(null);
  // The day before this week's Monday lies in the week that just ended.
  const from = weekStartOf(weekStartOf(now) - 86400);
  const wrap = useMemo(() => {
    const rows = ligaTable(league, from, weekEndOf(from));
    const season = seasonOf(from);
    return {
      rows,
      placed: rows.filter((r) => r.rank !== null),
      mine: rows.find((r) => r.is_me),
      rival: weekRival(league, from),
      goals: weekGoals(league, from),
      // The month ended with or right after that week: its champion is known.
      champion: season.to <= now ? (ligaTable(league, season.from, season.to).find((r) => r.rank === 1) ?? null) : null,
      month: new Date(season.from * 1000).toLocaleDateString(locale(), { month: "long" }),
    };
  }, [league, from, now]);
  const { placed, mine, rival, goals, champion } = wrap;
  // Shown once someone scored; a week the user sat out still tells who won it.
  if (seen === from || !mine || !placed.some((r) => r.points > 0)) return null;

  const week = weekNumber(from);
  const theirs = rival ? wrap.rows.find((r) => r.id === rival.id) : undefined;
  const lead = theirs ? mine.points - theirs.points : 0;
  const winners = placed.filter((r) => r.rank === 1);
  // The user's game of the week: the one that brought the most points.
  const best = league
    .find((p) => p.is_me)
    ?.games.filter((g) => g.at >= from && g.at < weekEndOf(from) && g.counts)
    .sort((a, b) => b.points - a.points)[0];
  const done = goals.filter((g) => g.done).length;
  const close = () => {
    try {
      localStorage.setItem(SEEN_KEY, String(from));
    } catch {
      // Private mode: nothing to remember.
    }
    setSeen(from);
  };
  // Friends read the picture: it names the user by their player name, not "Du".
  const myName = league.find((p) => p.is_me)?.usernames[0];
  const shown = placed.map((r) => (r.is_me && myName ? { ...r, name: myName } : r));
  const doShare = async () => {
    setShare("busy");
    try {
      await document.fonts?.ready;
    } catch {
      // Without the font API the system font draws the picture.
    }
    setShare(await shareCanvas(drawTable(t("Woche {n}", { n: week }), shown), `${FILE_PREFIX}-liga-${week}.png`, t("Unsere Liga, Woche {n}", { n: week }), t("Unsere Liga auf {site}", { site: BRAND_DOMAIN })));
  };

  return (
    <section class="card tile span-12 liga-wrap">
      <span class="lg-kicker">{t("Woche {n} ist vorbei", { n: week })}</span>
      <h2 class="lg-hero-title">
        {mine.rank === 1
          ? winners.length > 1
            ? t("Geteilter Wochensieg!")
            : t("Du hast die Woche gewonnen!")
          : mine.rank !== null
            ? t("Du bist Platz {rank} von {n} geworden", { rank: mine.rank, n: placed.length })
            : t("{name} gewinnt die Woche", { name: winners[0]?.name ?? "" })}
      </h2>
      <ol class="liga-podium">
        {placed.slice(0, 3).map((r) => (
          <li key={r.id} class={r.is_me ? "me" : ""}>
            <span class="liga-rank tnum">{r.rank}</span>
            <Avatar name={r.name} tone={toneOf(players, r.id)} size="md" pic={r.is_me ? mePic : pictureAccount(players.find((p) => p.id === r.id)?.accounts ?? [])} />
            <strong>{r.name}</strong>
            <span class="tnum">{pts(r.points)}</span>
          </li>
        ))}
      </ol>
      <p class="liga-wrap-lines">
        {mine.rank === null && <span>{t("Du warst diesmal nicht dabei. Eine Partie reicht, und du bist im Rennen.")}</span>}
        {best && (
          <span>
            {t("Deine beste Partie: gegen {name}", { name: best.opponent })}
            <span class="faint tnum">{` +${pts(best.points)}`}</span>
          </span>
        )}
        {rival && theirs && mine.rank !== null && theirs.rank === null && <span>{t("{name} hat diese Woche nicht gespielt", { name: rival.name })}</span>}
        {rival && theirs && mine.rank !== null && theirs.rank !== null && (
          <span>
            {lead > 0 ? t("Wochenduell gegen {name} gewonnen", { name: rival.name }) : lead < 0 ? t("Wochenduell gegen {name} verloren", { name: rival.name }) : t("Wochenduell gegen {name} unentschieden", { name: rival.name })}
            <span class="faint tnum">{` ${pts(mine.points)} : ${pts(theirs.points)}`}</span>
          </span>
        )}
        {mine.rank !== null && <span>{done === goals.length ? t("Perfekte Woche: alle {n} Ziele erfüllt", { n: goals.length }) : t("{done} von {n} Zielen erfüllt", { done, n: goals.length })}</span>}
        {champion && <span>{t("Saison {month}: Meister {name}", { month: wrap.month, name: champion.name })}</span>}
      </p>
      <div class="row liga-wrap-actions">
        <button class="btn" onClick={() => void doShare()} disabled={share === "busy"}>
          <IconShare /> {share === "busy" ? t("Bild wird erstellt …") : t("Als Bild teilen")}
        </button>
        <button class="btn primary" onClick={close}>
          {t("Weiter zur neuen Woche")}
        </button>
        {share && share !== "busy" && share !== "cancelled" && (
          <span class="small muted" role="status">
            {share === "shared" ? t("Geteilt.") : share === "downloaded" ? t("Bild gespeichert.") : t("Das Bild konnte nicht erstellt werden.")}
          </span>
        )}
      </div>
    </section>
  );
}
