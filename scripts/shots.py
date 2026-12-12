#!/usr/bin/env python3
"""Screenshots of app pages on phone, tablet and PC in one go, named device-page.png. Read-only.

Usage: python scripts/shots.py OUT_DIR [--routes "#/,#/partien"] [--devices handy,ipad,pc] [--full]
       [--base http://localhost:5173/]
Needs Node with Playwright (preinstalled in Claude's cloud sessions) and a running app.
Shots are taken at 2x for people to look at; entrance animations are switched off first.
"""

import argparse
import json
import os
import subprocess
import sys

DEVICES = {
    "handy": {"width": 390, "height": 844},
    "ipad": {"width": 820, "height": 1180},
    "pc": {"width": 1440, "height": 900},
}

# Runs in Node; gets its settings from the SHOTS environment variable.
JS = r"""
const { chromium } = require('playwright');
const cfg = JSON.parse(process.env.SHOTS);
(async () => {
  const browser = await chromium.launch();
  for (const [name, viewport] of cfg.devices) {
    const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2, isMobile: viewport.width < 700, hasTouch: viewport.width < 1000 });
    const page = await ctx.newPage();
    for (const route of cfg.routes) {
      await page.goto(cfg.base + route, { waitUntil: 'networkidle' });
      // Entrance animations and count-ups look like bugs when caught mid-way.
      await page.evaluate(() => document.documentElement.classList.remove('motion'));
      await page.waitForTimeout(2500);
      const file = `${cfg.out}/${name}-${route.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') || 'start'}.png`;
      await page.screenshot({ path: file, fullPage: cfg.full });
      console.log(file);
    }
    await ctx.close();
  }
  await browser.close();
})().catch((e) => { console.error(String(e)); process.exit(1); });
"""


def main() -> int:
    ap = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    ap.add_argument("out")
    ap.add_argument("--base", default="http://localhost:5173/")
    ap.add_argument("--routes", default="#/")
    ap.add_argument("--devices", default="handy,ipad,pc")
    ap.add_argument("--full", action="store_true", help="whole page instead of the first screen")
    args = ap.parse_args()

    names = args.devices.split(",")
    unknown = [n for n in names if n not in DEVICES]
    if unknown:
        ap.error(f"unknown device {unknown}, choose from {list(DEVICES)}")
    os.makedirs(args.out, exist_ok=True)
    cfg = {
        "base": args.base,
        "routes": args.routes.split(","),
        "full": args.full,
        "out": os.path.abspath(args.out),
        "devices": [[n, DEVICES[n]] for n in names],
    }
    proc = subprocess.run(["node", "-e", JS], env={**os.environ, "SHOTS": json.dumps(cfg)})
    return proc.returncode


if __name__ == "__main__":
    sys.exit(main())
