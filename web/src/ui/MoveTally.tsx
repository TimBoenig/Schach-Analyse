// Building blocks for the move tally ("Zugbilanz"): one tile per kind of move,
// a side-by-side comparison per 100 moves and month names. Used on the
// "Züge & Fehler" page and on a friend's page.

import { type TallyClass } from "../domain/profile";
import { Legend, type Segment } from "./charts";
import { badgeFor, detailSegments } from "./labels";
import { t, dec } from "../i18n";

const de = (v: number, digits = 1) => v.toFixed(digits).replace(".", dec());

/** "0,4" per game, but "1 von 9 Partien" when the kind is rare. */
export function perGameText(count: number, games: number, gamesWith: number): string {
  if (!count) return t("noch keiner");
  const pg = count / games;
  return pg >= 0.95 ? t("Ø {de} pro Partie", { de: de(pg) }) : t("in {gamesWith} von {games} Partien", { gamesWith, games });
}

export function ClassBadge({ c, size = 22 }: { c: TallyClass; size?: number }) {
  const src = badgeFor(c);
  return src ? <img class="cls-badge" src={src} alt="" width={size} height={size} /> : null;
}

const MONTHS_SHORT = [t("Jan"), t("Feb"), t("Mär"), t("Apr"), t("Mai"), t("Jun"), t("Jul"), t("Aug"), t("Sep"), t("Okt"), t("Nov"), t("Dez")];

/** "2026-03" -> "Mär 26", or "Mär 2026" with `long`. */
export function monthName(key: string, long = false): string {
  const [y, m] = key.split("-").map(Number);
  return long ? `${MONTHS_SHORT[m - 1]} ${y}` : `${MONTHS_SHORT[m - 1]} ${String(y).slice(2)}`;
}

/** Legend for the eight tally colour groups. */
export function TallyLegend() {
  const segs: Segment[] = detailSegments({});
  return <Legend items={segs.map((s) => ({ label: s.label, color: s.color }))} />;
}
