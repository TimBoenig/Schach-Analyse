// What Lucena says about an opening: the card with the name, the idea, the plan
// for the person's colour, the pitfall and what theory plays next.
import type { Lang } from "../../i18n";
import { ECO_FAMILY, OPENING_LORE, type OpeningLoreEntry } from "./lines/openingLore";
import { OR } from "./lines/plans";
import type { Pair } from "./pair";

/** An opening book position: ECO code, name and the moves theory plays from here. */
export type BookNode = readonly [eco: string, name: string, moves: readonly string[]];

export interface OpeningCard {
  name: string;
  eco: string;
  idea: string | null;
  /** The plan for the person's colour. */
  plan: string | null;
  watch: string | null;
  /** Moves theory plays from the position after the last move, empty when it has ended. */
  next: string[];
  /** The book has ended: this is the last known opening. */
  left: boolean;
}

const pick = (p: Pair, lang: Lang) => (lang === "en" ? p[1] : p[0]);

/** Families whose names only say how the game started: the variation after the colon is what it really is. */
const TRANSPOSING = ["zukertort opening", "réti opening", "english opening", "queen's pawn game", "king's pawn game", "king's pawn opening", "indian defense", "bird opening", "polish opening", "king's indian attack", "nimzo-larsen attack", "hungarian opening", "modern defense"];

const entryFor = (text: string) => OPENING_LORE.find((e) => e.match.some((m) => text.includes(m))) ?? null;

/**
 * The lore for a book name, the first entry whose fragment the name contains.
 * For the loose families (a "Zukertort Opening: Pirc Invitation" is a Pirc) the
 * variation is read first; for the others the family wins, so a "Sicilian
 * Defense: English Attack" stays a Sicilian.
 */
export function loreFor(name: string): OpeningLoreEntry | null {
  const lower = name.toLowerCase();
  const cut = lower.indexOf(":");
  if (cut > 0 && TRANSPOSING.some((f) => lower.startsWith(f))) return entryFor(lower.slice(cut + 1)) ?? entryFor(lower);
  return entryFor(lower);
}

/** The family of the opening by its ECO code, for names without an entry. */
export function familyIdea(eco: string, lang: Lang): string | null {
  const p = ECO_FAMILY[eco[0]?.toUpperCase() ?? ""];
  return p ? pick(p, lang) : null;
}

/** Builds the card; `node` is the opening position, `left` says the game has since left the book. */
export function openingCard(node: BookNode, myColor: "white" | "black", lang: Lang, left = false): OpeningCard {
  const lore = loreFor(node[1]);
  return {
    name: node[1],
    eco: node[0],
    idea: lore ? pick(lore.idea, lang) : familyIdea(node[0], lang),
    plan: lore ? pick(myColor === "white" ? lore.white : lore.black, lang) : null,
    watch: lore ? pick(lore.watch, lang) : null,
    next: left ? [] : node[2].slice(0, 5),
    left,
  };
}

/** "Nf6, d6 or e5" for the book moves, at most three. */
export function listMoves(moves: readonly string[], lang: Lang): string {
  const m = moves.slice(0, 3);
  if (m.length < 2) return m[0] ?? "";
  return `${m.slice(0, -1).join(", ")} ${pick(OR, lang)} ${m[m.length - 1]}`;
}
