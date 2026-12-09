// The coach domain: judging the player's moves, Lucena's comments and tips,
// her strength as an opponent, and the summary after the game. No UI, no engine
// worker: the engine comes in through EnginePort, so all of it runs in tests.
export { composeHintNote, composeIdeaHint, composeOwnNote, composeVerdictNote, infoNote, moodFor, themeName } from "./note";
export type { NoteOptions, OwnMoveInfo } from "./note";
export { adaptiveTolerance, COACH_LEVELS, levelById, pickCoachMove } from "./opponent";
export type { CoachLevel, CoachLevelId, PickResult } from "./opponent";
export { Picker, seeded } from "./pick";
export { bandOf, reviewGame } from "./review";
export type { GameReview, Outcome } from "./review";
export { CoachSession } from "./session";
export { isError, themeOf } from "./theme";
export type { CoachNote, EnginePort, Intensity, Mood, NoteKind, PlayedMove, Verdict } from "./types";
export { judgePlayed } from "./verdict";
export { DRAW, GAME_END, GREETING, HINT, REMATCH, STATUS, TAKEBACK, THINKING } from "./lines/moments";
export { endgameKind, endgameLine } from "./endgame";
export { familyIdea, listMoves, loreFor, openingCard } from "./openings";
export type { BookNode, OpeningCard } from "./openings";
export { materialBalance, planAdvice, threatReport } from "./plan";
export type { ThreatReport } from "./plan";
export { FIRST_MOVES, pickBookMove } from "./bookPlay";
export type { BookPick } from "./bookPlay";
