#!/usr/bin/env python3
"""Short status of open pull requests: mergeable state, checks, Vercel preview. Read-only.

Usage: python scripts/pr_status.py            all open PRs, one line each
       python scripts/pr_status.py 265        one PR with failing check names and links
       python scripts/pr_status.py master     checks + Vercel link of a branch head (deploy state)
       --logs                                 also print the error lines of failing Actions jobs
Needs the GitHub CLI (gh) signed in; it brings its own token.
"""

import argparse
import json
import re
import subprocess
import sys

REPO = "TimBoenig/Schach-Analyse"


def gh(path: str, raw: bool = False):
    out = subprocess.run(["gh", "api", path], capture_output=True, text=True, encoding="utf-8")
    if out.returncode:
        sys.exit(f"gh api {path} failed: {out.stderr.strip()}")
    return out.stdout if raw else json.loads(out.stdout)


def job_errors(repo: str, url: str, limit: int = 15) -> list[str]:
    """Error lines of an Actions job log, timestamps cut; empty for non-Actions checks."""
    job = re.search(r"/job/(\d+)", url)
    if not job:
        return []
    log = gh(f"repos/{repo}/actions/jobs/{job.group(1)}/logs", raw=True)
    keep = re.compile(r"error|failed|traceback|assert|exception| in <module>", re.I)
    lines = [re.sub(r"^\S+Z ", "", ln).rstrip() for ln in log.splitlines()]
    return list(dict.fromkeys(ln for ln in lines if keep.search(ln) and "Warning" not in ln))[
        :limit
    ]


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
    ap.add_argument("target", nargs="?", help="PR number or branch name")
    ap.add_argument("--repo", default=REPO)
    ap.add_argument("--logs", action="store_true", help="print error lines of failing jobs")
    args = ap.parse_args()

    if args.target is None:
        prs = gh(f"repos/{args.repo}/pulls?state=open&per_page=100")
        print("\n".join(line(args.repo, pr) for pr in prs) or "no open PRs")
        return

    if args.target.isdigit():
        pr = gh(f"repos/{args.repo}/pulls/{args.target}")
        print(line(args.repo, pr))
        print(f"  {pr['html_url']}  state={pr['state']} merged={pr['merged']}")
        sha = pr["head"]["sha"]
    else:
        commit = gh(f"repos/{args.repo}/commits/{args.target}")
        sha = commit["sha"]
        msg = commit["commit"]["message"].splitlines()[0][:70]
        print(f"{args.target} @ {sha[:7]} {commit['commit']['committer']['date']}  {msg}")
    g = checks(args.repo, sha)
    master = gh(f"repos/{args.repo}/commits/master")["sha"]
    red_on_master = {name for name, _ in checks(args.repo, master)["fail"]}
    for key in ("fail", "pending"):
        for name, url in g[key]:
            note = "  (also red on master)" if name in red_on_master else ""
            print(f"  {key}: {name}{note}  {url}")
            if args.logs and key == "fail":
                print("\n".join("      " + ln for ln in job_errors(args.repo, url)))
    for _name, url in g["ok"]:
        if "vercel.com" in url:
            print(f"  vercel ok: {url}")


if __name__ == "__main__":
    main()
