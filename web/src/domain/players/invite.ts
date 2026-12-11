// The invite link of a league: the public account names of its players, packed
// into the address itself. No server is involved; whoever opens the link decides
// whether to add them.
//
// Format: players separated by ",", a player's accounts by "~", an account as
// "l:name" (Lichess) or "c:name" (Chess.com). The inviter comes first.

import type { PlayerAccount } from "./models";

/** More players than this are cut: a link is typed by nobody, but opened by anybody. */
export const INVITE_MAX = 20;
const CODES = { l: "lichess", c: "chesscom" } as const;
// Both sites allow letters, digits, "-" and "_" only.
const ACCOUNT = /^([lc]):([A-Za-z0-9_-]{1,30})$/;

export function encodeInvite(people: PlayerAccount[][]): string {
  return people
    .map((accounts) =>
      accounts
        .filter((a) => a.source !== "other" && ACCOUNT.test(`l:${a.username}`))
        .map((a) => `${a.source === "lichess" ? "l" : "c"}:${a.username}`)
        .join("~"),
    )
    .filter(Boolean)
    .slice(0, INVITE_MAX)
    .join(",");
}

/** The players of a link; anything that is not a valid account name is dropped. */
export function parseInvite(text: string): PlayerAccount[][] {
  return text
    .split(",")
    .map((p) =>
      p.split("~").flatMap((a): PlayerAccount[] => {
        const m = ACCOUNT.exec(a);
        return m ? [{ source: CODES[m[1] as "l" | "c"], username: m[2] }] : [];
      }),
    )
    .filter((accounts) => accounts.length)
    .slice(0, INVITE_MAX);
}
