#!/usr/bin/env python3
"""Listens to a song for the video maker: where the beats, bars, drops and breaks are, where something is sung, which
parts repeat (refrain), and where each lyric line and word falls on the beat grid. Prints a report in German that says
for every finding whether it is measured, given (lyrics file) or guessed, and writes a cue file for video.py.

Usage: python scripts/song.py SONG.mp3 [--lyrics TEXT.lrc] [--shift S] [--json OUT.json] [--bpm 136 [--first 0.1]]
       python scripts/song.py --selftest

--lyrics takes LRC ("[00:12.40] we can go up", word times as "<00:14.10>up") or plain lines; a line without a time
is laid on the next sung phrase the script hears (a guess). --shift moves all lyric times (LRC files from the web are
often a bit early or late; the report measures that). Without --bpm the studio's beat analysis (beatDetect.ts, the
same as `video.py --on-beats`) gives tempo and grid; that needs Node with Playwright and starts the dev server.
The cue file (default SONG.song.json) goes to `video.py make RECIPE --music SONG --cues SONG.song.json`: a shot with
"sing": "up" then starts on the beat where "up" is sung.
Needs ffmpeg and numpy.
"""

import argparse
import json
import math
import re
import shutil
import subprocess
import sys
from pathlib import Path

import numpy as np

SR, NFFT, HOP = 22050, 2048, 512
FPS = SR / HOP
TAG = re.compile(r"\[(\d+):(\d+(?:\.\d+)?)\]")
WORDTIME = re.compile(r"<(\d+):(\d+(?:\.\d+)?)>\s*([^<]*)")
META = re.compile(r"^\[[a-z]+:.*\]$", re.I)


# ---------------------------------------------------------------- measuring (pure, checked by --selftest)


def spectrum(x: np.ndarray) -> np.ndarray:
    """Magnitude spectrogram, one row per hop."""
    pad = np.pad(x.astype(np.float32), (NFFT // 2, NFFT // 2))
    frames = np.lib.stride_tricks.sliding_window_view(pad, NFFT)[::HOP]
    win = np.hanning(NFFT).astype(np.float32)
    return np.concatenate([np.abs(np.fft.rfft(frames[i:i + 2000] * win)).astype(np.float32)
                           for i in range(0, len(frames), 2000)])


def median(a: np.ndarray, k: int, axis: int) -> np.ndarray:
    """Running median of width k along an axis (in chunks, so long songs fit in memory)."""
    p = np.pad(a, [(k // 2, k // 2) if i == axis else (0, 0) for i in range(2)], mode="edge")
    w = np.lib.stride_tricks.sliding_window_view(p, k, axis=axis)
    return np.concatenate([np.median(w[i:i + 800], axis=-1) for i in range(0, len(a), 800)])


def norm(v: np.ndarray) -> np.ndarray:
    """0..1, where 1 is the song's loud parts (95th percentile), so one loud hit does not squash the rest."""
    ref = np.percentile(v, 95)
    return np.clip(v / ref, 0, 1) if ref > 0 else v * 0


def smooth(v: np.ndarray, sec: float) -> np.ndarray:
    k = max(1, round(sec * FPS))
    return np.convolve(v, np.ones(k) / k, mode="same")


def bins(lo: float, hi: float) -> slice:
    return slice(round(lo * NFFT / SR), round(hi * NFFT / SR) + 1)


def frames_of(stereo: np.ndarray) -> dict:
    """Per-frame curves: loudness, bass (30-150 Hz), how vocal-like the 250-3500 Hz band is, syllable onsets, chroma.
    Vocal-like = harmonic (drums taken out by median filtering), in the middle of the stereo picture, and changing
    from syllable to syllable. Wide or steady synths score low; a lead synth in the middle can still pass for singing."""
    mid = spectrum(stereo.mean(axis=1))
    side = spectrum((stereo[:, 0] - stereo[:, 1]) / 2) if stereo.shape[1] > 1 else mid * 0
    low = mid[:, :bins(0, 4000).stop]
    ht, hf = median(low, 17, 0), median(low, 17, 1)  # steady in time = harmonic, steady over pitch = drum hit
    harm = low * ht ** 2 / (ht ** 2 + hf ** 2 + 1e-9)
    v = bins(250, 3500)
    hv, sv = (harm[:, v] ** 2).sum(1), (side[:, v] ** 2).sum(1)
    centre = np.clip((hv / (hv + sv + 1e-12) - 0.5) / 0.4, 0, 1)
    # Syllables: tonal peaks (above the spectral median, which needs no time window and so has no lag) in the middle
    mv, cv = low[:, v], side[:, v]
    tone = mv * (mv > 2 * hf[:, v]) * np.clip((mv ** 2 / (mv ** 2 + cv ** 2 + 1e-12) - 0.5) / 0.4, 0, 1)
    flux = np.r_[0, np.maximum(0, np.diff(tone, axis=0)).sum(1)]
    vocal = smooth(np.sqrt(norm(np.sqrt(hv)) * norm(smooth(flux, 0.35))) * centre, 0.15)
    c = bins(100, 4000)
    freqs = np.arange(c.start, c.stop) * SR / NFFT
    pcs = np.round(12 * np.log2(freqs / 440) + 69).astype(int) % 12
    chroma = (harm[:, c] ** 2) @ np.eye(12)[pcs]
    return {"energy": norm(np.sqrt((mid ** 2).sum(1))), "bass": norm(np.sqrt((mid[:, bins(30, 150)] ** 2).sum(1))),
            "vocal": vocal, "flux": smooth(flux, 0.03), "chroma": chroma, "frames": len(mid)}


def phrases_of(vocal: np.ndarray, flux: np.ndarray) -> list[dict]:
    """Sung phrases: stretches where the vocal curve is above an adaptive line; pauses over 0.3 s split phrases.
    Each phrase carries its syllable onsets (peaks of the harmonic change) and a sureness 0..1."""
    lo, hi = np.percentile(vocal, 20), np.percentile(vocal, 98)
    thr = max(0.12, lo + 0.4 * (hi - lo))
    on = np.r_[False, vocal > thr, False]
    edges = np.flatnonzero(np.diff(on.astype(int)))
    runs = [[a, b] for a, b in zip(edges[::2], edges[1::2], strict=True)]
    merged: list[list[int]] = []
    for a, b in runs:
        if merged and a - merged[-1][1] < 0.3 * FPS:
            merged[-1][1] = b
        else:
            merged.append([a, b])
    out = []
    near = round(0.08 * FPS)
    for a, b in merged:
        if b - a < 0.5 * FPS:
            continue
        a = max(0, a - round(0.4 * FPS))  # the smoothed curve rises late or early: look from 0.4 s before
        f = flux[a:b]
        peaks = [i for i in range(len(f)) if f[i] >= f[max(0, i - near):i + near + 1].max() and f[i] > 0.4 * f.max()]
        ons: list[int] = []
        for i in peaks:
            if not ons or i - ons[-1] >= 0.12 * FPS:
                ons.append(i)
        if ons:  # a phrase starts on its first syllable
            a, ons = a + ons[0], [i - ons[0] for i in ons]
        sure = float(np.clip((vocal[a:b].mean() - lo) / max(hi - lo, 1e-9), 0, 1))
        out.append({"start": round(a / FPS, 2), "end": round(b / FPS, 2), "sure": round(sure, 2),
                    "onsets": [round((a + i) / FPS, 2) for i in ons]})
    return out


def per_beat(curve: np.ndarray, beats: list[float]) -> np.ndarray:
    """Mean of a frame curve over every beat (from its beat to the next)."""
    idx = [min(len(curve) - 1, round(t * FPS)) for t in beats] + [len(curve)]
    return np.array([curve[a:max(a + 1, b)].mean(axis=0) for a, b in zip(idx, idx[1:], strict=False)])


def drops_of(bass: np.ndarray) -> list[dict]:
    """Beats where the bass comes back after at least a bar of little bass (measured on the bass band, so it is the
    beat you hear the bass return, not where the loudness peaks). In the first two bars it is the bass entry."""
    out, k = [], 1
    while k < len(bass) - 1:
        before, after = bass[max(0, k - 4):k], bass[k:k + 4]
        if bass[k] > 0.6 and after.mean() > 0.7 and before.mean() < 0.45 and before.min() < 0.35:
            out.append({"beat": k, "kind": "Bass setzt ein" if k < 8 else "Drop"})
            k += 8
        else:
            k += 1
    return out


def breaks_of(bass: np.ndarray) -> list[tuple[int, int]]:
    """Runs of at least four beats with the bass (nearly) gone: (first beat, first beat after)."""
    out, k = [], 0
    while k < len(bass):
        j = k
        while j < len(bass) and bass[j] < 0.35:
            j += 1
        if j - k >= 4:
            out.append((k, j))
        k = j + 1
    return out


def repeats_of(chroma: np.ndarray, vocal: np.ndarray, bass: np.ndarray, starts: list[int]) -> tuple[list[int], bool]:
    """Groups two-bar blocks that sound alike (harmony, singing and bass on every beat) into letters 0, 1, 2 ...
    Returns a group per block and whether the song is one loop (then repeats say little)."""
    c = chroma / (np.linalg.norm(chroma, axis=1, keepdims=True) + 1e-9)
    feat = np.hstack([c, 2 * vocal[:, None], 2 * bass[:, None]])
    blocks = [feat[s:s + 8].ravel() for s in starts if s + 8 <= len(feat)]
    groups: list[int] = []
    for i, b in enumerate(blocks):
        g = next((groups[j] for j in range(i) if b @ blocks[j] / (np.linalg.norm(b) * np.linalg.norm(blocks[j]) + 1e-9) > 0.92), None)
        groups.append(max(groups, default=-1) + 1 if g is None else g)
    loop = bool(groups) and max(groups.count(g) for g in groups) > 0.7 * len(groups)
    return groups, loop


def analyse(stereo: np.ndarray, bpm: float, first: float, bar: int = 0) -> dict:
    """Everything the report needs, from a (samples, channels) float array at SR and a beat grid."""
    f = frames_of(stereo)
    dur = len(stereo) / SR
    period = 60 / bpm
    beats = [first + k * period for k in range(int((dur - first) / period))]
    b_energy, b_bass = (norm(per_beat(f[k], beats)) for k in ("energy", "bass"))
    b_chroma = per_beat(f["chroma"], beats)
    phrases = phrases_of(f["vocal"], f["flux"])
    sung = np.zeros(f["frames"])
    for p in phrases:
        sung[round(p["start"] * FPS):round(p["end"] * FPS)] = 1
    b_vocal = per_beat(sung, beats)  # share of every beat inside a sung phrase
    starts = list(range(bar - 4 if bar else 0, len(beats), 4))
    bars = [{"bar": i + 1, "beat": max(0, s), "t": round(beats[max(0, s)], 2),
             "energy": round(float(b_energy[max(0, s):s + 4].mean()), 2), "bass": round(float(b_bass[max(0, s):s + 4].mean()), 2),
             "vocal": round(float(b_vocal[max(0, s):s + 4].mean()), 2)} for i, s in enumerate(starts)]
    pairs = [s for s in starts if s >= 0][::2]
    groups, loop = repeats_of(b_chroma, b_vocal, b_bass, pairs)
    for g, s in zip(groups, pairs, strict=False):
        for b in bars:
            if b["beat"] in (s, s + 4):
                b["part"] = "ABCDEFGHIJKLMNOPQRSTUVWXYZ"[g % 26]
    return {"bpm": round(bpm, 2), "first": round(first, 3), "bar": bar, "duration": round(dur, 2), "beats": len(beats),
            "bars": bars, "drops": [{**d, "t": round(beats[d["beat"]], 2)} for d in drops_of(b_bass)],
            "breaks": [{"from": round(beats[a], 2), "to": round(first + b * period, 2), "beats": b - a} for a, b in breaks_of(b_bass)],
            "phrases": phrases, "loop": loop}


# ---------------------------------------------------------------- lyrics (pure, checked by --selftest)


def secs(m: str, s: str) -> float:
    return int(m) * 60 + float(s)


def parse_lyrics(text: str) -> list[dict]:
    """Lines of an LRC or plain text file: {"t": seconds or None, "text": ..., "words": [[t, word], ...] or []}.
    A line with several time tags (a refrain) becomes one line per tag; fully timed files are sorted by time."""
    out = []
    for raw in text.splitlines():
        raw = raw.strip()
        if not raw or META.match(raw):
            continue
        tags = TAG.findall(raw)
        body = TAG.sub("", raw).strip()
        words = [[secs(m, s), w.strip()] for m, s, w in WORDTIME.findall(body) if w.strip()]
        body = re.sub(r"\s+", " ", re.sub(r"<\d+:\d+(?:\.\d+)?>", "", body)).strip()
        for t in [secs(m, s) for m, s in tags] or [None]:
            out.append({"t": t, "text": body, "words": words})
    if out and all(x["t"] is not None for x in out):
        out.sort(key=lambda x: x["t"])
    return out


def lrc_offset(lines: list[dict], phrases: list[dict]) -> float | None:
    """Median gap between given line times and the nearest measured phrase start (within 1 s), or None."""
    gaps = [min((p["start"] - x["t"] for p in phrases), key=abs, default=9) for x in lines if x["t"] is not None]
    gaps = [g for g in gaps if abs(g) <= 1]
    return round(float(np.median(gaps)), 2) if len(gaps) >= 2 else None


def place_lines(lines: list[dict], phrases: list[dict], shift: float = 0) -> list[dict]:
    """Puts every line and word on the song's clock. Given times stay ("angegeben"); a line without a time takes the
    next measured phrase after the previous line ("geraten"); words without times take the syllable onsets of their
    line in order, or are spread evenly when there are fewer onsets than words (both "geraten")."""
    out, prev = [], -1e9
    for x in lines:
        t, src = (x["t"] + shift, "angegeben") if x["t"] is not None else (None, "geraten")
        if t is None:
            ph = next((p for p in phrases if p["start"] > prev + 0.3), None)
            if ph is None:
                out.append({"t": None, "text": x["text"], "src": "nicht gefunden", "words": []})
                continue
            t = ph["start"]
        prev = t
        out.append({"t": round(t, 2), "text": x["text"], "src": src, "words": x["words"]})
    for i, ln in enumerate(out):
        if ln["t"] is None:
            continue
        if ln["words"]:
            ln["words"] = [{"w": w, "t": round(wt + shift, 2), "src": "angegeben"} for wt, w in ln["words"]]
            continue
        words = re.findall(r"[\w']+", ln["text"])
        nxt = next((o["t"] for o in out[i + 1:] if o["t"] is not None), math.inf)
        ph = next((p for p in phrases if p["start"] - 0.35 <= ln["t"] < p["end"]), None)
        end = min(nxt, ph["end"] if ph else ln["t"] + 0.4 * len(words))
        ons = [o for p in phrases for o in p["onsets"] if ln["t"] - 0.08 <= o < end]
        if len(ons) >= len(words):
            ln["words"] = [{"w": w, "t": o, "src": "geraten (Silbe)"} for w, o in zip(words, ons, strict=False)]
        else:
            step = (end - ln["t"]) / max(1, len(words))
            ln["words"] = [{"w": w, "t": round(ln["t"] + j * step, 2), "src": "geraten (verteilt)"} for j, w in enumerate(words)]
    return out


def on_grid(t: float, bpm: float, first: float) -> tuple[int, float, str]:
    """Nearest beat, how far off (seconds) and a word for it: on the beat, on the half beat or between."""
    period = 60 / bpm
    k = round((t - first) / period)
    off = t - (first + k * period)
    half = abs(abs(off) - period / 2) < 0.06
    return k, round(off, 3), "auf dem Beat" if abs(off) < 0.06 else "auf halbem Beat" if half else "zwischen den Beats"


# ---------------------------------------------------------------- report


def bar_chart(v: float, n: int = 8) -> str:
    return "#" * round(v * n) + "." * (n - round(v * n))


def report(a: dict, lines: list[dict], offset: float | None, beats_from: str) -> str:
    bpm, first = a["bpm"], a["first"]
    out = [f"Tempo {bpm:g} BPM, erster Beat {first:.2f} s, die Eins ist Beat {a['bar']} ({beats_from}), {a['duration']:g} s.",
           "Gemessen = aus dem Ton berechnet. Angegeben = aus deiner Textdatei. Geraten = Vermutung, bitte anhören.", "",
           "Takte (gemessen; Teil = gleiche Buchstaben klingen gleich, Vermutung):",
           "  Takt   Zeit  Energie   Bass      Gesang  Teil  Hinweis"]
    marks: dict[int, list[str]] = {}
    for d in a["drops"]:
        marks.setdefault(d["beat"] // 4 * 4, []).append(f"{d['kind'].upper()} {d['t']:.2f} s")
    for b in a["breaks"]:
        k = round((b["from"] - first) * bpm / 60)
        marks.setdefault(k // 4 * 4, []).append(f"Bass weg bis {b['to']:.2f} s")
    for p in a["phrases"]:
        k, *_ = on_grid(p["start"], bpm, first)
        marks.setdefault(k // 4 * 4, []).append(f"Gesang ab {p['start']:.2f} s")
    for b in a["bars"]:
        hint = "; ".join(m for k in range(b["beat"], b["beat"] + 4) for m in marks.get(k // 4 * 4, []) if k % 4 == 0)
        out.append(f"  {b['bar']:>4}  {b['t']:>5.1f}  {bar_chart(b['energy'])}  {bar_chart(b['bass'])}  {round(b['vocal'] * 100):>4} %  "
                   f"{b.get('part', ' '):^4}  {hint}")
    out += ["", "Drops und Pausen (gemessen am Bass 30-150 Hz):"]
    out += [f"  {d['kind']} bei {d['t']:.2f} s (Beat {d['beat']})" for d in a["drops"]] or ["  kein Drop gemessen (Bass bleibt gleich)"]
    out += [f"  Bass weg {b['from']:.2f}-{b['to']:.2f} s ({b['beats']} Beats): ruhige Stelle, gut für einen Aufbau" for b in a["breaks"]]
    out += ["", "Gesangsphrasen (geraten aus dem Klang: harmonisch, Mitte des Stereobilds, wechselnde Silben):"]
    for p in a["phrases"]:
        k, off, where = on_grid(p["start"], bpm, first)
        sure = "deutlich" if p["sure"] >= 0.5 else "UNSICHER"
        out.append(f"  {p['start']:6.2f}-{p['end']:6.2f} s  Beginn Beat {k} ({where}, {off * 1000:+.0f} ms), "
                   f"{len(p['onsets'])} Silben, {sure}")
        ons = [f"{o:.2f}{'*' if on_grid(o, bpm, first)[2] == 'auf dem Beat' else ''}" for o in p["onsets"][:16]]
        out.append(f"      Silben bei {' '.join(ons)}{' ...' if len(p['onsets']) > 16 else ''}  (* = auf dem Beat)")
    if not a["phrases"]:
        out.append("  kein Gesang gehört (oder er ist breit im Stereobild abgemischt)")
    groups: dict[str, list[float]] = {}
    for b in a["bars"]:
        if "part" in b and b["beat"] % 8 == a["bars"][0]["beat"] % 8:
            groups.setdefault(b["part"], []).append(b["t"])
    out += ["", "Wiederholungen (Vermutung, je zwei Takte):"]
    if a["loop"]:
        out.append("  Der Song ist fast überall dieselbe Schleife; Wiederholungen sagen hier wenig.")
    for g, ts in groups.items():
        if len(ts) > 1:
            sung = any(b.get("part") == g and b["vocal"] >= 0.25 for b in a["bars"])
            out.append(f"  Teil {g} bei {', '.join(f'{t:.1f}' for t in ts)} s{'  <- mit Gesang: Refrain-Kandidat' if sung else ''}")
    if lines:
        out += ["", "Textzeilen und Wörter auf dem Beat-Raster:"]
        if offset is not None:
            out.append(f"  Deine Zeitstempel liegen im Mittel {abs(offset):.2f} s {'vor' if offset > 0 else 'nach'} dem gemessenen Gesang"
                       f" (prüfen, dann --shift {offset:+.2f}).")
        for ln in lines:
            if ln["t"] is None:
                out.append(f"  ??????  {ln['text']}  (keine Phrase mehr frei: Zeit in die Datei schreiben)")
                continue
            k, off, where = on_grid(ln["t"], bpm, first)
            near = min((abs(p["start"] - ln["t"]) for p in a["phrases"]), default=9)
            check = "" if ln["src"] != "angegeben" else "  passt zu gemessenem Gesang" if near <= 0.35 else "  KEIN Gesangsbeginn gemessen"
            out.append(f"  {ln['t']:6.2f} s Beat {k:>3} ({where})  [{ln['src']}]  {ln['text']}{check}")
            out.append("      " + "  ".join(f"{w['w']} {w['t']:.2f}{'*' if on_grid(w['t'], bpm, first)[2] == 'auf dem Beat' else ''}"
                                            for w in ln["words"]) + f"  [{ln['words'][0]['src'] if ln['words'] else '-'}]")
    doubt = [f"{p['start']:.2f} s" for p in a["phrases"] if p["sure"] < 0.5]
    out += ["", "Unsicher, bitte anhören:"]
    out += [f"  Gesang bei {', '.join(doubt)} ist schwach gemessen (kann ein Synth sein)."] if doubt else []
    out += ["  Wortzeiten ohne <mm:ss.xx> in der Datei sind geraten; für ein genaues 'up, up, up' die Wörter mit Zeit schreiben."] if lines else [
        "  Ohne --lyrics weiß das Skript nicht, WAS gesungen wird, nur WANN. Eine Zeile pro Phrase reicht."]
    out.append("  Ein Lead-Synth in der Mitte klingt für die Messung wie Gesang; breit gemischter Gesang wird überhört.")
    return "\n".join(out)


# ---------------------------------------------------------------- synthetic test track


def synth_track() -> tuple[np.ndarray, dict]:
    """33 s at 120 BPM from 0.5 s: kick + 808 on every beat except a break in bars 7-8 (drop at beat 32), wide hats and
    pad, and a sung voice in the middle: phrase A on beats 8-11 ("up, up, up, up"), a different phrase in the break,
    phrase A again on beats 40-43."""
    n = int(33 * SR)
    t = np.arange(n) / SR
    L, R = np.zeros(n), np.zeros(n)
    rng = np.random.default_rng(1)
    beat = lambda k: 0.5 + 0.5 * k  # noqa: E731
    for k in range(64):
        a = int(beat(k) * SR)
        seg = np.arange(min(int(0.45 * SR), n - a)) / SR
        if not 24 <= k < 32:
            boom = 0.8 * np.sin(2 * np.pi * (50 + 60 * np.exp(-seg * 30)) * seg) * np.exp(-seg * 4)
            L[a:a + len(seg)] += boom
            R[a:a + len(seg)] += boom
        h = int(beat(k + 0.5) * SR)
        if h + 800 < n:
            L[h:h + 800] += 0.15 * np.diff(rng.standard_normal(801)) * np.exp(-np.arange(800) / 150)
    for f in (261.6, 329.6, 392.0):
        L += 0.05 * np.sin(2 * np.pi * f * t)
        R += 0.05 * np.sin(2 * np.pi * f * 1.007 * t + 1)

    def sing(at: float, notes: list[float], dur: float) -> None:
        for i, f in enumerate(notes):
            a = int((at + i * dur) * SR)
            seg = np.arange(int((dur - 0.06) * SR)) / SR
            env = np.minimum(1, seg / 0.01) * np.minimum(1, (seg[-1] - seg) / 0.03)
            voice = sum(np.sin(2 * np.pi * f * h * seg) / h for h in range(1, 13)) * env * 0.12
            L[a:a + len(seg)] += voice
            R[a:a + len(seg)] += voice

    hook = [220, 247, 277, 330]
    sing(beat(8), hook, 0.5)
    sing(beat(24), [196, 262, 220, 294, 247, 330], 0.25)
    sing(beat(40), hook, 0.5)
    return np.stack([L, R], axis=1).astype(np.float32), {"bpm": 120, "first": 0.5}


def selftest() -> None:
    track, grid = synth_track()
    a = analyse(track, grid["bpm"], grid["first"])
    starts = [p["start"] for p in a["phrases"]]
    assert len(starts) == 3 and all(abs(s - e) < 0.15 for s, e in zip(starts, [4.5, 12.5, 20.5], strict=True)), a["phrases"]
    assert all(abs(o - e) < 0.07 for o, e in zip(a["phrases"][0]["onsets"], [4.5, 5.0, 5.5, 6.0], strict=True)), a["phrases"][0]
    assert len(a["phrases"][1]["onsets"]) == 6 and all(p["sure"] >= 0.5 for p in a["phrases"])
    assert [d["beat"] for d in a["drops"] if d["kind"] == "Drop"] == [32], a["drops"]
    assert [(b["from"], b["to"]) for b in a["breaks"]] == [(12.5, 16.5)], a["breaks"]
    part = {b["bar"]: b.get("part") for b in a["bars"]}
    assert part[3] == part[11] != part[1] and part[7] not in (part[1], part[3]), part
    assert a["bars"][2]["vocal"] == 1 and a["bars"][0]["vocal"] == 0
    lyr = parse_lyrics("[ar:Test]\n[00:04.40] we can go <00:04.50>up <00:05.00>up <00:05.50>up\nla la la\n\nup up up up")
    assert [x["t"] for x in lyr] == [4.4, None, None] and lyr[0]["text"] == "we can go up up up" and lyr[0]["words"][2] == [5.5, "up"]
    placed = place_lines(lyr, a["phrases"])
    assert [x["src"] for x in placed] == ["angegeben", "geraten", "geraten"] and abs(placed[1]["t"] - 12.5) < 0.15
    assert [w["w"] for w in placed[0]["words"]] == ["up", "up", "up"] and placed[0]["words"][0]["t"] == 4.5
    assert all(abs(w["t"] - e) < 0.07 for w, e in zip(placed[2]["words"], [20.5, 21.0, 21.5, 22.0], strict=True)), placed[2]
    assert placed[2]["words"][0]["src"] == "geraten (Silbe)" == placed[1]["words"][0]["src"]
    spread = place_lines([{"t": None, "text": "a b c d e f g h", "words": []}], a["phrases"])[0]["words"]
    assert spread[0]["src"] == "geraten (verteilt)" and spread[0]["t"] == 4.5 and spread[-1]["t"] < 6.5
    assert parse_lyrics("[00:20.00][00:05.00]refrain\n[00:10.00]verse")[0] == {"t": 5.0, "text": "refrain", "words": []}
    assert place_lines([{"t": 4.4, "text": "x", "words": []}], a["phrases"], shift=0.1)[0]["t"] == 4.5
    assert lrc_offset([{"t": 4.3}, {"t": 12.3}, {"t": 30.0}], a["phrases"]) == round(float(np.median([starts[0] - 4.3, starts[1] - 12.3])), 2)
    assert on_grid(5.02, 120, 0.5) == (9, 0.02, "auf dem Beat") and on_grid(5.25, 120, 0.5)[2] == "auf halbem Beat"
    text = report(a, placed, None, "test")
    assert "DROP 16.50 s" in text and "Refrain-Kandidat" in text and "[geraten]" in text
    print("selftest ok")


# ---------------------------------------------------------------- main


def decode(song: str) -> np.ndarray:
    if not shutil.which("ffmpeg"):
        sys.exit("ffmpeg is missing (https://ffmpeg.org/download.html, or `winget install ffmpeg` on Windows)")
    raw = subprocess.run(["ffmpeg", "-loglevel", "error", "-i", song, "-ac", "2", "-ar", str(SR), "-f", "f32le", "-"],
                         stdout=subprocess.PIPE)
    if raw.returncode or not raw.stdout:
        sys.exit(f"ffmpeg could not read {song}")
    return np.frombuffer(raw.stdout, dtype=np.float32).reshape(-1, 2)


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("song", nargs="?")
    ap.add_argument("--lyrics", help="LRC or text file, one line per sung line")
    ap.add_argument("--shift", type=float, default=0, help="seconds added to every lyric time")
    ap.add_argument("--json", help="cue file to write (default SONG.song.json)")
    ap.add_argument("--bpm", type=float, help="tempo, skips the studio analysis")
    ap.add_argument("--first", type=float, default=0, help="with --bpm: second of the first beat")
    ap.add_argument("--base", default="http://localhost:5174/")
    ap.add_argument("--selftest", action="store_true")
    args = ap.parse_args()
    if args.selftest:
        selftest()
        return 0
    if not args.song:
        ap.print_help()
        return 1
    stereo = decode(args.song)
    if args.bpm:
        bpm, first, bar, beats_from = args.bpm, args.first, 0, "von --bpm"
    else:
        sys.path.insert(0, str(Path(__file__).parent))
        import video  # the studio's own beat analysis, same as video.py --on-beats

        server = video.start_server(args.base)
        try:
            m = video.song_beats(args.song, args.base)
        finally:
            server and server.terminate()
        bpm, first, bar = m["bpm"], m["first"], m.get("bar", 0)
        beats_from = f"Studio-Analyse, Sicherheit {m.get('confidence', 0):.2f}; Studio-Drops bei " + (
            ", ".join(f"{m['first'] + d * 60 / m['bpm']:.2f}" for d in m.get("drops", [])) or "keinem Beat") + " s"
    a = analyse(stereo, bpm, first, bar)
    lyrics = parse_lyrics(Path(args.lyrics).read_text(encoding="utf-8")) if args.lyrics else []
    offset = lrc_offset([{**x, "t": x["t"] + args.shift} for x in lyrics if x["t"] is not None], a["phrases"])
    lines = place_lines(lyrics, a["phrases"], args.shift)
    print(report(a, lines, offset, beats_from))
    out = Path(args.json or Path(args.song).with_suffix(".song.json"))
    out.write_text(json.dumps({**a, "song": Path(args.song).name, "lines": lines}, indent=1, ensure_ascii=False), encoding="utf-8")
    print(f"\nCue-Datei: {out}  (video.py make REZEPT --music {args.song} --cues {out}; Shot mit \"sing\": \"up\" startet auf dem Wort)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
