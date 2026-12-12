# Helper scripts

Small Python helpers (standard library only) for checks that come up in nearly every change.
They print a few summary lines instead of full logs. Run from the repo root.

- `python scripts/check_web.py [tsc] [test] [build] [--files PATTERN ...]`: web typecheck, tests and build; prints only failures. `--files` re-runs just the failing test files, `--changed` runs only tests affected by changes since origin/master.
- `python scripts/pr_status.py [NUMBER]`: open PRs with mergeable state and check counts; with a number, failing checks (marked when also red on master) and the Vercel link; with a branch (`master`), its head's checks = deploy state; `--logs` adds the error lines of failing Actions jobs. Needs `gh` signed in.
- `python scripts/page_check.py [--routes "#/,#/partien"] [--widths 360,390,1280] [--shots DIR]`: opens pages in a headless browser and reports sideways overflow, small tap targets, tiny text and console errors. Needs Node with Playwright and a running dev server.
- `python scripts/social_drafts.py [--all]`: social pipeline drafts with their veto deadline before auto-posting, open `social-fehler` issues, last workflow runs. Needs `gh` signed in.
- `python scripts/shots.py OUT_DIR [--routes "#/,#/training"] [--devices handy,ipad,pc] [--full]`: 2x screenshots per device and page, animations off. Needs Node with Playwright and a running dev server (without seed data pages show their empty state).
- `python scripts/video.py list | check PLAN | sheet PLAN | render PLAN`: 3D promo videos (1080x1920) from JSON plans in `web/video/plans/` (shots = studio motion styles, text, seconds). `sheet` makes a contact sheet in seconds, `render` paints frames in parallel browser pages and encodes with ffmpeg; `--music SONG.mp3` lays a song under it (cut, faded, TikTok loudness), `--drone` a horror drone with hits on the cuts, `--from/--to` renders a preview part. `--selftest` checks the pure parts. Needs Node with Playwright and ffmpeg; starts the dev server itself.
