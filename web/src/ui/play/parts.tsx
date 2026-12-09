// Small pieces of the play screen shared by the lobby and the game.
import type { OpponentDef } from "./opponent";
import { t } from "../../i18n";

const PIECE_FILE = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" } as const;

/** Portrait of an opponent: a tinted disc with its chess piece. `live` pulses while it thinks. */
export function Avatar({ def, size = 44, live = false }: { def: Pick<OpponentDef, "glyph" | "hue" | "kind">; size?: number; live?: boolean }) {
  return (
    <span
      class={`pl-avatar${live ? " live" : ""}${def.kind === "coach" ? " coach" : ""}`}
      style={{ "--h": String(def.hue), width: `${size}px`, height: `${size}px` }}
      aria-hidden="true"
    >
      <span class="pl-glyph" style={{ backgroundImage: `url(/pieces/black-${PIECE_FILE[def.glyph]}.svg)` }} />
    </span>
  );
}

/** The person's own portrait: the king of their colour on a neutral disc. */
export function Me({ color, size = 40 }: { color: "white" | "black"; size?: number }) {
  return (
    <span class={`pl-avatar me ${color}`} style={{ width: `${size}px`, height: `${size}px` }} aria-hidden="true">
      <span class="pl-glyph" style={{ backgroundImage: `url(/pieces/${color}-king.svg)` }} />
    </span>
  );
}

export function eloText(def: Pick<OpponentDef, "elo">): string {
  return def.elo === null ? t("Maximal") : t("ca. {elo}", { elo: def.elo });
}

const SYMBOL: Record<string, string> = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen" };

/** Pieces taken from the other side, as small piece pictures, plus the material lead. */
export function Captured({ pieces, color, lead }: { pieces: string[]; color: "white" | "black"; lead: number }) {
  if (!pieces.length && lead <= 0) return <span class="pl-captured" />;
  return (
    <span class="pl-captured">
      {pieces.map((p, i) => (
        <span key={i} class="pl-cap" style={{ backgroundImage: `url(/pieces/${color === "white" ? "black" : "white"}-${SYMBOL[p]}.svg)` }} />
      ))}
      {lead > 0 && <span class="pl-lead">+{lead}</span>}
    </span>
  );
}

export function formatClock(ms: number): string {
  const s = Math.max(0, ms) / 1000;
  if (s < 10) return s.toFixed(1);
  const total = Math.floor(s);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const sec = String(total % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}
