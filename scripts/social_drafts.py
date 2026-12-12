#!/usr/bin/env python3
"""Social pipeline at a glance: open drafts with their auto-post time, open errors, last runs. Read-only.

Usage: python scripts/social_drafts.py [--all]
--all also lists closed drafts (posted or vetoed) of the last 20. Needs `gh` signed in.
Auto mode posts a draft that is still open SOCIAL_AUTO_DELAY_HOURS (4) after creation.
"""

import argparse
import json
import subprocess
import sys
from datetime import datetime, timedelta, timezone

REPO = "TimBoenig/Schach-Analyse"
AUTO_DELAY = timedelta(hours=4)  # keep in step with SOCIAL_AUTO_DELAY_HOURS in social.yml


def gh(path: str):
    out = subprocess.run(["gh", "api", path], capture_output=True, text=True, encoding="utf-8")
    if out.returncode:
        sys.exit(f"gh api {path} failed: {out.stderr.strip()}")
    return json.loads(out.stdout)


def local(ts: str) -> str:
    return datetime.fromisoformat(ts.replace("Z", "+00:00")).astimezone().strftime("%d.%m. %H:%M")


def main() -> None:
    ap = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    ap.add_argument("--all", action="store_true")
    ap.add_argument("--repo", default=REPO)
    args = ap.parse_args()

    state = "all" if args.all else "open"
    drafts = gh(f"repos/{args.repo}/issues?labels=social&state={state}&per_page=20")
    now = datetime.now(timezone.utc)
    print(f"drafts ({state}): {len(drafts)}")
    for d in drafts:
        labels = {lb["name"] for lb in d["labels"]} - {"social"}
        created = datetime.fromisoformat(d["created_at"].replace("Z", "+00:00"))
        if d["state"] == "closed":
            status = "posted" if "gepostet" in labels else "vetoed/closed"
        elif "freigegeben" in labels:
            status = "approved, next slot"
        else:
            due = created + AUTO_DELAY
            status = (
                "auto-posts next slot" if due <= now else f"veto until {local(due.isoformat())}"
            )
        extra = f" [{','.join(sorted(labels))}]" if labels else ""
        print(f"  #{d['number']} {local(d['created_at'])} {status}{extra}  {d['title'][:60]}")

    errors = gh(f"repos/{args.repo}/issues?labels=social-fehler&state=open&per_page=10")
    print(f"open errors: {len(errors)}")
    for e in errors:
        print(f"  #{e['number']} {local(e['updated_at'])}  {e['title'][:70]}  {e['html_url']}")

    runs = gh(f"repos/{args.repo}/actions/workflows/social.yml/runs?per_page=5")["workflow_runs"]
    print("last runs:")
    for r in runs:
        print(
            f"  {local(r['created_at'])} {r['event']:<17} {r['conclusion'] or r['status']}  {r['html_url']}"
        )


if __name__ == "__main__":
    main()
