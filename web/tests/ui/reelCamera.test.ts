// The planned reel camera (reelRig.ts): it never flies somewhere and straight back, glides without jumps (the cutting looks cut only
// at scene changes), and keeps every move in the picture in all six cuts. Plus the three newer cuts in the AI format.
import { beforeAll, describe, expect, it } from "vitest";

import { importAiScript, toAiScript } from "../../src/ui/studio/aiScript";
import { closeTemplate, FORMAT_SIZE, REEL_LOOKS, reelTemplate, type Format, type ReelLook, type StudioProject } from "../../src/ui/studio/model";
import { reelCamera } from "../../src/ui/studio/reel";
import { GRAMMAR, MIN_ACROSS, OVERVIEW_ACROSS, visibleHeight } from "../../src/ui/studio/reelRig";
import { compile, frameAt, squareXZ } from "../../src/ui/studio/timeline";
import { setLangNow } from "../../src/i18n";
import { EN } from "../../src/i18n/en";

beforeAll(() => setLangNow("de", EN));

const as = (p: StudioProject, look: ReelLook, format: Format): StudioProject => ({ ...p, style: { ...p.style, view: "reel", reelLook: look }, video: { ...p.video, format } });

/** Turning points of one camera channel (moves smaller than `noise` ignored). */
function swings(values: number[], noise: number): { k: number; v: number }[] {
  const ext = [{ k: 0, v: values[0] }];
  let dir = 0;
  let last = 0;
  for (let k = 1; k < values.length; k++) {
    const d = values[k] - values[last];
    if ((dir >= 0 && d > 0) || (dir <= 0 && d < 0)) {
      dir = d > 0 ? 1 : -1;
      last = k;
    } else if (Math.abs(d) > noise) {
      ext.push({ k: last, v: values[last] });
      dir = -dir;
      last = k;
    }
  }
  ext.push({ k: last, v: values[last] });
  return ext;
}

describe("the planned reel camera", () => {
  const sets: [string, () => StudioProject][] = [
    ["close template", closeTemplate],
    ["reel template", reelTemplate],
  ];
  for (const look of REEL_LOOKS) {
    for (const [name, make] of sets) {
      it(`${look}: ${name} never goes there and back, glides, keeps the moves in the picture`, () => {
        for (const format of ["9:16", "16:9"] as Format[]) {
          const p = as(make(), look, format);
          const tl = compile(p);
          const [W, H] = FORMAT_SIZE[format];
          const Hv = visibleHeight(W, H, look);
          const dt = 1 / 30;
          const xs: number[] = [];
          const zs: number[] = [];
          const ls: number[] = [];
          const times: number[] = [];
          const out: string[] = [];
          const jumps: string[] = [];
          let prev = reelCamera(frameAt(tl, p, 0.01)!, W, H, look);
          for (let tk = 0.01 + dt; tk < tl.total - 0.05; tk += dt) {
            const f = frameAt(tl, p, tk)!;
            const cam = reelCamera(f, W, H, look);
            xs.push(cam.fx);
            zs.push(cam.fz);
            ls.push(Math.log(cam.S));
            times.push(tk);
            const c = Math.cos(cam.roll);
            const s = Math.sin(cam.roll);
            for (const mv of f.shot.moves) {
              if (f.local < mv.t0 || f.local > mv.t1) continue;
              for (const sq of mv.squares) {
                const [x, z] = squareXZ(sq);
                const dx = (x - cam.fx) * cam.S;
                const dz = (z - cam.fz) * cam.S;
                const px = W / 2 + dx * c - dz * s;
                const py = H / 2 + dx * s + dz * c;
                if (px < 0 || px > W || py < (H - Hv) / 2 || py > (H + Hv) / 2) out.push(`${tk.toFixed(2)} ${sq}`);
              }
            }
            const mate = f.scene.effects.includes("mate");
            const sceneStart = f.local < 0.05;
            const dS = Math.abs(Math.log(cam.S / prev.S));
            const dC = Math.hypot(cam.fx - prev.fx, cam.fz - prev.fz);
            // Only the cutting looks may jump, and only where a scene starts (or a zoom effect snaps in).
            const mayCut = GRAMMAR[look].cuts && (sceneStart || f.scene.effects.includes("zoom") || f.index === 0);
            if (!mate && !mayCut && (dS > 0.16 || dC > 0.75)) jumps.push(`${tk.toFixed(2)} dS=${dS.toFixed(2)} dC=${dC.toFixed(2)}`);
            prev = cam;
          }
          // There and back: a move of a square or more, then back at least half of it within 1.6 s. That was the jerky camera.
          const back: string[] = [];
          for (const [label, v, size] of [["x", xs, 1], ["z", zs, 1], ["zoom", ls, 0.25]] as const) {
            const e = swings(v, size * 0.3);
            for (let i = 2; i < e.length; i++) {
              const a = e[i - 1].v - e[i - 2].v;
              const b = e[i].v - e[i - 1].v;
              const quick = times[e[i].k] - times[e[i - 2].k] < 1.6;
              const inMate = frameAt(tl, p, times[e[i - 1].k])!.scene.effects.includes("mate");
              if (Math.abs(a) >= size && Math.abs(b) >= 0.5 * Math.abs(a) && quick && !inMate) back.push(`${format} ${label} @${times[e[i - 1].k].toFixed(2)} ${a.toFixed(2)}/${b.toFixed(2)}`);
            }
          }
          expect(back).toEqual([]);
          expect(jumps.slice(0, 3)).toEqual([]);
          expect(out.slice(0, 3)).toEqual([]);
        }
      });
    }
  }

  it("cuts hard in neon and comic, and glides everywhere else", () => {
    const count = (look: ReelLook) => {
      const p = as(closeTemplate(), look, "9:16");
      const tl = compile(p);
      let cuts = 0;
      let prev = reelCamera(frameAt(tl, p, 0.01)!, 1080, 1920, look);
      for (let tk = 0.05; tk < tl.total; tk += 1 / 30) {
        const cam = reelCamera(frameAt(tl, p, tk)!, 1080, 1920, look);
        if (Math.abs(Math.log(cam.S / prev.S)) > 0.2 || Math.hypot(cam.fx - prev.fx, cam.fz - prev.fz) > 1) cuts++;
        prev = cam;
      }
      return cuts;
    };
    expect(count("neon")).toBeGreaterThanOrEqual(3);
    expect(count("comic")).toBeGreaterThanOrEqual(3);
    for (const look of ["classic", "close", "cinema", "aura"] as ReelLook[]) expect(count(look)).toBe(0);
  });
});

describe("the edit camera keeps the overview (like the viral edits)", () => {
  // The AI edit example: hook with punch, dutch angle, riser, blunder with hit-stop, two beat-cut scenes, riser, mate show, outro.
  const edit = importAiScript(
    JSON.stringify({
      videoart: "edit",
      pgn: "1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7#",
      szenen: [
        { zugNr: 5, dauer: 1.3, effekte: { punch: 0.5 }, markierungen: ["f7 gefahr"] },
        { dauer: 2, effekte: { schraeglage: 0.5 }, markierungen: ["f7 gefahr", "e8 idee"] },
        { dauer: 2, effekte: ["riser"], pfeile: ["h5-f7 gefahr"], markierungen: ["f7 gefahr"] },
        { zugNr: 6, dauer: 1.3, bewertung: "patzer", stempel: "??", effekte: { hitstop: 1, invert: 1, wackeln: 0.4 } },
        { dauer: 1.3, kameras: ["nah", "tief", "seitlich"], effekte: { whip: 1 }, markierungen: ["f7 gefahr"] },
        { dauer: 1.3, kameras: ["seitlich", "nah"], effekte: ["whip"], markierungen: ["e8 gefahr"] },
        { dauer: 2, effekte: ["riser"], markierungen: ["f7 gefahr"] },
        { zugNr: 7, dauer: 4, bewertung: "brillant", stempel: "#", effekte: { matt: 1, zeitlupe: 1, hitstop: 1, wackeln: 1 } },
      ],
    }),
  ).project!;

  for (const look of REEL_LOOKS) {
    it(`${look}: never closer than its limit, never wider than the board, the horizon never tips across level`, () => {
      const p = as(edit, look, "9:16");
      const tl = compile(p);
      let tight = 0;
      let n = 0;
      const rolls: number[] = [];
      for (let tk = 0.01; tk < tl.total - 0.05; tk += 1 / 30) {
        const f = frameAt(tl, p, tk)!;
        const cam = reelCamera(f, 1080, 1920, look);
        const across = 1080 / cam.S;
        // The showcase move and the shake of the mate may come closer for a moment: they are the accents. (A landing nudges the
        // picture in by a few percent for a fifth of a second.)
        if (!f.shot.hero && !f.scene.effects.includes("mate")) expect(across, `${tk.toFixed(2)}`).toBeGreaterThanOrEqual(MIN_ACROSS[look] * 0.95);
        expect(across, `${tk.toFixed(2)}`).toBeLessThanOrEqual(OVERVIEW_ACROSS + 0.6);
        if (across < 5.5) tight++;
        n++;
        if (tk > 1.5) rolls.push((cam.roll * 180) / Math.PI);
      }
      // Most of the time most of the board is in the picture (the old camera spent two thirds of this edit at three to five squares).
      if (look !== "close") expect(tight / n).toBeLessThan(0.65);
      // A crooked board leans one way all video long; the old classic sway rocked from minus to plus twenty degrees.
      // (The straight looks may wobble a degree or two around level.)
      expect(Math.min(...rolls) < -3 && Math.max(...rolls) > 3).toBe(false);
      expect(Math.max(...rolls.map(Math.abs))).toBeLessThan(24);
    });
  }

  it("cuts the angles of a beat scene hard, each a clear step in or out, with the centre staying nearly put", () => {
    const p = as(edit, "classic", "9:16");
    const tl = compile(p);
    const c = tl.scenes[4];
    const cam = (local: number) => reelCamera(frameAt(tl, p, c.start + local)!, 1080, 1920, "classic");
    for (let k = 1; k < 3; k++) {
      const at = c.cutFrom + k * c.cutIv;
      const [a, b] = [cam(at - 0.02), cam(at + 0.02)];
      expect(Math.abs(Math.log(b.S / a.S))).toBeGreaterThan(0.2);
      // (Stepping out may pull the centre in a little, so no black shows beside the board.)
      expect(Math.hypot(b.fx - a.fx, b.fz - a.fz)).toBeLessThan(0.6);
    }
  });
});

describe("the newer cuts in the AI format", () => {
  it("reads kino, neon and comic (and their English words), writes them back, and keeps unknown words out", () => {
    const script = (extra: object) => JSON.stringify({ videoart: "edit", pgn: "1. e4 e5", szenen: [{ zugNr: "1-2" }], ...extra });
    const read = (extra: object) => importAiScript(script(extra)).project!.style.reelLook;
    expect([read({ schnittstil: "kino" }), read({ schnittstil: "neon" }), read({ schnittstil: "comic" }), read({ cutStyle: "cinema" })]).toEqual(["cinema", "neon", "comic", "cinema"]);
    for (const word of ["kino", "neon", "comic"]) {
      const p = importAiScript(script({ schnittstil: word })).project!;
      expect(importAiScript(toAiScript(p)).project!.style.reelLook).toBe(p.style.reelLook);
    }
  });
});
