#!/usr/bin/env python3
"""Open app pages at several widths and report layout problems in a few lines. Read-only.

Usage: python scripts/page_check.py [--base URL] [--routes "#/,#/partien"] [--widths 360,390,1280]
                                    [--shots DIR]
Reports per page and width: sideways overflow, tap targets under 40 px, text under 12 px,
console errors. Needs Node with Playwright (preinstalled in Claude's cloud sessions)
and a running app, e.g. `npm run dev` in web/ (default base http://localhost:5173/).
"""

import argparse
import json
import os
import subprocess
import sys

# Runs in Node; gets its settings from the PAGE_CHECK environment variable.
JS = r"""
const { chromium } = require('playwright');
const cfg = JSON.parse(process.env.PAGE_CHECK);
(async () => {
  const browser = await chromium.launch();
  const out = [];
  for (const width of cfg.widths) {
    const ctx = await browser.newContext({ viewport: { width, height: width < 700 ? 800 : 900 } });
    const page = await ctx.newPage();
    let errors = [];
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text().slice(0, 140)));
    page.on('pageerror', (e) => errors.push(String(e).slice(0, 140)));
    for (const route of cfg.routes) {
      errors = [];
      await page.goto(cfg.base + route, { waitUntil: 'networkidle' }).catch((e) => errors.push(String(e).slice(0, 140)));
      await page.waitForTimeout(1500);
      const r = await page.evaluate(() => {
        const vw = document.documentElement.clientWidth;
        const seen = (el) => { const b = el.getBoundingClientRect(); return b.width > 0 && b.height > 0 && getComputedStyle(el).visibility !== 'hidden'; };
        const label = (el) => (el.getAttribute('aria-label') || el.textContent || el.tagName).trim().replace(/\s+/g, ' ').slice(0, 30);
        const taps = [...document.querySelectorAll('a,button,select,input,[role=button]')].filter(seen)
          .filter((el) => { const b = el.getBoundingClientRect(); return b.height < 40 || b.width < 40; });
        const tiny = [...document.querySelectorAll('body *')].filter((el) => el.childNodes.length && [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()))
          .filter(seen).filter((el) => parseFloat(getComputedStyle(el).fontSize) < 12);
        const wide = [...document.querySelectorAll('body *')].filter(seen).filter((el) => el.getBoundingClientRect().right > vw + 1);
        return {
          overflow: document.documentElement.scrollWidth - vw,
          wide: wide.slice(-3).map((el) => el.tagName.toLowerCase() + (el.className && typeof el.className === 'string' ? '.' + el.className.split(' ')[0] : '')),
          taps: taps.length, tapSamples: taps.slice(0, 3).map(label),
          tiny: tiny.length, tinySamples: tiny.slice(0, 3).map(label),
        };
      });
      if (cfg.shots) await page.screenshot({ path: `${cfg.shots}/${width}-${route.replace(/[^a-z0-9]+/gi, '_') || 'home'}.png`, fullPage: true });
      out.push({ route, width, ...r, errors: [...new Set(errors)].slice(0, 3) });
    }
    await ctx.close();
  }
  await browser.close();
  console.log(JSON.stringify(out));
})().catch((e) => { console.error(String(e)); process.exit(1); });
"""


def main() -> int:
    ap = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    ap.add_argument("--base", default="http://localhost:5173/")
    ap.add_argument("--routes", default="#/,#/partien,#/profil,#/training,#/spieler")
    ap.add_argument("--widths", default="360,390,1280")
    ap.add_argument("--shots", help="folder for full-page screenshots")
    args = ap.parse_args()

    if args.shots:
        os.makedirs(args.shots, exist_ok=True)
    cfg = {
        "base": args.base,
        "routes": args.routes.split(","),
        "shots": args.shots and os.path.abspath(args.shots),
        "widths": [int(w) for w in args.widths.split(",")],
    }
    proc = subprocess.run(
        ["node", "-e", JS],
        env={**os.environ, "PAGE_CHECK": json.dumps(cfg)},
        capture_output=True,
        text=True,
        encoding="utf-8",
    )
    if proc.returncode:
        print(proc.stderr.strip()[-800:])
        return 2
    problems = 0
    for r in json.loads(proc.stdout.strip().splitlines()[-1]):
        issues = []
        if r["overflow"] > 0:
            issues.append(f"overflow {r['overflow']}px {r['wide']}")
        if r["width"] < 700 and r["taps"]:  # tap size matters on touch widths only
            issues.append(f"{r['taps']} small taps {r['tapSamples']}")
        if r["tiny"]:
            issues.append(f"{r['tiny']} tiny texts {r['tinySamples']}")
        if r["errors"]:
            issues.append(f"errors {r['errors']}")
        problems += bool(issues)
        print(
            f"{'ok  ' if not issues else 'WARN'} {r['width']:>4} {r['route']:<14} {'; '.join(issues)}"
        )
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
