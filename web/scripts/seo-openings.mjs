// Content of the English opening and trap pages (/opening/<slug>), built by
// build-seo-pages.mjs. Move lines are NOT written here: they come from the app's
// engine-checked opening book (src/domain/training/library.ts) and trap list
// (src/ui/studio/trapLibrary.ts), so the pages never drift from the app.
// Own words only, no text from other chess sites.

/** board: the moves to the position shown on the board (must be the start of the book's first line). */
export const OPENINGS = [
  {
    slug: "italian-game", key: "italian", name: "Italian Game", board: "e4 e5 Nf3 Nc6 Bc4",
    lead: "The bishop on c4 aims at f7 from move three. White can play quietly with c3 and d3 or sharply with an early d4, and both sides have well-known traps.",
    mistakes: [
      "After 3...Nd4 White should not grab 4.Nxe5: after 4...Qg5 the natural 5.Nxf7? runs into 5...Qxg2 and a quick mate. 4.Nxd4 or 4.c3 keeps it calm.",
      "In the Two Knights after 4.Ng5 d5 5.exd5, recapturing with 5...Nxd5 lets White sacrifice on f7 or open the centre with d4. 5...Na5 is the main move.",
      "Once Black castles, the c4 bishop becomes a target for ...Na5 and ...d5. Retreat it to b3 in time instead of losing it for a knight.",
    ],
  },
  {
    slug: "ruy-lopez", key: "ruy", name: "Ruy Lopez", board: "e4 e5 Nf3 Nc6 Bb5",
    lead: "White attacks the knight that defends e5 and builds slow pressure in the centre. The Ruy Lopez rewards plans more than memory.",
    mistakes: [
      "After 3...a6 4.Bxc6 dxc6 the pawn on e5 is not really hanging: 5.Nxe5? Qd4 wins it back at once.",
      "Noah's Ark: when Black has played ...a6, ...b5 and ...d6, taking on d4 with the queen can allow ...c5 and ...c4, and the bishop on b3 is trapped.",
      "In the Mortimer line (3...Nf6 4.d3 Ne7) the pawn on e5 is bait: 5.Nxe5? c6 and ...Qa5+ picks up the knight.",
    ],
  },
  {
    slug: "sicilian-defense", key: "sicilian", name: "Sicilian Defense", board: "e4 c5",
    lead: "Black fights for d4 from the side and accepts an unbalanced game. The Sicilian gives Black real winning chances, but punishes slow development.",
    mistakes: [
      "In the Open Sicilian, leaving the king in the centre too long invites sacrifices on d5, e6 or b5. Castle before the centre opens.",
      "Playing ...e5 without control of d5 leaves a hole that a white knight occupies for the rest of the game.",
      "In the Dragon, letting White play h4-h5 and Bh6 without counterplay on the c-file is usually too slow. ...Rc8 and ...Ne5-c4 have to come fast.",
    ],
  },
  {
    slug: "french-defense", key: "french", name: "French Defense", board: "e4 e6 d4 d5",
    lead: "Black builds a solid pawn chain and hits White's centre with ...c5 and ...f6. The price is the light-squared bishop behind the e6 pawn.",
    mistakes: [
      "Forgetting the c8 bishop: plan ...b6 and ...Ba6, or ...Bd7 and a trade, before it becomes a passive piece for the whole game.",
      "In the Advance Variation, passive play lets White grow on the kingside. ...c5, ...Nc6 and ...Qb6 must hit d4 quickly.",
      "With a white pawn on e5 and a bishop on d3, castling short after the f6 knight has been chased away allows the bishop sacrifice on h7.",
    ],
  },
  {
    slug: "caro-kann-defense", key: "caro", name: "Caro-Kann Defense", board: "e4 c6 d4 d5",
    lead: "Black prepares ...d5 with ...c6 and keeps the light-squared bishop free. Solid structure, fewer early tactics, and a good endgame.",
    mistakes: [
      "After 3.Nc3 dxe4 4.Nxe4 Nd7 5.Qe2, the natural 5...Ngf6?? walks into 6.Nd6 mate.",
      "In the Advance Variation White chases the f5 bishop with g4 and h4. Without ...h6 or ...h5 ready, the bishop can get trapped.",
      "Playing ...e6 before the bishop is out turns the Caro-Kann into a bad French. Develop the bishop first, then close the centre.",
    ],
  },
  {
    slug: "queens-gambit", key: "qgd-white", name: "Queen's Gambit", board: "d4 d5 c4",
    lead: "White offers the c-pawn to pull Black's d-pawn away from the centre. The gambit is not a real sacrifice: White usually gets the pawn back.",
    mistakes: [
      "The Elephant Trap: after 4.Bg5 Nbd7 5.cxd5 exd5, winning a pawn with 6.Nxd5?? fails to 6...Nxd5 7.Bxd8 Bb4+, and Black comes out a piece up.",
      "After 2...dxc4, holding the pawn with ...b5 usually fails: a4 hits the chain and Black's queenside comes loose.",
      "Against the Albin Countergambit, 4.e3? Bb4+ 5.Bd2 dxe3 6.Bxb4?? exf2+ 7.Ke2 fxg1=N+ is a famous disaster. 4.Nf3 avoids it.",
    ],
  },
  {
    slug: "london-system", key: "london", name: "London System", board: "d4 d5 Bf4",
    lead: "White sets up d4, Bf4, e3, c3 and Nf3 against almost anything. Easy to learn, but playing it on autopilot is its biggest weakness.",
    mistakes: [
      "Against ...c5 and ...Qb6 the pawn on b2 hangs. Answer with Qb3, Qc1 or Nc3 instead of ignoring it.",
      "...Nh5 attacks the bishop on f4. Keep h3 or a retreat to g3 ready so the bishop pair stays intact.",
      "Playing the same moves without a plan: the London needs Ne5, a timely e4, or a kingside attack to make progress.",
    ],
  },
  {
    slug: "kings-indian-defense", key: "kid", name: "King's Indian Defense", board: "d4 Nf6 c4 g6 Nc3 Bg7 e4 d6",
    lead: "Black lets White build a big centre and attacks it later with ...e5 or ...c5. Classical lines turn into a race: White on the queenside, Black on the kingside.",
    mistakes: [
      "Closing the centre with d5 and then waiting: in the race, ...f5 and the kingside pawn storm have to start at once.",
      "Letting White trade the g7 bishop with Be3, Qd2 and Bh6 weakens the dark squares around Black's king.",
      "White's side: spending moves on the kingside when the plan is c5 and play on the queenside lets Black's attack arrive first.",
    ],
  },
  {
    slug: "scandinavian-defense", key: "scandi", name: "Scandinavian Defense", board: "e4 d5 exd5 Qxd5",
    lead: "Black takes on d5 at once and brings the queen out early. In return Black gets a clear structure and easy development.",
    mistakes: [
      "Moving the queen a third and fourth time: after Nc3 put it on a5 or d6 and get the other pieces out.",
      "With the queen on a5, ...c6 matters: it gives the queen a retreat square and covers b5 and d5 against tricks.",
      "After ...Bg4 and h3 Bh5, the bishop can be chased with g4 and Ne5. Know when to trade it on f3.",
    ],
  },
  {
    slug: "english-opening", key: "english", name: "English Opening", board: "c4",
    lead: "White controls d5 from the side and often fianchettoes the king's bishop. Many games become a Sicilian with an extra move for White.",
    mistakes: [
      "Treating it like 1.e4 and opening the centre too early: the English works with pressure on d5 and the long diagonal.",
      "In the symmetrical lines, copying moves for too long hands the initiative to whoever breaks first with d4 or ...d5.",
    ],
  },
  {
    slug: "scotch-game", key: "scotch", name: "Scotch Game", board: "e4 e5 Nf3 Nc6 d4",
    lead: "White opens the centre on move three and gets free development. The Scotch avoids long theory of the Ruy Lopez and leads to clear positions.",
    mistakes: [
      "After 4.Nxd4 Bc5 5.Be3 Qf6 the knight on d4 is attacked twice. c3 keeps it defended.",
      "Against 4...Qh4 the pawn on e4 needs care: Nc3 defends it and keeps the development lead.",
      "Black's side: trading with ...Nxd4 too early brings White's queen to a strong central square.",
    ],
  },
  {
    slug: "kings-gambit", key: "kings-gambit", name: "King's Gambit", board: "e4 e5 f4",
    lead: "White gives the f-pawn to open the f-file and take the centre. A romantic opening, still very dangerous at club level.",
    mistakes: [
      "After 2...exf4, play 3.Nf3 first: it stops ...Qh4+, which is annoying after slower moves.",
      "Black holding the extra pawn with ...g5 leaves holes around the king. h4 attacks the chain right away.",
      "The open f-file works both ways: if White does not castle quickly, the king on e1 becomes the target.",
    ],
  },
  {
    slug: "vienna-game", key: "vienna", name: "Vienna Game", board: "e4 e5 Nc3",
    lead: "White develops the queen's knight first and keeps the f-pawn free for f4. The Vienna mixes gambit play with quiet positions.",
    mistakes: [
      "After 2...Nf6 3.Bc4 Nxe4 4.Qh5, Black has to defend f7. The careless 4...Nf6?? loses to 5.Qxf7 mate. 4...Nd6 is the move.",
      "In the Vienna Gambit after 3.f4 d5, taking 3...exf4 instead gives White a strong e5 push. Hit the centre with ...d5 first.",
    ],
  },
  {
    slug: "dutch-defense", key: "dutch", name: "Dutch Defense", board: "d4 f5",
    lead: "Black grabs e4 with the f-pawn and plays for a kingside attack. The cost is a weaker king's diagonal from e8 to h5.",
    mistakes: [
      "After ...f5 the e8-h5 diagonal is open. Chasing pieces with ...g5 weakens it further and gives Qh5+ ideas.",
      "In the Stonewall, the e5 square is a hole. White puts a knight there, Black has to plan ...Nd7 or ...Ne4 against it.",
      "Developing the light bishop late: in the Stonewall it is bad behind the pawns, so plan ...b6 and ...Ba6 or ...Bd7-e8-h5.",
    ],
  },
  {
    slug: "nimzo-indian-defense", key: "nimzo", name: "Nimzo-Indian Defense", board: "d4 Nf6 c4 e6 Nc3 Bb4",
    lead: "Black pins the knight on c3 and fights for e4 with pieces. Black often gives the bishop for the knight to double White's pawns.",
    mistakes: [
      "Giving up the bishop on c3 and then opening the centre: the bishop pair loves open lines. Keep the position closed after the trade.",
      "White's side: accepting doubled c-pawns without a plan leaves c4 weak. Use the bishop pair and push e4 when it is ready.",
    ],
  },
];

/** Trap pages: id refers to TRAP_LIBRARY, the error move is taken from there. */
export const TRAPS = [
  {
    slug: "scholars-mate", id: "scholar", name: "Scholar's Mate",
    lead: "The queen and the bishop on c4 both hit f7, the weakest square in Black's camp. It works only against a careless defender, but it works often.",
    avoid: [
      "3...g6 blocks the queen. If it goes to f3, 4...Nf6 covers f7 and the queen has to move again.",
      "3...Qe7 also defends f7 and keeps e5 covered.",
      "As White, an early queen move wastes time against correct defence. Develop knights and castle instead of hoping for the trap.",
    ],
  },
  {
    slug: "fools-mate", id: "fool", name: "Fool's Mate",
    lead: "The fastest checkmate in chess: two weakening pawn moves open the diagonal from h4 to e1, and the queen mates on move two.",
    avoid: [
      "Do not move the f- and g-pawns early: together they open the king's diagonal.",
      "The same pattern appears later in games: watch the e1-h4 diagonal whenever the f-pawn has moved.",
    ],
  },
  {
    slug: "legal-trap", id: "legal", name: "Légal Trap",
    lead: "White offers the queen with Nxe5. If Black takes it, the bishop and knights deliver mate in two.",
    avoid: [
      "After 5.Nxe5, play 5...dxe5. White wins back the bishop with 6.Qxg4 and is only a pawn up.",
      "Pinning the knight with ...Bg4 is safe only while e5 is defended. Here ...g6 was the slip that left it loose.",
    ],
  },
  {
    slug: "stafford-gambit", id: "stafford", name: "Stafford Gambit",
    lead: "Black gives the e-pawn early and sets several traps around f2 and e4. Correct play leaves White a clean pawn up, careless play loses fast.",
    avoid: [
      "5.Nc3, or 5.d3 followed by Be2, keeps f2 and e4 covered, and White stays a pawn up.",
      "6.Bg5? looks like a strong pin, but 6...Nxe4 ignores it: after 7.Bxd8 Bxf2+ 8.Ke2, ...Bg4 is mate.",
      "In all lines, watch the a7-g1 diagonal: the bishop on c5 aims straight at f2.",
    ],
  },
  {
    slug: "elephant-trap", id: "elephant", name: "Elephant Trap",
    lead: "In the Queen's Gambit Declined, the d5 pawn looks loose because the knight on f6 is pinned. It is not: the pin breaks with a check.",
    avoid: [
      "Do not take on d5 while the bishop on g5 can be traded for the queen with check. Develop with e3 and Nf3 first.",
      "As Black, the trap only works when ...Bb4+ is possible: the bishop on f8 must still be at home.",
    ],
  },
];
