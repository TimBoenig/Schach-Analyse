// Real evaluations for the eval bar: the app's Caissa WASM build as a Node child
// process, the same engine the site runs in the browser.
import { spawn } from "node:child_process";
import { join } from "node:path";

import { Chess } from "chess.js";

import { UciEngine, type UciTransport } from "../src/engine/uci";
import type { Evaluate, Score } from "./content";

const ENGINE_JS = join(__dirname, "..", "engine", "caissa", "dist", "caissa.js");

function transport(): UciTransport {
  const child = spawn(process.execPath, [ENGINE_JS], { stdio: ["pipe", "pipe", "ignore"] });
  let buf = "";
  return {
    send: (cmd) => child.stdin.write(cmd + "\n"),
    onLine: (cb) =>
      child.stdout.on("data", (d: Buffer) => {
        buf += d.toString();
        let i;
        while ((i = buf.indexOf("\n")) >= 0) {
          cb(buf.slice(0, i).trim());
          buf = buf.slice(i + 1);
        }
      }),
    terminate: () => child.kill(),
  };
}

/** An evaluator plus its shutdown. Scores are from White's view. */
export function startEngine(depth = 16): { evaluate: Evaluate; stop: () => void } {
  const engine = new UciEngine(transport());
  const evaluate: Evaluate = async (fen) => {
    const chess = new Chess(fen);
    // A finished game has no search: the result is the score.
    if (chess.isCheckmate()) return chess.turn() === "w" ? { cp: null, mate: -1, label: "0-1" } : { cp: null, mate: 1, label: "1-0" };
    if (chess.isDraw() || chess.isStalemate()) return { cp: 0, mate: null };
    const [line] = await engine.analyse(fen, { depth });
    const sign = chess.turn() === "w" ? 1 : -1;
    const s: Score = { cp: line?.cp == null ? null : line.cp * sign, mate: line?.mate == null ? null : line.mate * sign };
    return s;
  };
  return { evaluate, stop: () => engine.quit() };
}
