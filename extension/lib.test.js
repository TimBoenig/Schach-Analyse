// Run: node --test extension/lib.test.js
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const lib = require("./lib.js");

const NOW = Date.UTC(2026, 11, 14, 13, 0, 0);

test("reads the newest Lichess game from the user's side", () => {
  const line = JSON.stringify({ id: "AbCd1234", lastMoveAt: NOW - 60000, winner: "black", players: { white: { user: { name: "Tim" } }, black: { user: { name: "Bob" } } } });
  const g = lib.latestLichess(`${line}\n`, "tim");
  assert.deepEqual(g, { site: "lichess", id: "AbCd1234", endedAt: NOW - 60000, opponent: "Bob", result: "loss" });
  assert.equal(lib.latestLichess(line.replace(',"winner":"black"', ""), "bob").result, "draw");
  assert.equal(lib.latestLichess("", "tim"), null);
  assert.equal(lib.latestLichess("{broken", "tim"), null);
});

test("picks the newest chess.com game in the month and its result", () => {
  const game = (n, end, wr, br) => ({ url: `https://www.chess.com/game/live/${n}`, end_time: end, white: { username: "Tim", result: wr }, black: { username: "Ann", result: br } });
  const json = { games: [game(2, 200, "win", "resigned"), game(9, 900, "repetition", "repetition"), game(5, 500, "timeout", "win")] };
  assert.deepEqual(lib.latestChesscom(json, "TIM"), { site: "chesscom", id: "9", endedAt: 900000, opponent: "Ann", result: "draw" });
  assert.equal(lib.latestChesscom({ games: [game(5, 500, "timeout", "win")] }, "tim").result, "loss");
  assert.equal(lib.latestChesscom({ games: [game(5, 500, "timeout", "win")] }, "ann").result, "win");
  assert.equal(lib.latestChesscom({}, "tim"), null);
});

test("shows the box only for a fresh, unseen game", () => {
  const g = { id: "x", endedAt: NOW - 60000 };
  assert.equal(lib.shouldShow(g, NOW, null), true);
  assert.equal(lib.shouldShow(g, NOW, "x"), false);
  assert.equal(lib.shouldShow({ ...g, endedAt: NOW - lib.FRESH_MS }, NOW, null), false);
  assert.equal(lib.shouldShow(null, NOW, null), false);
});

test("builds API and analysis links", () => {
  assert.equal(lib.chesscomUrl("Tim", NOW), "https://api.chess.com/pub/player/tim/games/2026/12");
  assert.equal(lib.lichessUrl("Tim"), "https://lichess.org/api/games/user/Tim?max=1&moves=false");
  assert.equal(lib.analysisUrl({ site: "lichess", id: "AbCd1234" }, "Tim"), "https://endgameking.com/#/partie/lichess/Tim/AbCd1234");
  assert.equal(lib.validName("tim_b-1"), true);
  assert.equal(lib.validName("<x>"), false);
  assert.equal(lib.texts("de-DE").win, "Sieg");
  assert.equal(lib.texts("en-US").win, "Win");
});
