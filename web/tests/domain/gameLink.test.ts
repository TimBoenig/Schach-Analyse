import { describe, expect, it } from "vitest";

import { parseGameLink } from "../../src/domain/gameLink";
import { parseHash, toHash } from "../../src/ui/router";

describe("game link from the browser extension", () => {
  it("reads lichess and chess.com links and round-trips through the router", () => {
    for (const hash of ["#/partie/lichess/Tim_B/AbCd1234", "#/partie/chesscom/tim-b/123456789"]) {
      const r = parseHash(hash);
      expect(r.view).toBe("gamelink");
      expect(toHash(r)).toBe(hash);
    }
  });

  it("rejects crafted links", () => {
    expect(parseGameLink(["other", "tim", "AbCd1234"])).toBeNull();
    expect(parseGameLink(["lichess", "tim", "short"])).toBeNull();
    expect(parseGameLink(["lichess", "<b>x", "AbCd1234"])).toBeNull();
    expect(parseGameLink(["chesscom", "tim", "12a"])).toBeNull();
    expect(parseGameLink(["chesscom", "%zz", "12"])).toBeNull();
    expect(parseGameLink([])).toBeNull();
  });
});
