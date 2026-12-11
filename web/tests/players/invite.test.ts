import { describe, expect, it } from "vitest";

import { encodeInvite, INVITE_MAX, parseInvite } from "../../src/domain/players";

describe("invite link", () => {
  it("carries the online accounts of every player and nothing else", () => {
    const people = [
      [
        { source: "chesscom" as const, username: "tim_b" },
        { source: "lichess" as const, username: "Tim-B" },
      ],
      [{ source: "lichess" as const, username: "lena99" }],
      [{ source: "other" as const, username: "Opa Karl" }],
    ];
    const link = encodeInvite(people);
    expect(link).toBe("c:tim_b~l:Tim-B,l:lena99");
    expect(parseInvite(link)).toEqual(people.slice(0, 2));
  });

  it("drops whatever is not an account name and caps the number of players", () => {
    expect(parseInvite("l:ok,x:nope,l:<script>,c:a b,,c:fine~l:%3Cb%3E")).toEqual([[{ source: "lichess", username: "ok" }], [{ source: "chesscom", username: "fine" }]]);
    expect(parseInvite("")).toEqual([]);
    expect(parseInvite(Array.from({ length: 50 }, (_, i) => `l:p${i}`).join(","))).toHaveLength(INVITE_MAX);
  });
});
