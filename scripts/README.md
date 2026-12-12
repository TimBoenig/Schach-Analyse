# Helper scripts

Small read-only Python helpers (standard library only) for checks that come up in nearly every change.
They print a few summary lines instead of full logs. Run from the repo root.

- `python scripts/check_web.py [tsc] [test] [build] [--files PATTERN ...]`: web typecheck, tests and build; prints only failures. `--files` re-runs just the failing test files.
- `python scripts/pr_status.py [NUMBER]`: open PRs with mergeable state and check counts; with a number, failing checks (marked when also red on master) and the Vercel link. Needs `gh` signed in.
- `python scripts/page_check.py [--routes "#/,#/partien"] [--widths 360,390,1280] [--shots DIR]`: opens pages in a headless browser and reports sideways overflow, small tap targets, tiny text and console errors. Needs Node with Playwright and a running dev server.
