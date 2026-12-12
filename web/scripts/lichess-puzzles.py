#!/usr/bin/env python3
"""Builds public/puzzles/lichess.json, the puzzle set of Training > Puzzles.

Source: the Lichess puzzle database (https://database.lichess.org/#puzzles),
released under CC0. Input is its CSV (plain, or .zst with the `zstandard`
module). Usage: python3 scripts/lichess-puzzles.py lichess_db_puzzle.csv.zst

Only well-tested, well-liked puzzles of up to four own moves are kept, spread
evenly over the rating range, so the app can serve puzzles near any player's
rating from one small static file (no server, works offline).
"""

import csv
import hashlib
import io
import json
import sys

PER_BUCKET = 260  # puzzles per 100 rating points
LO, HI = 400, 2700
# Lichess themes folded into the app's theme groups (labels in src/domain/training/puzzles.ts).
GROUPS = {
    "mateIn1": "mate1",
    "mateIn2": "mate2",
    "mateIn3": "mate",
    "mateIn4": "mate",
    "mateIn5": "mate",
    "backRankMate": "mate",
    "smotheredMate": "mate",
    "arabianMate": "mate",
    "hookMate": "mate",
    "anastasiaMate": "mate",
    "fork": "fork",
    "pin": "pin",
    "skewer": "pin",
    "discoveredAttack": "discovered",
    "doubleCheck": "discovered",
    "xRayAttack": "discovered",
    "hangingPiece": "material",
    "trappedPiece": "material",
    "capturingDefender": "material",
    "sacrifice": "sacrifice",
    "attraction": "sacrifice",
    "deflection": "sacrifice",
    "clearance": "sacrifice",
    "interference": "sacrifice",
    "endgame": "endgame",
    "advancedPawn": "pawn",
    "promotion": "pawn",
    "underPromotion": "pawn",
    "defensiveMove": "quiet",
    "quietMove": "quiet",
    "zugzwang": "quiet",
    "intermezzo": "quiet",
    "opening": "opening",
    "kingsideAttack": "attack",
    "exposedKing": "attack",
    "attackingF2F7": "attack",
}


def rows(path):
    with open(path, "rb") as f:
        raw = f
        if path.endswith(".zst"):
            import zstandard

            raw = zstandard.ZstdDecompressor().stream_reader(f)
        yield from csv.DictReader(io.TextIOWrapper(raw, encoding="utf-8"))


def main(path):
    buckets = {}
    for r in rows(path):
        rating, moves = int(r["Rating"]), r["Moves"].split()
        if not (LO <= rating < HI) or len(moves) > 8 or len(moves) < 2:
            continue
        if int(r["Popularity"]) < 85 or int(r["NbPlays"]) < 300 or int(r["RatingDeviation"]) > 90:
            continue
        # Stable pseudo-random order, so a rerun on the same file gives the same set.
        key = hashlib.md5(r["PuzzleId"].encode()).hexdigest()
        buckets.setdefault(rating // 100, []).append(
            (
                key,
                [
                    r["PuzzleId"],
                    r["FEN"],
                    r["Moves"],
                    rating,
                    " ".join(sorted({GROUPS[t] for t in r["Themes"].split() if t in GROUPS})),
                ],
            )
        )
    out = []
    for b in sorted(buckets):
        out += [p for _, p in sorted(buckets[b])[:PER_BUCKET]]
    out.sort(key=lambda p: p[3])
    with open("public/puzzles/lichess.json", "w") as f:
        json.dump(out, f, separators=(",", ":"))
    print(len(out), "puzzles")


if __name__ == "__main__":
    main(sys.argv[1])
