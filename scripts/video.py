#!/usr/bin/env python3
"""Make the studio's 3D promo videos from JSON plans (web/video/plans/*.json), without touching code.

The cheap way to a new video (no code, no plan writing, nothing to look at first):
       python scripts/video.py make RECIPE [--seed N] [--seconds 30] [--set key=words ...] [--out F.mp4] [--music SONG.mp3]
                                                         rolls a plan from a recipe (web/video/recipes/*.json) and
                                                         renders it; every seed is another cut of the same idea
       python scripts/video.py new RECIPE [--seed N] ... [--out F.json]   only writes the plan and prints its storyboard
       python scripts/video.py shots [WORD]              every shot with what it shows and its sample text (no browser)
       python scripts/video.py options                   style options (tempo, colours, camera, text, detail): per shot,
                                                         per video ("style": {...}) or as --style NAME=VALUE on make/render/try
A new shot (when no existing one fits), cheap too:
       python scripts/video.py api                       the director's building blocks, one line each (no code reading)
       python scripts/video.py newshot NAME --like SHOT  copies a similar shot in web/video/director.ts under NAME
       python scripts/video.py try SHOT [--who a] [--piece rook] [--text "..."] [--seconds 2] [--frames 4] [--out F.jpg]
                                                         paints a few frames and reports them as text: brightness, how
                                                         much is drawn, motion, a coarse picture in characters, errors
A recipe is a plan with "beats" in place of "shots": a beat is one shot, or {"pick": [shots], "take": 2 or [2, 3]} for
that many of the options, kept in the order listed. In a beat's shot, "text" may be a list of story versions (one
version is used for the whole video, so the lines belong together), "piece" a list (one is chosen), "seconds" a
[from, to] range, "who": "alt" alternates a, b and {name} is filled from the recipe's "words" or --set name=... (a word
given as a list is rolled once per video: the same piece in every shot); "seconds" at the top (or --seconds) stretches
the whole video to that length. Every beat names its "act" (hook, build, peak, end, in that order): `flow` checks it.

Usage: python scripts/video.py list                      plans with length, shots and cut times
       python scripts/video.py check PLAN                checks a plan: known shots, lengths, total
The storyboard ends with a "warning:" line for every house rule of a viral video the plan breaks (hook in the first
shot, pace, length, no emojis, endgameking.com in the last shot); the rules are in docs/viral-video-regeln.md.
       python scripts/video.py sheet PLAN [--out F.jpg]  contact sheet: start, middle and end of every shot
       python scripts/video.py render PLAN [--out F.mp4] [--music SONG.mp3] [--drone] [--workers 4]
                                                         [--from S] [--to S] [--fps 30]
       python scripts/video.py --selftest
PLAN is a plan's name ("graveyard") or a path to a .json file. A plan is
  {"grain": true, "drone": true, "shots": [{"shot": "graveyard", "text": "king; Here lies; your rating", "seconds": 3.4}, ...]}
where "shot" is a studio motion style (gallery 3D worlds, story cards, screen effects ...) or "lasers"/"shield", and
"offset" (seconds) starts a shot later in its animation. `list` prints every shot name.
--cues SONG.song.json (from scripts/song.py SONG --lyrics TEXT) puts the cuts on the beat and starts every shot with
"sing": "up" on the beat where that word is sung.
--music lays a song under the video (cut to length, faded in and out, loudness for TikTok); --drone (or "drone": true in
the plan) adds a dark synth drone with a hit on every cut. Both together mix the drone quieter under the song.
Needs Node with Playwright and ffmpeg. Starts the web dev server itself when none answers at --base.
"""

import argparse
import base64
import json
import math
import os
import random
import re
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "web"
PLANS = WEB / "video" / "plans"
RECIPES = WEB / "video" / "recipes"
NPX = "npx.cmd" if os.name == "nt" else "npx"
SIZE = (1080, 1920)

# Runs in Node; VIDEO names the settings file (a plan with pictures is too big for a variable). Each worker page paints every n-th frame.
JS = r"""
const { chromium } = require('playwright');
const fs = require('fs');
const cfg = JSON.parse(fs.readFileSync(process.env.VIDEO, 'utf8'));
(async () => {
  const browser = await chromium.launch();
  if (cfg.beats) {
    const page = await browser.newPage();
    await page.goto(cfg.base + 'video/index.html');
    await page.waitForFunction('window.videoReady', null, { timeout: 120000 });
    console.log(JSON.stringify(await page.evaluate(([b, r]) => window.beats(b, r), [cfg.song, cfg.rate])));
    return browser.close();
  }
  if (cfg.names) {
    const page = await browser.newPage();
    await page.goto(cfg.base + 'video/index.html');
    await page.waitForFunction('window.videoReady', null, { timeout: 120000 });
    console.log(JSON.stringify(await page.evaluate(() => window.shotNames())));
    return browser.close();
  }
  let done = 0;
  await Promise.all(Array.from({ length: cfg.workers }, async (_, w) => {
    const page = await browser.newPage({ viewport: { width: 300, height: 300 } });
    page.on('pageerror', (e) => console.error('page error: ' + e.message));
    await page.goto(cfg.base + 'video/index.html');
    await page.waitForFunction('window.videoReady', null, { timeout: 120000 });
    await page.evaluate((plan) => window.prepare(plan), cfg.plan);
    const plan = { ...cfg.plan, pictures: undefined };
    for (let i = w; i < cfg.times.length; i += cfg.workers) {
      const url = await page.evaluate(([plan, t]) => window.frame(plan, t), [plan, cfg.times[i]]);
      fs.writeFileSync(`${cfg.dir}/f${String(i).padStart(5, '0')}.jpg`, Buffer.from(url.slice(url.indexOf(',') + 1), 'base64'));
      if (cfg.stats) fs.writeFileSync(`${cfg.dir}/f${String(i).padStart(5, '0')}.json`, JSON.stringify(await page.evaluate(() => window.stats())));
      if (++done % 60 === 0) process.stderr.write(`  ${done}/${cfg.times.length} frames\n`);
    }
  }));
  await browser.close();
})().catch((e) => { console.error(String(e)); process.exit(1); });
"""


# ---------------------------------------------------------------- plans (pure, checked by --selftest)


def load_plan(name: str) -> dict:
    path = Path(name) if name.endswith(".json") else PLANS / f"{name}.json"
    if not path.exists():
        sys.exit(f"No plan {path}. Plans: {', '.join(p.stem for p in sorted(PLANS.glob('*.json')))}")
    return json.loads(path.read_text(encoding="utf-8"))


# Board events of web/video/boardfx.ts (selftest checks the names are there).
BOARD = ("break", "fall", "quake", "tilt", "pulse", "fold", "crack", "rise", "flip", "drain")
# Style options of a shot, or of a whole video in the plan's "style" (the same list as PlanShot in web/video/director.ts):
# a (from, to) range for numbers, "colour" for "#rrggbb", "colours" for two of them.
STYLE: dict[str, tuple] = {
    "speed": ((0.25, 4), "tempo: 2 plays the animation twice as fast"),
    "shake": ((0, 3), "camera shake: 0 = still, 1 = as built"),
    "tint": ("colour", "a colour wash over the picture"),
    "textColor": ("colour", "colour of the big text line"),
    "textSize": ((0.4, 2), "text size, 1 = as built"),
    "textY": ((-0.45, 0.45), "moves the text down the picture (share of its height), negative = up"),
    "accent": ("colour", "library shots: colour of the light effects and the small text line"),
    "floor": ("colours", "library shots: the two colours of the board, e.g. floor=#ffffff,#202020"),
    "heroColor": ("colour", "library shots: colour of the hero's side (default white)"),
    "rivalColor": ("colour", "library shots: colour of the other side (default black)"),
    "zoom": ((0.5, 2.5), "library shots: camera zoom, 1.5 = closer"),
    "tilt": ((-15, 15), "library shots: slanted horizon in degrees"),
    "detail": ((0, 2), "library shots: shadows, light on the board, dust and backdrop life: 0 = bare, 1 = default, 2 = dense"),
    "count": ((1, 400), "library shots: how many pieces the crowd has"),
    "board": ("board", "a board event: " + ", ".join(BOARD) + " (web/video/boardfx.ts); timed by \"beat\", set by --on-beats"),
    "boardAt": ((0, 20), "seconds into the shot the board event starts"),
    "cam": ("cams", "camera hits and hard transitions, several with spaces, e.g. cam=\"crash shake\" (see the list below)"),
    "trail": (["fire", "lightning", "ice", "aura", "smoke", "sparks", "laser", "shock", "void", "gold", "all"],
              "element effects on the moving hero, several with spaces, \"all\" = on every moving piece, e.g. trail=\"fire all\" (see the list below)"),
}
COLOUR = re.compile(r"#[0-9a-fA-F]{6}")
CAMFX = WEB / "video" / "camfx.ts"


def cams() -> dict[str, str]:
    """Every camera effect of web/video/camfx.ts with what it does."""
    return dict(re.findall(r'^  (\w+): \[\s*"([^"]+)"', CAMFX.read_text(encoding="utf-8"), re.M))


def style_errors(opts: dict, where: str) -> list[str]:
    errs = []
    for key, v in opts.items():
        kind = STYLE.get(key, (None,))[0]
        if isinstance(kind, tuple) and not (isinstance(v, (int, float)) and not isinstance(v, bool) and kind[0] <= v <= kind[1]):
            errs.append(f"{where}: \"{key}\" must be a number from {kind[0]} to {kind[1]}")
        elif isinstance(kind, list) and not (isinstance(v, str) and v.split() and set(v.split()) <= set(kind) and set(v.split()) != {"all"}):
            errs.append(f"{where}: \"{key}\" must be words from: {', '.join(kind)}")
        elif kind == "colour" and not (isinstance(v, str) and COLOUR.fullmatch(v)):
            errs.append(f"{where}: \"{key}\" must be a colour like \"#ff8800\"")
        elif kind == "board" and v not in BOARD:
            errs.append(f"{where}: \"{key}\" must be one of: {', '.join(BOARD)}")
        elif kind == "colours" and not (isinstance(v, list) and len(v) == 2 and all(isinstance(c, str) and COLOUR.fullmatch(c) for c in v)):
            errs.append(f"{where}: \"{key}\" must be two colours like [\"#ffffff\", \"#202020\"]")
        elif kind == "cams" and not (isinstance(v, str) and v.split() and set(v.split()) <= set(cams())):
            errs.append(f"{where}: \"{key}\" must be camera effects from: {', '.join(cams())}")
    return errs


def parse_style(pairs: list[str]) -> dict:
    """--style key=value pairs as plan values: numbers as numbers, "a,b" as a list; unknown keys are refused."""
    out: dict = {}
    for pair in pairs:
        key, eq, v = pair.partition("=")
        if not eq or key not in STYLE:
            sys.exit(f"--style {pair}: use NAME=VALUE with one of: {', '.join(STYLE)} (see `video.py options`)")
        kind = STYLE[key][0]
        try:
            out[key] = float(v) if isinstance(kind, tuple) else v.split(",") if kind == "colours" else v
        except ValueError:
            sys.exit(f"--style {pair}: {key} needs a number")
    bad = style_errors(out, "--style")
    if bad:
        sys.exit("\n".join(bad))
    return out


def plan_errors(plan: dict, names: set[str] | None = None) -> list[str]:
    """What is wrong with a plan (empty when it is fine). Shot names are only checked when `names` is given."""
    shots = plan.get("shots")
    if not isinstance(shots, list) or not shots:
        return ["the plan has no shots"]
    errs = []
    for i, s in enumerate(shots, 1):
        if not isinstance(s, dict) or not isinstance(s.get("shot"), str):
            errs.append(f"shot {i}: needs a \"shot\" name")
            continue
        if names is not None and s["shot"] not in names:
            errs.append(f"shot {i}: unknown shot \"{s['shot']}\"")
        secs = s.get("seconds")
        if not isinstance(secs, (int, float)) or not 0.3 <= secs <= 20:
            errs.append(f"shot {i}: \"seconds\" must be a number from 0.3 to 20")
        if not isinstance(s.get("text", ""), str):
            errs.append(f"shot {i}: \"text\" must be text")
        errs += style_errors(s, f"shot {i}")
        if "mate" in s and s["mate"] not in mates():
            errs.append(f"shot {i}: \"mate\" must be one of: {', '.join(mates())}")
    if not isinstance(plan.get("style", {}), dict) or set(plan.get("style", {})) - set(STYLE) - {"look", "who", "piece", "hero", "beat", "enter", "promote", "mate"}:
        errs.append(f"\"style\" may only hold: look, who, piece, hero, beat, enter, promote, mate, {', '.join(STYLE)}")
    else:
        errs += style_errors(plan.get("style", {}), "style")
    pics = plan.get("pictures", {})
    for who, p in pics.items() if isinstance(pics, dict) else [("", None)]:
        eyes = p.get("eyes") if isinstance(p, dict) else None
        if not (isinstance(p, dict) and isinstance(p.get("file"), str) and isinstance(eyes, list) and len(eyes) == 2 and all(isinstance(e, list) and len(e) == 2 for e in eyes)):
            errs.append(f"picture \"{who}\": needs \"file\" and \"eyes\" [[x, y], [x, y]]")
    return errs


def inline_pictures(plan: dict, folder: Path) -> None:
    """Puts each picture file (next to the plan) into the plan as a data URL, so the page needs no file access."""
    for who, p in plan.get("pictures", {}).items():
        path = folder / p["file"]
        if not path.is_file():
            sys.exit(f"picture \"{who}\": no file {path}")
        kind = "jpeg" if path.suffix.lower() in (".jpg", ".jpeg") else path.suffix.lower().lstrip(".")
        p["src"] = f"data:image/{kind};base64,{base64.b64encode(path.read_bytes()).decode()}"


def build(recipe: dict, seed: int = 0, seconds: float | None = None, words: dict | None = None) -> dict:
    """Rolls a plan from a recipe; the same seed always gives the same plan."""
    rng = random.Random(seed)
    # a word with a list is rolled once, so the same cast plays every shot
    words = {k: rng.choice(v) if isinstance(v, list) else v for k, v in {**recipe.get("words", {}), **(words or {})}.items()}
    line = rng.randrange(2)  # one story version for the whole video: text lists are parallel versions of the same story
    shots = []
    for beat in recipe["beats"]:
        opts = beat.get("pick", [beat])
        take = beat.get("take", 1)
        n = rng.randint(*take) if isinstance(take, list) else take
        # picked options keep the order the recipe lists them in (its build-up), repeats cycle through them
        chosen = sorted(rng.sample(range(len(opts)), min(n, len(opts))))
        for i in range(n):
            s = dict(opts[chosen[i % len(chosen)]])
            if "act" in beat:
                s["act"] = beat["act"]
            if isinstance(s.get("text"), list):
                s["text"] = s["text"][line % len(s["text"])]
            for key in ("piece", "hero", "look", "fx", "enter", "promote", "mate"):
                if isinstance(s.get(key), list):
                    s[key] = rng.choice(s[key])
            for key, v in s.items():
                if isinstance(v, str):
                    s[key] = v.format_map(words)
                    # a style number filled from a word ("speed": "{speed}", --set speed=1.5)
                    if key in ("beat", "count") or isinstance(STYLE.get(key, (None,))[0], tuple):
                        s[key] = float(s[key])
            if s.get("who") == "alt":
                s["who"] = "ab"[i % 2]
            if isinstance(s["seconds"], list):
                s["seconds"] = rng.uniform(*s["seconds"])
            shots.append(s)
    k = (seconds or recipe.get("seconds") or 0) / sum(s["seconds"] for s in shots) or 1
    for s in shots:
        s["seconds"] = max(0.4, round(s["seconds"] * k, 1))
    return {**{key: v for key, v in recipe.items() if key not in ("beats", "words", "seconds")}, "shots": shots}


ACTS = ("hook", "build", "peak", "end")
BRIDGES = {"rewind": "shatter", "hush": None}  # a bridge shot and the shot it must follow (None: any)


def flow(recipe: dict) -> list[str]:
    """Why a recipe's scenes would not hang together: its acts must run hook, build, peak, end, every text list must
    hold the same number of story versions, a bridge must follow its shot and one world (look) must run through."""
    errs, last = [], -1
    acts = [b.get("act") for b in recipe["beats"]]
    if any(a not in ACTS for a in acts):
        return [f"every beat needs \"act\": one of {', '.join(ACTS)}"]
    for i, a in enumerate(acts, 1):
        if ACTS.index(a) < last:
            errs.append(f"beat {i}: act {a} after {ACTS[last]}")
        last = max(last, ACTS.index(a))
    if len(acts) > 1 and (acts[0] != "hook" or acts[-1] != "end" or "peak" not in acts):  # one continuous scene carries its own arc
        errs.append("acts must start with hook, have a peak and close with end")
    shots = [s for b in recipe["beats"] for s in b.get("pick", [b])]
    versions = {len(s["text"]) for s in shots if isinstance(s.get("text"), list)}
    if len(versions) > 1:
        errs.append(f"text lists hold different numbers of story versions: {sorted(versions)}")
    looks = {str(s.get("look")) for s in shots if s.get("look")}
    if len(looks) > 1:
        errs.append(f"the world changes between shots: {', '.join(sorted(looks))}")
    if looks and "look" not in recipe:
        errs += [f"{s['shot']} has no look: the world changes there" for s in shots if not s.get("look")]
    flat = [s["shot"] for s in shots]
    for i, name in enumerate(flat):
        if BRIDGES.get(name) and (not i or flat[i - 1] != BRIDGES[name]):
            errs.append(f"{name} must follow {BRIDGES[name]}")
    return errs


def rule_warnings(plan: dict) -> list[str]:
    """Where a plan breaks the house rules for a viral video (docs/viral-video-regeln.md). Warnings, never errors."""
    shots = plan["shots"]
    first, total = shots[0], sum(s["seconds"] for s in shots)
    out = []
    if not first.get("text") or first["seconds"] > 3:
        out.append("rule 1 (hook): the first shot needs a caption from frame 0 and at most 3 s")
    if total > 35:
        out.append(f"rule 3 (length): {total:.0f} s is over 35 s")
    out += [f"rule 2 (pace): shot {i} holds {s['seconds']} s, over 5 s" for i, s in enumerate(shots, 1) if s["seconds"] > 5]
    if any(ord(c) >= 0x2600 for s in shots for c in s.get("text", "")):
        out.append("rule 5 (text): no emojis or symbols in video text")
    if "endgameking.com" not in shots[-1].get("text", ""):
        out.append("rule 6 (address): the last shot must show endgameking.com")
    return out


def story(plan: dict) -> str:
    """The plan as text, one line per shot: enough to judge a video without looking at pictures."""
    t, lines = 0.0, []
    for s in plan["shots"]:
        extra = " ".join([str(s[k]) for k in ("who", "piece", "hero", "look", "enter", "promote", "mate", "fx", "text") if s.get(k)] + [f"{k}={s[k]}" for k in STYLE if k in s])
        lines.append(f"{t:5.1f} s  {s['seconds']:4.1f}  {(s['act'] + ' ' * 6)[:6] if s.get('act') else ''}{s['shot']:11} {extra}".rstrip())
        t += s["seconds"]
    return "\n".join(lines + [f"{t:5.1f} s  end"] + [f"warning: {w}" for w in rule_warnings(plan)])


def catalogue() -> dict[str, str]:
    """Every shot with what it shows, read from the sources (the style table and the comments over the director's shots)."""
    out = {}
    # shortcut: reads the two files by their line shape, a renamed helper there needs this pattern updated (selftest notices)
    for name, fn, _, b, c, d in re.findall(r'^  (\w+): (\w+)\("([^"]*)", "([^"]*)"(?:, "([^"]*)", "([^"]*)")?', (WEB / "src/ui/studio/motion/ids.ts").read_text(encoding="utf-8"), re.M):
        out[name] = f"{c}  [text: {d}]" if fn == "m" else b
    for src in sorted((WEB / "video").glob("*.ts")):
        for doc, name in re.findall(r"^ {2,4}// (.*)\n {2,4}(\w+): \(age", src.read_text(encoding="utf-8"), re.M):
            out[name] = doc
    out.update({f"kingfall mate={name}": doc for name, doc in mates().items()})
    return out


def mates() -> dict[str, str]:
    """The ways the king falls in shot "kingfall", with what each shows (the comment over each in web/video/mates.ts)."""
    return dict((name, doc) for doc, name in re.findall(r"^  // (.*)\n  (\w+): \(k, s\)", MATES.read_text(encoding="utf-8"), re.M))


DIRECTOR = WEB / "video" / "director.ts"
MATES = WEB / "video" / "mates.ts"
SHADES = " .:-=+*#%@"


def api(src: str) -> list[str]:
    """The director's helpers with their parameters and the comment above them, one line each."""
    out = []
    for doc, name, params in re.findall(r"(?:^(?:/\*\*|//) ?(.*?)(?: \*/)?\n)?^(?:export )?(?:async )?function (\w+)\((.*?)\)", src, re.M):
        out.append(f"{name}({params})" + (f"  {doc}" if doc else ""))
    for name, params in re.findall(r"^const (\w+) = \((.*?)\)(?:: \w+)? =>", src, re.M):
        out.append(f"{name}({params})")
    for names, src_file in re.findall(r"^import \{ (.*?) \} from \"(.*?)\";", src, re.M):
        out.append(f"from {src_file}: {names}")
    p3 = re.search(r"^(?:export )?interface P3 \{(.*?)^\}", src, re.M | re.S)
    if p3:
        out.append("P3 (a piece for pieces()): " + ", ".join(re.findall(r"^  (\w+\??):", p3.group(1), re.M)))
    return out


def copy_shot(src: str, name: str, like: str) -> str:
    """The director with shot `like` copied under `name` at the end of SHOTS, marked for its new comment."""
    if re.search(rf"^  {name}: \(", src, re.M):
        sys.exit(f"There is already a shot {name}")
    m = re.search(rf"^  // [^\n]*\n  {like}: \(.*?\n  }},\n", src, re.M | re.S)
    if not m:
        sys.exit(f"No shot {like} in {DIRECTOR.name}; see `video.py shots`")
    block = m.group(0).split("\n", 1)[1].replace(f"  {like}: (", f"  {name}: (", 1)
    end = src.index("\n};\n", m.end() - 1)
    return src[:end] + f"\n  // TODO {name}: what it shows (copied from {like})\n" + block.rstrip("\n") + src[end:]


def report(frames: list[tuple[float, list[int]]], w: int = 18, h: int = 32) -> list[str]:
    """Text instead of pictures: per frame brightness, drawn share, motion since the last frame, and a character picture."""
    lines, prev, warn = [], None, []
    for t, g in frames:
        mean = sum(g) / len(g) / 2.55
        lit = sum(v > 40 for v in g) / len(g) * 100
        move = sum(abs(a - b) for a, b in zip(g, prev, strict=True)) / len(g) / 2.55 if prev else 0
        lines.append(f"{t:5.2f} s  bright {mean:3.0f}%  drawn {lit:3.0f}%  motion {move:3.0f}%")
        # Two pixel rows per text row: characters are about twice as tall as wide.
        for r in range(0, h, 2):
            lines.append("    |" + "".join(SHADES[min(9, (g[r * w + x] + g[(r + 1) * w + x]) * 10 // 512)] for x in range(w)) + "|")
        if lit < 1:
            warn.append(f"{t:.2f} s is black")
        elif mean > 85:
            warn.append(f"{t:.2f} s is almost white")
        if prev and move < 0.5:
            warn.append(f"{t:.2f} s barely moves")
        prev = g
    return lines + [("warning: " + w_) for w_ in warn] + ([] if warn else ["no warnings"])


def cuts(plan: dict) -> list[float]:
    """Seconds where each shot ends; the last one is the video's length."""
    out, t = [], 0.0
    for s in plan["shots"]:
        t = round(t + s["seconds"], 3)
        out.append(t)
    return out


def frame_times(length: float, fps: int, start: float = 0, end: float | None = None) -> list[float]:
    end = length if end is None else min(end, length)
    n = max(0, round((end - start) * fps))
    return [round(start + i / fps, 4) for i in range(n)]


def sheet_times(plan: dict) -> list[float]:
    """Start (just after the cut's punch), middle and end of every shot."""
    out, t = [], 0.0
    for s in plan["shots"]:
        d = s["seconds"]
        out += [t + min(0.35, d / 4), t + d / 2, t + d - 0.05]
        t += d
    return [round(x, 3) for x in out]


def drone_expr(cut_times: list[float]) -> str:
    """ffmpeg aevalsrc expression: a low detuned drone that breathes, plus a sub hit and a noise crack on every cut."""
    ex = (
        "0.22*sin(2*PI*55*t)*(0.6+0.4*sin(2*PI*0.13*t))+0.12*sin(2*PI*58.2*t)"
        "+0.06*sin(2*PI*82.4*t)*(0.5+0.5*sin(2*PI*0.31*t))+0.03*sin(2*PI*311*t)*(0.5+0.5*sin(2*PI*0.07*t))"
    )
    for c in [0.0, *cut_times]:
        ex += f"+0.55*gt(t\\,{c})*exp(-4*(t-{c}))*sin(2*PI*44*(t-{c}))+0.1*gt(t\\,{c})*exp(-9*(t-{c}))*(random(1)-0.5)"
    return ex


def audio_args(length: float, music: str | None, drone: bool, cut_times: list[float], first_input: int = 1, music_start: float = 0) -> list[str]:
    """ffmpeg inputs and filter for the sound track (empty = silent video). The song starts at `music_start` seconds."""
    if not music and not drone:
        return []
    args, parts, labels = [], [], []
    k = first_input
    if music:
        args += ["-ss", str(music_start), "-i", music] if music_start else ["-i", music]
        fade = max(0.0, length - 1.5)
        parts.append(f"[{k}:a]atrim=0:{length},asetpts=PTS-STARTPTS,afade=t=in:d=0.3,afade=t=out:st={fade}:d=1.5[m]")
        labels.append("[m]")
        k += 1
    if drone:
        args += ["-f", "lavfi", "-t", str(length), "-i", f"aevalsrc={drone_expr(cut_times)}:s=44100"]
        parts.append(f"[{k}:a]afade=t=in:d=0.4,volume={0.45 if music else 1}[d]")
        labels.append("[d]")
    mix = f"{''.join(labels)}amix=inputs={len(labels)}:normalize=0" if len(labels) > 1 else f"{labels[0]}anull"
    parts.append(f"{mix},loudnorm=I=-14:TP=-1.5,aresample=44100[a]")
    return args + ["-filter_complex", ";".join(parts), "-map", "0:v", "-map", "[a]", "-c:a", "aac", "-b:a", "192k"]


RATE = 22050


def on_beats(plan: dict, beat_map: dict, song_at: float | None = None, pins: dict | None = None) -> tuple[dict, float]:
    """Puts every cut of the plan on a beat of the song. Shots keep their order and get whole beats (at least one each).
    The video starts on the first beat at or after `song_at` seconds of the song; returns the plan and that song second.
    `pins` {shot index: song second} makes those shots start on the beat nearest that second (a sung word); the shots
    between pins are stretched or squeezed to fit. Without song_at, the first pinned shot decides where the song starts."""
    beat = 60 / beat_map["bpm"]
    pins = pins or {}
    natural = [0.0]
    for s in plan["shots"]:
        natural.append(natural[-1] + s["seconds"])
    if song_at is None:
        i0 = min(pins, default=None)
        song_at = 0 if i0 is None else max(0, beat_map["first"] + math.floor((pins[i0] - natural[i0] - beat_map["first"]) / beat + 0.5) * beat)
    k0 = max(0, math.ceil((song_at - beat_map["first"]) / beat - 1e-9))
    start = beat_map["first"] + k0 * beat
    anchors = sorted({0: 0.0, **{i: pins[i] - start for i in pins}}.items())

    def moved(i: int) -> float:
        """Where shot boundary i goes in video seconds: between anchors on a straight line, after the last one shifted."""
        (ia, ya), (ib, yb) = next(((a, b) for a, b in zip(anchors, anchors[1:], strict=False) if a[0] <= i <= b[0]), (anchors[-1], (None, None)))
        if ib is None or natural[ib] == natural[ia]:
            return ya + natural[i] - natural[ia]
        return ya + (natural[i] - natural[ia]) * (yb - ya) / (natural[ib] - natural[ia])

    beats, prev = [0], 0
    for i in range(1, len(natural)):
        prev = max(prev + 1, round(moved(i) / beat))
        beats.append(prev)
    # camera effects and board events hit on every beat of the song unless the shot sets its own beat
    cam = "cam" in plan.get("style", {})
    out = {**plan, "shots": [{**s, "seconds": round((b - a) * beat, 3), **({"beat": round(beat, 4)} if (cam or "cam" in s or s.get("board")) and "beat" not in s else {})}
                             for s, a, b in zip(plan["shots"], beats, beats[1:], strict=False)]}
    return out, round(start, 3)


def sung_at(lines: list[dict], sing: str, after: float = -1) -> float | None:
    """Song second of the first time `sing` (a word or words, from a cue file of scripts/song.py) is sung after `after`."""
    want = re.findall(r"[\w']+", sing.lower())
    for ln in lines:
        words = [(w["t"], re.sub(r"[^\w']", "", w["w"].lower())) for w in ln.get("words", []) if w.get("t") is not None]
        for j in range(len(words) - len(want) + 1):
            if [w for _, w in words[j:j + len(want)]] == want and words[j][0] > after:
                return words[j][0]
    return None


def selftest() -> None:
    # the film look: its default world exists and the two recipes that moved into it name it
    assert re.search(r"^  hall: \{", (WEB / "video" / "director.ts").read_text(encoding="utf-8"), re.M) and all('"hall"' in (WEB / "video" / "recipes" / f"{r}.json").read_text(encoding="utf-8") for r in ("classic", "kingfall"))
    plan = {"shots": [{"shot": "graveyard", "text": "x", "seconds": 2}, {"shot": "kingsign", "seconds": 1.5}]}
    assert plan_errors(plan, {"graveyard", "kingsign"}) == []
    assert plan_errors(plan, {"graveyard"}) == ['shot 2: unknown shot "kingsign"']
    assert plan_errors({"shots": [{"shot": "a", "seconds": 0}]}) == ['shot 1: "seconds" must be a number from 0.3 to 20']
    assert plan_errors({}) == ["the plan has no shots"]
    styled = {"style": {"speed": 1.5, "tint": "#ff8800", "floor": ["#ffffff", "#202020"], "look": "ice"}, "shots": [{"shot": "a", "seconds": 1, "zoom": 1.4, "heroColor": "#ffd76a"}]}
    assert plan_errors(styled) == []
    assert plan_errors({"style": {"speed": 9, "wobble": 1}, "shots": [{"shot": "a", "seconds": 1, "tint": "red", "floor": ["#fff"]}]}) == [
        'shot 1: "tint" must be a colour like "#ff8800"', 'shot 1: "floor" must be two colours like ["#ffffff", "#202020"]', f'"style" may only hold: look, who, piece, hero, beat, enter, promote, mate, {", ".join(STYLE)}']
    assert plan_errors({"style": {"speed": 9}, "shots": [{"shot": "a", "seconds": 1}]}) == ['style: "speed" must be a number from 0.25 to 4']
    assert parse_style(["speed=1.5", "floor=#ffffff,#202020", "accent=#ff00aa"]) == {"speed": 1.5, "floor": ["#ffffff", "#202020"], "accent": "#ff00aa"}
    assert plan_errors({"shots": [{"shot": "a", "seconds": 1, "trail": "fire all"}]}) == []
    assert plan_errors({"shots": [{"shot": "a", "seconds": 1, "trail": "lava"}]})[0].startswith('shot 1: "trail" must be words from: fire')
    assert plan_errors({"shots": [{"shot": "a", "seconds": 1, "trail": "all"}]}) != []
    src_el = (DIRECTOR.parent / "elements.ts").read_text(encoding="utf-8")
    assert re.findall(r"^  (\w+): \{\n    doc:", src_el, re.M) == STYLE["trail"][0][:-1], "trail words and ELEMENTS in elements.ts must match"
    assert len(mates()) >= 6 and "glass" in mates()
    assert plan_errors({"style": {"mate": "ash"}, "shots": [{"shot": "kingfall", "seconds": 2, "mate": "glass"}]}) == []
    assert plan_errors({"shots": [{"shot": "kingfall", "seconds": 2, "mate": "boom"}]}) == [f'shot 1: "mate" must be one of: {", ".join(mates())}']
    src_ts = DIRECTOR.read_text(encoding="utf-8")
    assert all(f"  {k}?: " in src_ts for k in STYLE), "STYLE and PlanShot in director.ts must name the same options"
    board_ts = (ROOT / "web/video/boardfx.ts").read_text(encoding="utf-8")
    assert all(f"\n  {b}: {{" in board_ts for b in BOARD), "BOARD must name the events of web/video/boardfx.ts"
    assert style_errors({"board": "quake", "boardAt": 1}, "s") == [] and style_errors({"board": "wobble"}, "s")
    assert on_beats({"shots": [{"shot": "a", "board": "quake", "seconds": 1}]}, {"bpm": 120, "first": 0})[0]["shots"][0]["beat"] == 0.5
    assert len(cams()) >= 8 and plan_errors({"shots": [{"shot": "a", "seconds": 1, "cam": "crash shake"}]}) == []
    assert plan_errors({"style": {"cam": "crash wobble"}, "shots": [{"shot": "a", "seconds": 1}]}) == [f'style: "cam" must be camera effects from: {", ".join(cams())}']
    assert parse_style(["cam=whip ramp"]) == {"cam": "whip ramp"}
    assert [s.get("beat") for s in on_beats({"shots": [{"shot": "a", "seconds": 1, "cam": "flash"}, {"shot": "b", "seconds": 1}, {"shot": "c", "seconds": 1, "cam": "rgb", "beat": 0.2}]}, {"bpm": 120, "first": 0})[0]["shots"]] == [0.5, None, 0.2]
    assert build({"words": {"v": "1.5"}, "style": {"detail": 2}, "beats": [{"shot": "army", "speed": "{v}", "accent": "#ff00aa", "seconds": 1}]}, 1) == {"style": {"detail": 2}, "shots": [{"shot": "army", "speed": 1.5, "accent": "#ff00aa", "seconds": 1}]}
    assert build({"words": {"b": "0.43"}, "beats": [{"shot": "march", "beat": "{b}", "seconds": 1}]}, 1)["shots"][0]["beat"] == 0.43
    assert story({"shots": [{"shot": "army", "seconds": 1, "speed": 1.5}]}).splitlines()[0].endswith("army        speed=1.5")
    assert plan_errors({**plan, "pictures": {"a": {"file": "a.png", "eyes": [[1, 2], [3, 4]]}}}) == []
    assert plan_errors({**plan, "pictures": {"a": {"file": "a.png", "eyes": [[1, 2]]}}}) == ['picture "a": needs "file" and "eyes" [[x, y], [x, y]]']
    with tempfile.TemporaryDirectory() as d:
        (Path(d) / "a.png").write_bytes(b"x")
        pic = {"file": "a.png", "eyes": [[1, 2], [3, 4]]}
        inline_pictures({"pictures": {"a": pic}}, Path(d))
        assert pic["src"] == "data:image/png;base64,eA=="
    assert cuts(plan) == [2, 3.5]
    assert len(frame_times(3.5, 30)) == 105 and frame_times(3.5, 30)[1] == round(1 / 30, 4)
    assert frame_times(3.5, 30, 1, 2) == [round(1 + i / 30, 4) for i in range(30)]
    assert sheet_times(plan) == [0.35, 1.0, 1.95, 2.35, 2.75, 3.45]
    assert drone_expr([2]).count("gt(t") == 4  # two parts per hit, hits at 0 and 2
    assert audio_args(3.5, None, False, [2]) == []
    # 120 BPM from 0.2 s: cuts at 0.7, 1.7 and 2.5 s become beats 1, 3 and 5 (0.5 s each)
    beat_map = {"bpm": 120, "first": 0.2}
    synced, start = on_beats({"shots": [{"shot": "a", "seconds": 0.7}, {"shot": "b", "seconds": 1.0}, {"shot": "c", "seconds": 0.8}]}, beat_map)
    assert [s["seconds"] for s in synced["shots"]] == [0.5, 1.0, 1.0] and start == 0.2
    assert [s["seconds"] for s in on_beats({"shots": [{"shot": "a", "seconds": 0.3}, {"shot": "b", "seconds": 0.3}]}, beat_map)[0]["shots"]] == [0.5, 0.5]
    assert on_beats({"shots": [{"shot": "a", "seconds": 1}]}, beat_map, 0.3)[1] == 0.7
    # a pinned shot starts on the sung word: "up" at song 6.2 s, shot c pinned, natural start 1.7 s -> song starts at 4.7 s
    three = {"shots": [{"shot": "a", "seconds": 0.7}, {"shot": "b", "seconds": 1.0}, {"shot": "c", "seconds": 0.8}]}
    cues = [{"words": [{"w": "go", "t": 5.9}, {"w": "Up,", "t": 6.2}, {"w": "up", "t": 6.7}]}]
    assert sung_at(cues, "up") == 6.2 and sung_at(cues, "up", 6.2) == 6.7 and sung_at(cues, "go up") == 5.9 and sung_at(cues, "down") is None
    pinned, start = on_beats(three, beat_map, None, {2: 6.2})
    assert start == 4.7 and abs(start + sum(s["seconds"] for s in pinned["shots"][:2]) - 6.2) < 1e-9
    pinned, start = on_beats(three, beat_map, 0, {2: 3.7})  # song from 0.2 s: c must start at 3.5 s, a and b stretch to fill
    assert start == 0.2 and [s["seconds"] for s in pinned["shots"]] == [1.5, 2.0, 1.0]
    assert on_beats(three, beat_map, None, {})[0] == on_beats(three, beat_map)[0] == synced
    assert "-ss" in audio_args(3.5, "song.mp3", False, [], music_start=1.25) and "-ss" not in audio_args(3.5, "song.mp3", False, [])
    a = audio_args(3.5, "song.mp3", True, [2])
    assert a[:2] == ["-i", "song.mp3"] and "amix=inputs=2" in a[a.index("-filter_complex") + 1]
    d = audio_args(3.5, None, True, [2])
    assert "anull" in d[d.index("-filter_complex") + 1] and "-i" in d
    for p in sorted(PLANS.glob("*.json")):
        assert plan_errors(json.loads(p.read_text(encoding="utf-8"))) == [], p.name
    names = catalogue()
    assert "text: king; Here lies; your rating" in names["graveyard"] and names["shockwave"].startswith("A flash") and "sacrifice" in names["strike"]
    assert {"walkout", "knockout", "wave", "trophy"} <= set(names)
    assert all("bubbles" in names[n] or "shoal" in names[n] or "seabed" in names[n] for n in ("sink", "lurk", "shoal", "rise")) and "deep: {" in DIRECTOR.read_text(encoding="utf-8")
    rec = {"grain": True, "seconds": 10, "words": {"x": "rook"}, "beats": [
        {"shot": "face", "seconds": 1},
        {"take": [2, 3], "pick": [{"shot": "move", "who": "alt", "piece": ["pawn", "queen"], "seconds": [1, 2]}]},
        {"pick": [{"shot": "hero", "piece": "{x}", "text": "{x} wins", "seconds": 2}]}]}
    made = build(rec, 7)
    assert made == build(rec, 7) and made["grain"] and "beats" not in made and plan_errors(made, set(names)) == []
    assert [s.get("who") for s in made["shots"]][1:3] == ["a", "b"] and made["shots"][-1]["text"] == "rook wins"
    assert abs(cuts(made)[-1] - 10) < 0.5 and abs(cuts(build(rec, 7, 20))[-1] - 20) < 0.5
    assert build(rec, 7, words={"x": "queen"})["shots"][-1]["piece"] == "queen"
    assert build({"words": {"w": "ice"}, "beats": [{"shot": "hero", "look": "{w}", "hero": ["pawn"], "seconds": 1}]}, 1)["shots"][0] == {"shot": "hero", "look": "ice", "hero": "pawn", "seconds": 1}
    # building blocks, shot copy and the text report work on the real director
    src = DIRECTOR.read_text(encoding="utf-8")
    calls = api(src)
    assert any(c.startswith("glow(x: number") for c in calls) and any(c.startswith("giant(who") and "giant" in c for c in calls)
    copied = copy_shot(src, "zzz", "face")
    assert len(copied) - len(src) < len(src) // 10 and copied.count("  zzz: (") == 1 and copied.count("  face: (") == 1 and "// TODO zzz" in copied and copied.rstrip().endswith("videoReady: true });")
    dark, half = [0] * 576, [128] * 576
    rep = report([(0.1, dark), (0.5, half), (0.9, half)])
    assert rep[0].startswith(" 0.10 s  bright   0%") and rep[1] == "    |" + " " * 18 + "|"
    assert "warning: 0.10 s is black" in rep and "warning: 0.90 s barely moves" in rep and "motion  50%" in rep[17]
    assert story(plan).splitlines() == ["  0.0 s   2.0  graveyard   x", "  2.0 s   1.5  kingsign", "  3.5 s  end", "warning: rule 6 (address): the last shot must show endgameking.com"]
    assert rule_warnings({"shots": [{"shot": "a", "text": "You hung your queen", "seconds": 2}, {"shot": "b", "text": "Find it free; endgameking.com", "seconds": 3}]}) == []
    assert [w.split(" (")[0] for w in rule_warnings({"shots": [{"shot": "a", "seconds": 6}, {"shot": "b", "text": "wow \U0001f525", "seconds": 30}]})] == ["rule 1", "rule 3", "rule 2", "rule 2", "rule 5", "rule 6"]
    for p in sorted(RECIPES.glob("*.json")):
        for seed in range(20):
            assert plan_errors(build(json.loads(p.read_text(encoding="utf-8")), seed), set(names)) == [], (p.name, seed)
    for p in sorted(RECIPES.glob("*.json")):
        assert flow(json.loads(p.read_text(encoding="utf-8"))) == [], (p.name, flow(json.loads(p.read_text(encoding="utf-8"))))
    # scenes hang together: picked shots keep the listed order, one story version runs through, a listed word is one cast
    arc = {"words": {"who": ["knight", "queen"]}, "beats": [
        {"act": "hook", "shot": "a", "piece": "{who}", "text": ["x1", "x2"], "seconds": 1},
        {"act": "build", "take": 3, "pick": [{"shot": s, "piece": "{who}", "seconds": 1} for s in "bcde"]},
        {"act": "peak", "shot": "f", "text": ["y1", "y2"], "seconds": 1}, {"act": "end", "shot": "g", "seconds": 1}]}
    assert flow(arc) == []
    for seed in range(12):
        sh = build(arc, seed)["shots"]
        mid = [s["shot"] for s in sh[1:4]]
        assert mid == sorted(mid) and len(set(mid)) == 3 and sh[0]["text"][1] == sh[4]["text"][1]
        assert len({s["piece"] for s in sh[:4]}) == 1 and [s["act"] for s in sh] == ["hook", "build", "build", "build", "peak", "end"]
    assert {build(arc, seed)["shots"][0]["text"] for seed in range(12)} == {"x1", "x2"}
    assert flow({"beats": [{**b, "act": a} for b, a in zip(arc["beats"], ["hook", "peak", "build", "end"], strict=True)]}) == ["beat 3: act build after peak"]
    assert flow({"beats": [{"act": "hook", "shot": "a", "look": "ice", "seconds": 1}, {"act": "peak", "shot": "rewind", "look": "ice", "seconds": 1}, {"act": "end", "shot": "ascend", "seconds": 1}]}) == [
        "ascend has no look: the world changes there", "rewind must follow shatter"]
    assert flow({"beats": [{"shot": "a", "seconds": 1}]}) == ["every beat needs \"act\": one of hook, build, peak, end"]
    assert {"rewind", "hush"} <= set(names)
    print("selftest ok")


# ---------------------------------------------------------------- browser and ffmpeg


def up(base: str) -> bool:
    try:
        urllib.request.urlopen(base + "video/index.html", timeout=2)
        return True
    except OSError:
        return False


def start_server(base: str) -> subprocess.Popen | None:
    """Starts `vite` in web/ when nothing answers at base; returns the process to stop afterwards."""
    if up(base):
        return None
    port = base.rstrip("/").rsplit(":", 1)[-1]
    proc = subprocess.Popen([NPX, "vite", "--port", port, "--strictPort"], cwd=WEB, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for _ in range(60):
        if up(base):
            return proc
        time.sleep(1)
    proc.terminate()
    sys.exit(f"The dev server did not come up at {base}")


def song_beats(song: str, base: str) -> dict:
    """The studio's beat map of a song (its tempo, where every beat falls, its drops)."""
    if not shutil.which("ffmpeg"):
        sys.exit("ffmpeg is missing (https://ffmpeg.org/download.html, or `winget install ffmpeg` on Windows)")
    raw = subprocess.run(["ffmpeg", "-loglevel", "error", "-i", song, "-ac", "1", "-ar", str(RATE), "-f", "s16le", "-"], stdout=subprocess.PIPE)
    if raw.returncode or not raw.stdout:
        sys.exit(f"ffmpeg could not read {song}")
    return json.loads(node({"base": base, "beats": True, "rate": RATE, "song": base64.b64encode(raw.stdout).decode()}))


def node(cfg: dict) -> str:
    with tempfile.TemporaryDirectory(prefix="egk-video-") as d:
        (Path(d) / "cfg.json").write_text(json.dumps(cfg), encoding="utf-8")
        out = subprocess.run(["node", "-e", JS], env={**os.environ, "VIDEO": str(Path(d) / "cfg.json")}, stdout=subprocess.PIPE, text=True, encoding="utf-8")
    if out.returncode:
        sys.exit("Rendering failed (see above). Is Playwright installed for Node?")
    return out.stdout


def paint(base: str, plan: dict, times: list[float], workers: int, stats: bool = False) -> tempfile.TemporaryDirectory:
    tmp = tempfile.TemporaryDirectory(prefix="egk-video-")
    node({"base": base, "plan": plan, "times": times, "workers": workers, "dir": tmp.name, "stats": stats})
    return tmp


def ffmpeg(args: list[str]) -> None:
    if not shutil.which("ffmpeg"):
        sys.exit("ffmpeg is missing (https://ffmpeg.org/download.html, or `winget install ffmpeg` on Windows)")
    out = subprocess.run(["ffmpeg", "-loglevel", "error", "-y", *args])
    if out.returncode:
        sys.exit("ffmpeg failed")


# ---------------------------------------------------------------- commands


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("command", nargs="?", choices=["make", "new", "shots", "options", "api", "newshot", "try", "list", "check", "sheet", "render"])
    ap.add_argument("plan", nargs="?")
    ap.add_argument("--out")
    ap.add_argument("--music", help="song under the video (mp3, wav, m4a ...)")
    ap.add_argument("--drone", action="store_true", help="dark drone with hits on the cuts")
    ap.add_argument("--on-beats", action="store_true", help="with --music: every cut lands on a beat of the song")
    ap.add_argument("--song-at", type=float, metavar="S", help="with --on-beats: the video starts at this song second or later")
    ap.add_argument("--cues", metavar="F.json", help="with --music: cue file of scripts/song.py; implies --on-beats, shots with \"sing\": \"up\" start on that word")
    ap.add_argument("--workers", type=int, default=max(1, min(4, (os.cpu_count() or 2) - 1)))
    ap.add_argument("--fps", type=int, default=30)
    ap.add_argument("--from", dest="start", type=float, default=0, help="render only from this second (preview)")
    ap.add_argument("--to", dest="end", type=float, help="render only up to this second (preview)")
    ap.add_argument("--base", default="http://localhost:5174/")
    ap.add_argument("--seed", type=int, default=0, help="make/new: which cut of the recipe")
    ap.add_argument("--seconds", type=float, help="make/new: length of the video")
    ap.add_argument("--set", action="append", default=[], metavar="NAME=WORDS", help="make/new: fills {NAME} in the recipe")
    ap.add_argument("--style", action="append", default=[], metavar="NAME=VALUE", help="make/new/render/sheet/try: a style option for every shot that sets none itself (see `video.py options`)")
    ap.add_argument("--like", help="newshot: the shot to copy")
    ap.add_argument("--who", help="try: a or b")
    ap.add_argument("--piece", help="try: the piece (rook, queen ...)")
    ap.add_argument("--hero", help="try: the second piece of a library shot")
    ap.add_argument("--look", help="try: the world of a library shot (hall, night, dusk, ice, fire, neon, mono, space, xmas, jungle, retro, deep, stadium)")
    ap.add_argument("--count", type=int, help="try: how many pieces a library shot's crowd has")
    ap.add_argument("--mate", help="try: how the king falls in shot kingfall (see `video.py shots mate`)")
    ap.add_argument("--text", help="try: the shot's text")
    ap.add_argument("--enter", help="try: variant of shot enter (meteor, inferno, smoke, teleport, lightning, rift, assemble, titan)")
    ap.add_argument("--promote", help="try: variant of shot promote (pillar, burst, spin, forge, ascend, titan)")
    ap.add_argument("--frames", type=int, default=4, help="try: how many frames to report")
    ap.add_argument("--selftest", action="store_true")
    args = ap.parse_args()
    if args.selftest:
        selftest()
        return 0
    if not args.command:
        ap.print_help()
        return 1

    if args.command == "api":
        print("\n".join(api(DIRECTOR.read_text(encoding="utf-8"))))
        print("\nShots are (age, life, text, shot) => void, painted around (0, 0) = the picture's middle, W x H = 1080 x 1920. "
              "See an existing shot with `video.py shots` and copy it with `newshot`.")
        return 0

    if args.command == "newshot":
        if not (args.plan and args.like and re.fullmatch(r"[a-z][a-z0-9]*", args.plan)):
            sys.exit("Usage: video.py newshot NAME --like SHOT (NAME in lower case letters and digits)")
        DIRECTOR.write_text(copy_shot(DIRECTOR.read_text(encoding="utf-8"), args.plan, args.like), encoding="utf-8")
        print(f"{args.plan} is a copy of {args.like} at the end of SHOTS in {DIRECTOR.relative_to(ROOT)}: change it there, then `video.py try {args.plan}`.")
        return 0

    if args.command == "try":
        if not args.plan:
            sys.exit("Which shot? See `video.py shots`.")
        secs = args.seconds or 2.0
        shot = {"shot": args.plan, "seconds": secs, **parse_style(args.style), **{k: v for k, v in (("who", args.who), ("piece", args.piece), ("hero", args.hero), ("look", args.look), ("count", args.count), ("text", args.text), ("enter", args.enter), ("promote", args.promote), ("mate", args.mate)) if v}}
        n = max(1, args.frames)
        times = [round(0.1 + i * (secs - 0.15) / max(1, n - 1), 3) for i in range(n)]
        server = start_server(args.base)
        try:
            bad = plan_errors({"shots": [shot]}, set(json.loads(node({"base": args.base, "names": True}))))
            if bad:
                sys.exit("\n".join(bad))
            tmp = paint(args.base, {"shots": [shot]}, times, min(args.workers, n), stats=True)
            frames = [(t, json.loads(Path(f"{tmp.name}/f{i:05d}.json").read_text())) for i, t in enumerate(times)]
            print("\n".join(report(frames)))
            if args.out:
                ffmpeg(["-i", f"{tmp.name}/f%05d.jpg", "-vf", f"scale=200:-1,tile={n}x1", "-frames:v", "1", "-q:v", "4", args.out])
                print(args.out)
        finally:
            server and server.terminate()
        return 0

    if args.command == "options":
        print("Style options: per shot in a plan or recipe, for a whole video in its \"style\": {...}, or on the command line as --style NAME=VALUE.")
        for key, (kind, doc) in STYLE.items():
            print(f"{key:11} {f'{kind[0]:g}..{kind[1]:g}' if isinstance(kind, tuple) else 'names' if kind in ('cams', 'board') else 'words' if isinstance(kind, list) else '#rrggbb' if kind == 'colour' else '#rrggbb,#rrggbb':16} {doc}")
        print("Camera effects (cam), on every beat when the shot has \"beat\" (--on-beats fills it in), else once at the cut:")
        for name, doc in cams().items():
            print(f"  {name:9} {doc}")
        print("Element effects (trail), on the hero or with \"all\" on every piece that moves:")
        for name, doc in re.findall(r'^  (\w+): \{\n    doc: "([^"]*)"', (DIRECTOR.parent / "elements.ts").read_text(encoding="utf-8"), re.M):
            print(f"  {name:9} {doc}")
        print("Also per shot: look (the world, in recipes --set look=...), who (b = black is the hero), piece, hero, text, seconds, offset, enter / promote (variant of the shots enter and promote, see `video.py shots enter`), mate (how shot kingfall's king falls, `video.py shots mate`).")
        return 0

    if args.command == "shots":
        for name, doc in catalogue().items():
            if (args.plan or "").lower() in f"{name} {doc}".lower():
                print(f"{name:14} {doc}")
        return 0

    if args.command == "list":
        for p in sorted(RECIPES.glob("*.json")):
            print(f"recipe {p.stem:10} {json.loads(p.read_text(encoding='utf-8')).get('about', '')}")
        for p in sorted(PLANS.glob("*.json")):
            plan = json.loads(p.read_text(encoding="utf-8"))
            c = cuts(plan)
            print(f"{p.stem:14} {c[-1]:5.1f} s  {len(c)} shots  cuts {' '.join(f'{x:g}' for x in c[:-1])}")
            if plan.get("about"):
                print(f"{'':14} {plan['about']}")
        server = start_server(args.base)
        try:
            print("\nShots:", ", ".join(json.loads(node({"base": args.base, "names": True}))))
        finally:
            server and server.terminate()
        return 0

    if not args.plan:
        sys.exit("Which plan or recipe? See `python scripts/video.py list`.")
    if args.command in ("make", "new"):
        path = Path(args.plan) if args.plan.endswith(".json") else RECIPES / f"{args.plan}.json"
        if not path.exists():
            sys.exit(f"No recipe {path}. Recipes: {', '.join(p.stem for p in sorted(RECIPES.glob('*.json')))}")
        recipe = json.loads(path.read_text(encoding="utf-8"))
        for w in flow(recipe):
            print(f"flow: {w}")
        try:
            plan = build(recipe, args.seed, args.seconds, dict(w.split("=", 1) for w in args.set))
        except (KeyError, ValueError) as e:
            sys.exit(f"Recipe {path.name}: {e!r} (a {{name}} without --set name=..., or a --set without =)")
        bad = plan_errors(plan, set(catalogue()))
        if bad:
            sys.exit("\n".join(bad))
        out = Path(args.out or f"{path.stem}-{args.seed}.mp4")
        folder = path.parent
        # The rolled plan is kept next to the video: change a line there and `render` it instead of rolling again.
        args.plan = str(out.with_suffix(".json"))
        Path(args.plan).write_text(json.dumps(plan, indent=1), encoding="utf-8")
        print(story(plan))
        if args.command == "new":
            print(args.plan)
            return 0
        args.command, args.out = "render", str(out.with_suffix(".mp4"))
    else:
        plan = load_plan(args.plan)
        folder = Path(args.plan).parent if args.plan.endswith(".json") else PLANS
    if args.style:
        plan["style"] = {**plan.get("style", {}), **parse_style(args.style)}
    errs = plan_errors(plan)
    if errs:
        sys.exit("\n".join(errs))
    inline_pictures(plan, folder)
    server = start_server(args.base)
    try:
        music_start = 0.0
        if args.on_beats or args.cues:
            if not args.music:
                sys.exit("--on-beats and --cues need --music SONG")
            pins: dict[int, float] = {}
            if args.cues:
                beat_map = json.loads(Path(args.cues).read_text(encoding="utf-8"))
                after = -1.0
                for i, s in enumerate(plan["shots"]):
                    if s.get("sing"):
                        t = sung_at(beat_map.get("lines", []), s["sing"], after)
                        if t is None:
                            sys.exit(f"shot {i + 1}: \"{s['sing']}\" is not sung (after {after:.2f} s) in the lines of {args.cues}; run song.py --lyrics")
                        pins[i], after = t, t
                        print(f"  shot {i + 1} ({s['shot']}) starts on \"{s['sing']}\" at song second {t:.2f}")
            else:
                beat_map = song_beats(args.music, args.base)
                if any(s.get("sing") for s in plan["shots"]):
                    print('Shots with "sing" are only placed on the word with --cues (python scripts/song.py SONG --lyrics ...).')
            plan, music_start = on_beats(plan, beat_map, args.song_at, pins)
            print(f"On the beat: {beat_map['bpm']:.1f} BPM, the video starts at song second {music_start:.2f}, every cut is on a beat ({len(plan['shots'])} shots, {cuts(plan)[-1]:.2f} s).")
        length = cuts(plan)[-1]
        bad = plan_errors(plan, set(json.loads(node({"base": args.base, "names": True}))))
        if bad:
            sys.exit("\n".join(bad))
        if args.command == "check":
            print(f"ok: {len(plan['shots'])} shots, {length:g} s, cuts at {' '.join(f'{x:g}' for x in cuts(plan)[:-1])}")
            return 0
        name = Path(args.plan).stem
        if args.command == "sheet":
            times = sheet_times(plan)
            tmp = paint(args.base, plan, times, args.workers)
            out = args.out or f"{name}-sheet.jpg"
            # Three frames per shot side by side: one row per shot.
            ffmpeg(["-i", f"{tmp.name}/f%05d.jpg", "-vf", "scale=240:-1,tile=3x" + str(len(plan["shots"])), "-frames:v", "1", "-q:v", "3", out])
            print(out)
            return 0
        times = frame_times(length, args.fps, args.start, args.end)
        began = time.time()
        tmp = paint(args.base, plan, times, args.workers)
        out = args.out or f"{name}.mp4"
        seconds = len(times) / args.fps
        snd = audio_args(seconds, args.music, args.drone or bool(plan.get("drone")), [c - args.start for c in cuts(plan)[:-1] if args.start < c < args.start + seconds], music_start=music_start + args.start)
        video = ["-framerate", str(args.fps), "-i", f"{tmp.name}/f%05d.jpg"]
        enc = ["-c:v", "libx264", "-crf", "18", "-preset", "medium", "-pix_fmt", "yuv420p", "-movflags", "+faststart"]
        ffmpeg(video + snd + enc + (["-shortest"] if snd else []) + [out])
        print(f"{out}: {seconds:g} s, {SIZE[0]}x{SIZE[1]}, rendered in {time.time() - began:.0f} s")
        return 0
    finally:
        server and server.terminate()


if __name__ == "__main__":
    sys.exit(main())
