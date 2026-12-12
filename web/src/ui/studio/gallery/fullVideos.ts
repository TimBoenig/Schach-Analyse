// Whole videos in the two loved looks, the paper collage on strings and the giant-board world: each one a complete clip, not a cutout.
// Pure data; presets.ts turns every entry into a gallery template. Video texts English, no emojis.
import { scene, START_FEN, type Scene, type TextStyle } from "../model";

export type FullStep = Scene | [TextStyle, string, string, number];
/** [id, name, description, steps, key step for the thumbnail, search tags] */
export type FullVideo = [string, string, string, () => FullStep[], number, string];

const board = (over: Partial<Scene>): Scene => scene({ duration: 2.2, squeeze: true, mood: "wow", camera: "white", ...over });
// The decisive move: hard cuts in close and back out, as Tim wants every key move shown.
const hit = (over: Partial<Scene>): Scene => board({ cameras: ["close", "white"], ...over });

const IMMORTAL_17 = "rnb1k1nr/p2p1ppp/5q2/1pb2N1P/4PBP1/2NP1Q2/PPP5/R4KR1 w kq - 3 17";
const SMOTHER = "5r1k/6pp/8/4N3/2Q5/8/6PP/6K1 w - - 0 1";

export const FULL_VIDEOS: FullVideo[] = [
  [
    "collage_opera",
    "Collage edit: the Opera Game",
    "15 scenes, about 32 s: Morphy's whole 1858 game in paper cuts, one line per cut, mate on move 17",
    () => [
      ["collage", "king; 1858", "a night at the opera", 1.9],
      board({ fen: START_FEN, moves: "1. e4 e5 2. Nf3 d6 3. d4 Bg4", duration: 2.4 }),
      ["collage", "bishop; Pinned", "they thought they had him", 1.8],
      board({ moves: "4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6", duration: 2.4 }),
      board({ moves: "7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5", arrows: [{ from: "b3", to: "f7", tone: "idea" }], duration: 2.4 }),
      ["collage", "knight; Sacrifice", "he gives a piece away", 1.8],
      hit({ moves: "10. Nxb5 cxb5 11. Bxb5+ Nbd7", badge: "brilliant", duration: 2.4 }),
      board({ moves: "12. O-O-O Rd8", duration: 1.8 }),
      ["collage", "rook; Another one", "and then another", 1.8],
      hit({ moves: "13. Rxd7 Rxd7 14. Rd1 Qe6", duration: 2.4 }),
      board({ moves: "15. Bxd7+ Nxd7", duration: 2 }),
      ["collage", "queen; The queen", "the last string to cut", 1.8],
      hit({ moves: "16. Qb8+ Nxb8", badge: "brilliant", effects: ["flare", "hitstop"], duration: 2.4 }),
      hit({ moves: "17. Rd8#", stamp: "#", effects: ["mate", "hitstop"], marks: [{ square: "e8", tone: "bad" }], duration: 2.6 }),
      ["collage", "king; Checkmate", "seventeen moves. pure control", 2.4],
    ],
    12,
    "edit lyric cutout strings black white classic morphy opera whole game",
  ],
  [
    "collage_legal",
    "Collage edit: Legal's trap",
    "10 scenes, about 21 s: the queen left hanging on purpose, the king pulled into the web",
    () => [
      ["collage", "queen; Free queen?", "he thought she was free", 1.9],
      board({ fen: START_FEN, moves: "1. e4 e5 2. Nf3 d6 3. Bc4 Bg4", duration: 2.4 }),
      board({ moves: "4. Nc3 g6", arrows: [{ from: "g4", to: "d1", tone: "bad" }], duration: 1.8 }),
      ["collage", "knight; Bait", "she was only bait", 1.8],
      hit({ moves: "5. Nxe5", badge: "brilliant", duration: 1.8 }),
      board({ moves: "5... Bxd1", badge: "blunder", effects: ["glitch"], duration: 1.8 }),
      ["collage", "bishop; The web", "every piece on a string", 1.8],
      hit({ moves: "6. Bxf7+ Ke7", duration: 2 }),
      hit({ moves: "7. Nd5#", stamp: "#", effects: ["mate", "hitstop"], marks: [{ square: "e7", tone: "bad" }], duration: 2.6 }),
      ["collage", "king; Checkmate", "seven moves. no queen needed", 2.4],
    ],
    4,
    "edit lyric cutout strings black white trap legal queen sacrifice",
  ],
  [
    "collage_shilling",
    "Collage edit: the Blackburne Shilling",
    "10 scenes, about 21 s: black lets the pawn go and the white king ends up on strings",
    () => [
      ["collage", "pawn; One pawn", "just one free pawn", 1.9],
      board({ fen: START_FEN, moves: "1. e4 e5 2. Nf3 Nc6 3. Bc4 Nd4", duration: 2.4 }),
      ["collage", "knight; Greed", "he could not say no", 1.8],
      board({ moves: "4. Nxe5 Qg5", badge: "great", arrows: [{ from: "g5", to: "g2", tone: "bad" }], duration: 2 }),
      hit({ moves: "5. Nxf7 Qxg2", duration: 2 }),
      ["collage", "queen; Her turn", "now she pulls the strings", 1.8],
      hit({ moves: "6. Rf1 Qxe4+ 7. Be2", duration: 2.2 }),
      hit({ moves: "7... Nf3#", stamp: "#", effects: ["mate", "hitstop"], marks: [{ square: "e1", tone: "bad" }], duration: 2.6 }),
      ["collage", "king; Checkmate", "all for one pawn", 2.2],
      ["collage", "pawn; Trap", "would you take it", 1.8],
    ],
    7,
    "edit lyric cutout strings black white trap blackburne shilling black wins",
  ],
  [
    "giant_immortal",
    "Cinematic giant: the Immortal Game",
    "12 scenes, about 26 s: giant pieces in the dark, Anderssen gives away a bishop, both rooks and the queen",
    () => [
      ["giantworld", "king; Nobody", "", 1.8],
      ["giantworld", "queen; saw it coming", "", 1.8],
      board({ fen: IMMORTAL_17, moves: "17. Nd5 Qxb2", arrows: [{ from: "b2", to: "a1", tone: "bad" }], duration: 2.2 }),
      ["giantworld", "rook; Take the rook", "", 1.6],
      hit({ moves: "18. Bd6 Bxg1", duration: 2.2 }),
      board({ moves: "19. e5 Qxa1+ 20. Ke2", duration: 2.4 }),
      ["giantworld", "rook; Both rooks", "", 1.6],
      board({ moves: "20... Na6 21. Nxg7+ Kd8", duration: 2.2 }),
      ["giantworld", "queen; Now the queen", "", 1.6],
      hit({ moves: "22. Qf6+ Nxf6", badge: "brilliant", effects: ["flare", "hitstop"], duration: 2.4 }),
      hit({ moves: "23. Be7#", stamp: "#", effects: ["mate", "hitstop"], marks: [{ square: "d8", tone: "bad" }], duration: 2.6 }),
      ["giantworld", "king; Immortal", "", 2.4],
    ],
    9,
    "cinematic edit 3d world classic anderssen immortal sacrifice whole game",
  ],
  [
    "giant_smother",
    "Cinematic giant: smothered mate",
    "9 scenes, about 19 s: the knight jumps, the queen is given away, the king dies in his own corner",
    () => [
      ["giantworld", "knight; Nobody", "", 1.8],
      ["giantworld", "king; saw it coming", "", 1.8],
      board({ fen: SMOTHER, moves: "1. Nf7+ Kg8", duration: 2 }),
      hit({ moves: "2. Nh6+ Kh8", arrows: [{ from: "c4", to: "g8", tone: "idea" }], duration: 2 }),
      ["giantworld", "queen; Give her away", "", 1.6],
      hit({ moves: "3. Qg8+ Rxg8", badge: "brilliant", effects: ["flare", "hitstop"], duration: 2.2 }),
      hit({ moves: "4. Nf7#", stamp: "#", effects: ["mate", "hitstop"], marks: [{ square: "h8", tone: "bad" }], duration: 2.6 }),
      ["giantworld", "king; Smothered", "", 2.2],
      ["giantworld", "knight; Checkmate", "", 1.8],
    ],
    5,
    "cinematic edit 3d world knight smothered mate philidor queen sacrifice",
  ],
];
