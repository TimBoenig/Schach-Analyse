#!/usr/bin/env python3
"""Run the web app checks (typecheck, tests, build) and print only a short summary plus failures.

Usage: python scripts/check_web.py [tsc] [test] [build] [--files PATTERN ...]
Default: tsc test. --files passes vitest file filters to re-run only failing tests;
--changed runs only the tests touched by changes since origin/master (vitest's own --changed).
"""

import argparse
import os
import re
import subprocess
import sys
import time
from pathlib import Path

WEB = Path(__file__).resolve().parent.parent / "web"
NPX = "npx.cmd" if os.name == "nt" else "npx"
ANSI = re.compile(r"\x1b\[[0-9;]*m")
# Lines worth showing from a failed run: tsc errors, vitest failures and summaries.
KEEP = re.compile(
    r"error TS|FAIL|AssertionError|Error:|✗|×|^\s*(Test Files|Tests)\s|expected|received", re.I
)


def run(cmd: list[str]) -> tuple[int, list[str], float]:
    env = {**os.environ, "NO_COLOR": "1", "FORCE_COLOR": "0", "CI": "1"}
    start = time.time()
    proc = subprocess.run(
        cmd, cwd=WEB, env=env, capture_output=True, text=True, encoding="utf-8", errors="replace"
    )
    lines = ANSI.sub("", proc.stdout + proc.stderr).splitlines()
    return proc.returncode, lines, time.time() - start


def failure_lines(lines: list[str], limit: int = 60) -> list[str]:
    picked = list(dict.fromkeys(line.rstrip() for line in lines if KEEP.search(line)))
    return picked[:limit] if picked else [line.rstrip() for line in lines[-30:]]


def main() -> int:
    ap = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    ap.add_argument("steps", nargs="*", choices=["tsc", "test", "build"], default=["tsc", "test"])
    ap.add_argument("--files", nargs="+", default=[], help="vitest file filters (only with test)")
    ap.add_argument(
        "--changed", action="store_true", help="only tests affected by changes vs origin/master"
    )
    args = ap.parse_args()

    commands = {
        "tsc": [[NPX, "tsc", "--noEmit"]],
        "test": [
            [
                NPX,
                "vitest",
                "run",
                *args.files,
                *(["--changed=origin/master"] if args.changed else []),
            ]
        ],
        # Same as npm run build without its second tsc pass.
        "build": [["node", "scripts/prepare-assets.mjs"], [NPX, "vite", "build"]],
    }
    failed = False
    for step in args.steps:
        for cmd in commands[step]:
            code, lines, secs = run(cmd)
            if code:
                failed = True
                print(f"FAIL {step} ({secs:.0f}s): {' '.join(cmd)}")
                print("\n".join("  " + line for line in failure_lines(lines)))
                break
        else:
            summary = [line.strip() for line in lines if re.match(r"\s*Tests\s", line)]
            print(f"ok   {step} ({secs:.0f}s){'  ' + summary[-1] if summary else ''}")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
