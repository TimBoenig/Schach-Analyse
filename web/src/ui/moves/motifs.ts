// Names of the error patterns (domain/profile/errorMotifs.ts) as the player
// reads them: a short label and one sentence on what happened.
import type { ErrorMotif } from "../../domain/profile/errorMotifs";
import { t } from "../../i18n";

export interface MotifLabel {
  label: string;
  /** What happened, one short sentence. */
  text: string;
  /** Whether the error gave the opponent something (true) or let a chance pass (false). */
  gave: boolean;
}

export const MOTIF_LABELS: Record<ErrorMotif, MotifLabel> = {
  hung_piece: { label: t("Figur eingestellt"), text: t("Eine Figur stand nach deinem Zug ungedeckt und der Gegner konnte sie nehmen."), gave: true },
  fork_allowed: { label: t("Gabel zugelassen"), text: t("Dein Zug erlaubte eine Gabel: ein Angriff auf zwei Figuren zugleich."), gave: true },
  pin_allowed: { label: t("Fesselung zugelassen"), text: t("Nach deinem Zug konnte der Gegner eine deiner Figuren fesseln."), gave: true },
  skewer_allowed: { label: t("Spieß zugelassen"), text: t("Der Gegner griff eine wertvolle Figur an und gewann die dahinter."), gave: true },
  tactic_allowed: { label: t("Abzug, Grundreihe"), text: t("Ein Abzugsangriff oder eine Grundreihenschwäche kostete Material."), gave: true },
  mate_allowed: { label: t("Matt übersehen"), text: t("Nach deinem Zug hatte der Gegner ein erzwungenes Matt."), gave: true },
  fork_missed: { label: t("Gabel verpasst"), text: t("Du hättest selbst eine Gabel spielen können."), gave: false },
  tactic_missed: { label: t("Taktik verpasst"), text: t("Freies Material, eine Fesselung oder ein Spieß lagen bereit."), gave: false },
  mate_missed: { label: t("Matt verpasst"), text: t("Du hattest ein erzwungenes Matt und hast es nicht gespielt."), gave: false },
  endgame: { label: t("Endspielfehler"), text: t("Ein grober Fehler im Endspiel ohne taktisches Motiv."), gave: true },
  positional: { label: t("Stellungsfehler"), text: t("Kein taktisches Motiv: Plan, Figurenstellung oder Bauernstruktur."), gave: true },
};
