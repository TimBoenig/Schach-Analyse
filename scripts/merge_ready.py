#!/usr/bin/env python3
"""Merge every ready pull request in one round, with one Vercel production build at the end.

Usage: python scripts/merge_ready.py --dry-run   show what would be merged and why others are skipped
       python scripts/merge_ready.py             merge for real
       python scripts/merge_ready.py --selftest  check the selection rules

A PR is merged only when it is not a draft, has no Supabase migration (production DB = Tim's own
go-ahead), GitHub sees no conflict, every check except Vercel is green, and tsc + tests + build pass
locally on master with all ready PRs merged together. The Vercel preview check is not required: it
fails on the daily build limit, and the local build replaces it.
All merges but the last carry "[skip vercel]" in the squash title, which web/vercel.json's
ignoreCommand skips, so Vercel builds production once, from the last merge.
Needs gh signed in, git, and Node/npm for the local build (runs in a temporary git worktree).
"""

import argparse
import json
import subprocess
import sys
import tempfile
import time
from pathlib import Path

from pr_status import REPO, checks, gh

ROOT = Path(__file__).resolve().parent.parent
SKIP_MARK = "[skip vercel]"
MIGRATION_DIRS = ("web/supabase/migrations/", "supabase/migrations/")
IGNORED_CHECKS = {"Vercel"}  # replaced by the local build, see docstring


def reason_to_skip(pr: dict) -> str | None:
    """Why a PR must not be merged this round, None when it may. pr: number, draft, mergeable,
    files (paths), fail / pending (check names)."""
    if pr["draft"]:
        return "Draft"
    migs = [f for f in pr["files"] if f.startswith(MIGRATION_DIRS)]
    if migs:
        return f"DB-Migration ({', '.join(migs)}) braucht Tims Freigabe"
    if pr["mergeable"] is False:
        return "Merge-Konflikt mit master"
    fail = [c for c in pr["fail"] if c not in IGNORED_CHECKS]
    if fail:
        return f"Checks rot: {', '.join(fail)}"
    pending = [c for c in pr["pending"] if c not in IGNORED_CHECKS]
    if pending:
        return f"Checks laufen noch: {', '.join(pending)}"
    return None


def merge_titles(prs: list[dict]) -> list[str]:
    """Squash titles in merge order; all but the last skip the Vercel build."""
    return [
        f"{p['title']} (#{p['number']})" + ("" if i == len(prs) - 1 else f" {SKIP_MARK}")
        for i, p in enumerate(prs)
    ]


def selftest() -> None:
    base = {"number": 1, "draft": False, "mergeable": True, "files": ["web/src/a.ts"],
            "fail": [], "pending": []}  # fmt: skip
    assert reason_to_skip(base) is None
    assert reason_to_skip({**base, "draft": True}) == "Draft"
    assert "DB-Migration" in reason_to_skip({**base, "files": ["web/supabase/migrations/x.sql"]})
    assert "Konflikt" in reason_to_skip({**base, "mergeable": False})
    # GitHub sometimes leaves mergeable null for long; the local merge on master still catches conflicts
    assert reason_to_skip({**base, "mergeable": None}) is None
    assert reason_to_skip({**base, "fail": ["Vercel"], "pending": ["Vercel"]}) is None
    assert "rot" in reason_to_skip({**base, "fail": ["Vercel", "macos-latest · Python 3.11"]})
    assert "laufen" in reason_to_skip({**base, "pending": ["lint"]})
    # migration beats a green PR, draft beats everything
    assert reason_to_skip({**base, "draft": True, "mergeable": False}) == "Draft"
    titles = merge_titles([{"title": "A", "number": 1}, {"title": "B", "number": 2}])
    assert titles == [f"A (#1) {SKIP_MARK}", "B (#2)"]
    assert merge_titles([{"title": "A", "number": 1}]) == ["A (#1)"]
    vercel = json.loads((ROOT / "web/vercel.json").read_text(encoding="utf-8"))
    assert SKIP_MARK in vercel.get("ignoreCommand", ""), "web/vercel.json lacks the ignoreCommand"
    print("selftest ok")


def git(*args: str, cwd: Path = ROOT, check: bool = True) -> subprocess.CompletedProcess:
    out = subprocess.run(["git", *args], cwd=cwd, capture_output=True, text=True, encoding="utf-8")
    if check and out.returncode:
        sys.exit(f"git {' '.join(args)} failed: {out.stderr.strip()}")
    return out


def pr_info(repo: str, pr: dict) -> dict:
    n = pr["number"]
    full = gh(f"repos/{repo}/pulls/{n}")
    for _ in range(5):  # GitHub computes mergeable lazily after master moves
        if full["mergeable"] is not None:
            break
        time.sleep(3)
        full = gh(f"repos/{repo}/pulls/{n}")
    files, page = [], 1
    while True:
        batch = gh(f"repos/{repo}/pulls/{n}/files?per_page=100&page={page}")
        files += [f["filename"] for f in batch] + [f.get("previous_filename", "") for f in batch]
        if len(batch) < 100:
            break
        page += 1
    g = checks(repo, full["head"]["sha"])
    return {
        "number": n, "title": full["title"], "draft": full["draft"], "sha": full["head"]["sha"],
        "mergeable": full["mergeable"], "files": [f for f in files if f],
        "fail": [c for c, _ in g["fail"]], "pending": [c for c, _ in g["pending"]],
    }  # fmt: skip


def build_ok(tree: Path) -> bool:
    web = tree / "web"
    npm = subprocess.run(["npm", "ci", "--no-audit", "--no-fund"], cwd=web, capture_output=True,
                         text=True, shell=sys.platform == "win32")  # fmt: skip
    if npm.returncode:
        print("  npm ci fehlgeschlagen:\n" + npm.stderr[-1500:])
        return False
    res = subprocess.run(
        [sys.executable, str(tree / "scripts/check_web.py"), "tsc", "test", "build"]
    )
    return res.returncode == 0


def combine(tree: Path, prs: list[dict], skipped: list) -> list[dict]:
    """Reset the worktree to master and merge the PRs; those that conflict go to skipped."""
    git("reset", "--hard", "origin/master", cwd=tree)
    kept = []
    for p in prs:
        if git("merge", "--no-edit", "-q", f"pr/{p['number']}", cwd=tree, check=False).returncode:
            git("merge", "--abort", cwd=tree, check=False)
            skipped.append((p, "Konflikt beim lokalen Merge auf master (mit master oder einem anderen PR dieser Runde)"))
        else:
            kept.append(p)
    return kept


def local_check(prs: list[dict], skipped: list) -> list[dict]:
    """PRs whose combined state on master passes tsc, tests and build; culprits go to skipped."""
    if not prs:
        return []
    git("fetch", "-q", "origin", "master",
        *[f"+pull/{p['number']}/head:pr/{p['number']}" for p in prs])  # fmt: skip
    with tempfile.TemporaryDirectory() as tmp:
        tree = Path(tmp) / "tree"
        git("worktree", "add", "-q", "--detach", str(tree), "origin/master")
        try:
            kept = combine(tree, prs, skipped)
            if not kept:  # all conflicted locally: no build needed
                return []
            names = ", ".join(f"#{p['number']}" for p in kept)
            print(f"Lokaler Build mit {names} ...")
            if build_ok(tree):
                return kept
            print("Gemeinsamer Build rot, prüfe jeden PR einzeln ...")
            alone = []
            for p in kept:
                combine(tree, [p], skipped)
                if build_ok(tree):
                    alone.append(p)
                else:
                    skipped.append((p, "tsc/Tests/Build rot"))
            kept = combine(tree, alone, skipped)
            if kept and not build_ok(tree):
                skipped += [(p, "nur zusammen mit anderen PRs rot") for p in kept]
                return []
            return kept
        finally:
            git("worktree", "remove", "--force", str(tree), cwd=ROOT, check=False)


def main() -> None:
    ap = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    ap.add_argument("--dry-run", action="store_true", help="check everything, merge nothing")
    ap.add_argument("--repo", default=REPO)
    ap.add_argument("--selftest", action="store_true")
    args = ap.parse_args()
    if args.selftest:
        return selftest()

    skipped, ready = [], []
    for pr in sorted(
        gh(f"repos/{args.repo}/pulls?state=open&per_page=100"), key=lambda p: p["number"]
    ):
        info = pr_info(args.repo, pr)
        why = reason_to_skip(info)
        (skipped.append((info, why)) if why else ready.append(info))
    ready = local_check(ready, skipped)

    merged = []
    for i, (p, title) in enumerate(zip(ready, merge_titles(ready), strict=True)):
        if args.dry_run:
            merged.append((p, title))
            continue
        out = subprocess.run(
            ["gh", "api", "-X", "PUT", f"repos/{args.repo}/pulls/{p['number']}/merge",
             "-f", "merge_method=squash", "-f", f"commit_title={title}", "-f", f"sha={p['sha']}"],
            capture_output=True, text=True, encoding="utf-8",
        )  # fmt: skip
        if out.returncode:
            skipped.append((p, f"Merge abgelehnt: {out.stdout.strip() or out.stderr.strip()}"))
            if i == len(ready) - 1 and merged:
                print("WARNUNG: letzter Merge (der mit Build) fehlgeschlagen; in Vercel 'Redeploy' "
                      "auf master klicken, sonst baut erst der nächste normale Merge.")  # fmt: skip
        else:
            merged.append((p, title))

    head = "Würde mergen" if args.dry_run else "Gemergt"
    print(f"\n{head} ({len(merged)}):")
    for p, title in merged:
        print(f"  #{p['number']} {title}")
    print(f"Übersprungen ({len(skipped)}):")
    for p, why in sorted(skipped, key=lambda s: s[0]["number"]):
        print(f"  #{p['number']} {p['title'][:60]}: {why}")
    if merged:
        print(f"Vercel-Produktionsbuild: 1 (von #{merged[-1][0]['number']})")


if __name__ == "__main__":
    main()
