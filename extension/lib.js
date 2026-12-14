// Pure parts of the extension: reading the platforms' public API answers and
// deciding when the box shows. Loaded before content.js and popup.js; tests load it in Node.
"use strict";

const EGK_SITE = "https://endgameking.com/";
// Only a just finished game gets the box; after that the box stays away for good.
const FRESH_MS = 10 * 60 * 1000;
// Both platforms allow only these characters in user names.
const NAME_RE = /^[A-Za-z0-9_-]{2,30}$/;

const validName = (name) => typeof name === "string" && NAME_RE.test(name.trim());

/** URL of the player's newest finished Lichess game (NDJSON, one game). */
function lichessUrl(user) {
  return `https://lichess.org/api/games/user/${encodeURIComponent(user)}?max=1&moves=false`;
}

/**
 * chess.com's monthly archive for the month (UTC) of `now`.
 * shortcut: in the first minutes of a month a game that ended just before midnight is missed; fine for a "just finished" box.
 */
function chesscomUrl(user, now) {
  const d = new Date(now);
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  return `https://api.chess.com/pub/player/${encodeURIComponent(user.toLowerCase())}/games/${d.getUTCFullYear()}/${mm}`;
}

/** "win" | "loss" | "draw" from the user's side. */
function outcome(myColor, winner) {
  if (!winner) return "draw";
  return winner === myColor ? "win" : "loss";
}

/** The newest game from Lichess' NDJSON answer, or null. */
function latestLichess(text, user) {
  const line = String(text || "").split("\n").find((l) => l.trim());
  if (!line) return null;
  let g;
  try {
    g = JSON.parse(line);
  } catch {
    return null;
  }
  const white = g?.players?.white?.user?.name ?? "?";
  const black = g?.players?.black?.user?.name ?? "?";
  if (typeof g?.id !== "string" || typeof g.lastMoveAt !== "number") return null;
  const myColor = white.toLowerCase() === user.toLowerCase() ? "white" : "black";
  return {
    site: "lichess",
    id: g.id.slice(0, 8),
    endedAt: g.lastMoveAt,
    opponent: myColor === "white" ? black : white,
    result: outcome(myColor, g.winner),
  };
}

const CHESSCOM_DRAWS = new Set(["agreed", "repetition", "stalemate", "insufficient", "50move", "timevsinsufficient"]);

/** The newest game in chess.com's monthly archive answer, or null. */
function latestChesscom(json, user) {
  const games = Array.isArray(json?.games) ? json.games : [];
  const g = games.reduce((a, b) => ((b?.end_time ?? 0) > (a?.end_time ?? 0) ? b : a), null);
  const id = /(\d+)$/.exec(g?.url ?? "")?.[1];
  if (!g || !id || typeof g.end_time !== "number") return null;
  const myColor = (g.white?.username ?? "").toLowerCase() === user.toLowerCase() ? "white" : "black";
  const mine = g[myColor]?.result;
  const other = myColor === "white" ? g.black : g.white;
  return {
    site: "chesscom",
    id,
    endedAt: g.end_time * 1000,
    opponent: other?.username ?? "?",
    result: mine === "win" ? "win" : CHESSCOM_DRAWS.has(mine) ? "draw" : "loss",
  };
}

/** Link to the game's analysis page on endgameking.com (see web/src/domain/gameLink.ts). */
function analysisUrl(game, user) {
  return `${EGK_SITE}#/partie/${game.site}/${user}/${game.id}`;
}

/** True when the box should show this game now. */
function shouldShow(game, now, seenId) {
  return Boolean(game) && game.id !== seenId && now - game.endedAt >= 0 && now - game.endedAt < FRESH_MS;
}

const TEXTS = {
  de: { win: "Sieg", loss: "Niederlage", draw: "Remis", vs: "gegen", open: "Analyse ansehen", close: "Schließen", title: "Partie beendet" },
  en: { win: "Win", loss: "Loss", draw: "Draw", vs: "vs", open: "See the analysis", close: "Close", title: "Game over" },
};
const texts = (lang) => (String(lang || "").toLowerCase().startsWith("de") ? TEXTS.de : TEXTS.en);

if (typeof module !== "undefined") {
  module.exports = { FRESH_MS, validName, lichessUrl, chesscomUrl, latestLichess, latestChesscom, analysisUrl, shouldShow, texts };
}
