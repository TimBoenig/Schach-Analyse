// Ready-made video material: well-known opening traps and two famous games,
// each with the moments an edit is cut around. Every line is checked move by
// move in tests/ui/videoIdeas.test.ts (legal, and a mate where `mate` says so).
//
// Plies are 1-based half-moves of `pgn`: ply 1 is White's first move.
// - hook: the first move shown (the video starts in the position before it)
// - bait: a move that looks like it gives something away (small impact)
// - error: the natural-looking mistake that walks into the trap (blunder impact)
// - key: the punch, played as the brilliant show (left out when the mate is the punch)
// - end: the last move shown; with `mate` it is the mating move
import type { Side } from "./model";

export type LibraryKind = "trap" | "classic";

export interface LibraryLine {
  id: string;
  kind: LibraryKind;
  /** English name, used in the video's post text and as the project name. */
  name: string;
  /** Short English hashtag for the opening or game, without "#". */
  tag: string;
  pgn: string;
  /** The side the video is told from (the one that wins). */
  side: Side;
  hook: number;
  bait?: number;
  error?: number;
  key?: number;
  end: number;
  mate: boolean;
}

export const TRAP_LIBRARY: LibraryLine[] = [
  { id: "legal", kind: "trap", name: "Légal Trap", tag: "legaltrap", pgn: "1. e4 e5 2. Nf3 d6 3. Bc4 Bg4 4. Nc3 g6 5. Nxe5 Bxd1 6. Bxf7+ Ke7 7. Nd5#", side: "white", hook: 8, bait: 9, error: 10, end: 13, mate: true },
  { id: "blackburne", kind: "trap", name: "Blackburne Shilling Gambit", tag: "blackburneshilling", pgn: "1. e4 e5 2. Nf3 Nc6 3. Bc4 Nd4 4. Nxe5 Qg5 5. Nxf7 Qxg2 6. Rf1 Qxe4+ 7. Be2 Nf3#", side: "black", hook: 5, bait: 6, error: 7, end: 14, mate: true },
  { id: "englund", kind: "trap", name: "Englund Gambit Trap", tag: "englundgambit", pgn: "1. d4 e5 2. dxe5 Nc6 3. Nf3 Qe7 4. Bf4 Qb4+ 5. Bd2 Qxb2 6. Bc3 Bb4 7. Qd2 Bxc3 8. Qxc3 Qc1#", side: "black", hook: 9, bait: 12, error: 13, end: 16, mate: true },
  { id: "stafford", kind: "trap", name: "Stafford Gambit Trap", tag: "staffordgambit", pgn: "1. e4 e5 2. Nf3 Nf6 3. Nxe5 Nc6 4. Nxc6 dxc6 5. d3 Bc5 6. Bg5 Nxe4 7. Bxd8 Bxf2+ 8. Ke2 Bg4#", side: "black", hook: 9, error: 11, key: 12, end: 16, mate: true },
  { id: "caro-smother", kind: "trap", name: "Caro-Kann Smothered Mate", tag: "carokann", pgn: "1. e4 c6 2. d4 d5 3. Nc3 dxe4 4. Nxe4 Nd7 5. Qe2 Ngf6 6. Nd6#", side: "white", hook: 7, bait: 9, error: 10, end: 11, mate: true },
  { id: "kieninger", kind: "trap", name: "Kieninger Trap", tag: "budapestgambit", pgn: "1. d4 Nf6 2. c4 e5 3. dxe5 Ng4 4. Nf3 Nc6 5. Bf4 Bb4+ 6. Nbd2 Qe7 7. a3 Ngxe5 8. axb4 Nd3#", side: "black", hook: 11, bait: 14, error: 15, end: 16, mate: true },
  { id: "siberian", kind: "trap", name: "Siberian Trap", tag: "smithmorra", pgn: "1. e4 c5 2. d4 cxd4 3. c3 dxc3 4. Nxc3 Nc6 5. Nf3 e6 6. Bc4 Qc7 7. O-O Nf6 8. Qe2 Ng4 9. h3 Nd4 10. Nxd4 Qh2#", side: "black", hook: 15, bait: 18, error: 19, end: 20, mate: true },
  { id: "from", kind: "trap", name: "From's Gambit Trap", tag: "birdsopening", pgn: "1. f4 e5 2. fxe5 d6 3. exd6 Bxd6 4. Nc3 Qh4+ 5. g3 Qxg3+ 6. hxg3 Bxg3#", side: "black", hook: 5, error: 7, key: 10, end: 12, mate: true },
  { id: "scholar", kind: "trap", name: "Scholar's Mate", tag: "scholarsmate", pgn: "1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7#", side: "white", hook: 3, error: 6, end: 7, mate: true },
  { id: "fool", kind: "trap", name: "Fool's Mate", tag: "foolsmate", pgn: "1. f3 e5 2. g4 Qh4#", side: "black", hook: 1, error: 3, end: 4, mate: true },
  { id: "elephant", kind: "trap", name: "Elephant Trap", tag: "queensgambit", pgn: "1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Nbd7 5. cxd5 exd5 6. Nxd5 Nxd5 7. Bxd8 Bb4+ 8. Qd2 Bxd2+ 9. Kxd2 Kxd8", side: "black", hook: 8, error: 11, bait: 12, key: 14, end: 18, mate: false },
  { id: "lasker", kind: "trap", name: "Lasker Trap", tag: "albincountergambit", pgn: "1. d4 d5 2. c4 e5 3. dxe5 d4 4. e3 Bb4+ 5. Bd2 dxe3 6. Bxb4 exf2+ 7. Ke2 fxg1=N+ 8. Rxg1 Bg4+", side: "black", hook: 6, error: 7, key: 14, end: 16, mate: false },
  { id: "petrov", kind: "trap", name: "Petrov Queen Trap", tag: "petrovdefense", pgn: "1. e4 e5 2. Nf3 Nf6 3. Nxe5 Nxe4 4. Qe2 Nf6 5. Nc6+ Qe7 6. Nxe7", side: "white", hook: 5, bait: 7, error: 8, key: 9, end: 11, mate: false },
  { id: "mortimer", kind: "trap", name: "Mortimer Trap", tag: "ruylopez", pgn: "1. e4 e5 2. Nf3 Nc6 3. Bb5 Nf6 4. d3 Ne7 5. Nxe5 c6 6. Bc4 Qa5+ 7. Bd2 Qxe5", side: "black", hook: 7, bait: 8, error: 9, key: 12, end: 14, mate: false },
  { id: "noah", kind: "trap", name: "Noah's Ark Trap", tag: "ruylopez", pgn: "1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 d6 5. d4 b5 6. Bb3 Nxd4 7. Nxd4 exd4 8. Qxd4 c5 9. Qd5 Be6 10. Qc6+ Bd7 11. Qd5 c4", side: "black", hook: 13, error: 15, key: 22, end: 22, mate: false },
  { id: "opera", kind: "classic", name: "The Opera Game", tag: "morphy", pgn: "1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8#", side: "white", hook: 25, key: 31, end: 33, mate: true },
  { id: "immortal", kind: "classic", name: "The Immortal Game", tag: "anderssen", pgn: "1. e4 e5 2. f4 exf4 3. Bc4 Qh4+ 4. Kf1 b5 5. Bxb5 Nf6 6. Nf3 Qh6 7. d3 Nh5 8. Nh4 Qg5 9. Nf5 c6 10. g4 Nf6 11. Rg1 cxb5 12. h4 Qg6 13. h5 Qg5 14. Qf3 Ng8 15. Bxf4 Qf6 16. Nc3 Bc5 17. Nd5 Qxb2 18. Bd6 Bxg1 19. e5 Qxa1+ 20. Ke2 Na6 21. Nxg7+ Kd8 22. Qf6+ Nxf6 23. Be7#", side: "white", hook: 39, key: 43, end: 45, mate: true },
];
