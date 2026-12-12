#!/usr/bin/env python3
"""Short status of open pull requests: mergeable state, checks, Vercel preview. Read-only.

Usage: python scripts/pr_status.py            all open PRs, one line each
       python scripts/pr_status.py 265        one PR with failing check names and links
Needs the GitHub CLI (gh) signed in; it brings its own token.
"""

import argparse
import json
import subprocess
import sys

REPO = "TimBoenig/Schach-Analyse"


def gh(path: str):
    out = subprocess.run(["gh", "api", path], capture_output=True, text=True, encoding="utf-8")
    if out.returncode:
        sys.exit(f"gh api {path} failed: {out.stderr.strip()}")
    return json.loads(out.stdout)


def checks(repo: str, sha: str) -> dict[str, list[tuple[str, str]]]:
    """Group check runs and commit statuses into ok / fail / pending lists of (name, url)."""
    groups: dict[str, list[tuple[str, str]]] = {"ok": [], "fail": [], "pending": []}
    for run in gh(f"repos/{repo}/commits/{sha}/check-runs?per_page=100")["check_runs"]:
        if run["status"] != "completed":
            groups["pending"].append((run["name"], run["html_url"]))
        elif run["conclusion"] in ("success", "neutral", "skipped"):
            groups["ok"].append((run["name"], run["html_url"]))
        else:
            groups["fail"].append((run["name"], run["html_url"]))
    for st in gh(f"repos/{repo}/commits/{sha}/status")["statuses"]:
        key = {"success": "ok", "pending": "pending"}.get(st["state"], "fail")
        groups[key].append((st["context"], st.get("target_url") or ""))
    return groups


def line(repo: str, pr: dict) -> str:
    full = gh(f"repos/{repo}/pulls/{pr['number']}")  # mergeable_state is only on the single-PR call
    g = checks(repo, pr["head"]["sha"])
    state = full.get("mergeable_state") or "?"
    draft = " draft" if pr.get("draft") else ""
    return (
        f"#{pr['number']} [{state}{draft}] ok {len(g['ok'])} / fail {len(g['fail'])} / "
        f"pending {len(g['pending'])}  {pr['title'][:70]}  ({pr['head']['ref']})"
    )


def main() -> None:
    ap = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    ap.add_argument("number", nargs="?", type=int)
    ap.add_argument("--repo", default=REPO)
    args = ap.parse_args()

    if args.number is None:
        prs = gh(f"repos/{args.repo}/pulls?state=open&per_page=100")
        print("\n".join(line(args.repo, pr) for pr in prs) or "no open PRs")
        return

    pr = gh(f"repos/{args.repo}/pulls/{args.number}")
    print(line(args.repo, pr))
    print(f"  {pr['html_url']}  state={pr['state']} merged={pr['merged']}")
    g = checks(args.repo, pr["head"]["sha"])
    master = gh(f"repos/{args.repo}/commits/master")["sha"]
    red_on_master = {name for name, _ in checks(args.repo, master)["fail"]}
    for key in ("fail", "pending"):
        for name, url in g[key]:
            note = "  (also red on master)" if name in red_on_master else ""
            print(f"  {key}: {name}{note}  {url}")
    for _name, url in g["ok"]:
        if "vercel.com" in url:
            print(f"  preview: {url}")


if __name__ == "__main__":
    main()
