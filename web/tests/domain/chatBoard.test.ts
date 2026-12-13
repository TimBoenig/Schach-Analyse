// Chat vs Bot points across games: stream, week, regulars, place 1.
import { describe, expect, it } from "vitest";

import { addPoints, freshBoard, noteViewer, readBoard, regulars, STREAM_GAP_MS, streamLeader, streamTop, weekKey, weekTop } from "../../src/domain/chatBoard";

const T = new Date(2026, 11, 13, 20, 0).getTime(); // Sunday evening, ISO week 50

describe("chatBoard", () => {
  it("names ISO weeks across a year end", () => {
    expect(weekKey(T)).toBe("2026-W50");
    expect(weekKey(new Date(2026, 11, 14, 9).getTime())).toBe("2026-W51");
    expect(weekKey(new Date(2027, 0, 1, 12).getTime())).toBe("2026-W53");
    expect(weekKey(new Date(2025, 11, 29, 12).getTime())).toBe("2026-W01");
  });

  it("keeps week points over streams, starts stream points fresh after a long pause", () => {
    const b = freshBoard(T);
    noteViewer(b, "a", "Anna", T);
    noteViewer(b, "b", "Ben", T);
    addPoints(b, ["a"], 3, T);
    addPoints(b, ["b"], 2, T);
    expect(streamLeader(b)).toBe("a");
    addPoints(b, ["b"], 2, T + 1000);
    expect(streamLeader(b)).toBe("b");
    expect(streamTop(b, 5)).toEqual([{ name: "Ben", pts: 4 }, { name: "Anna", pts: 3 }]);

    const later = T + STREAM_GAP_MS + 60_000; // still Sunday, week 50
    noteViewer(b, "a", "Anna", later);
    addPoints(b, ["a"], 1, later);
    expect(streamTop(b, 5)).toEqual([{ name: "Anna", pts: 1 }]);
    expect(weekTop(b, 5, later).map((l) => l.pts)).toEqual([4, 4]);
    // Anna came back, Ben did not vote this stream.
    expect(regulars(b, 5)).toEqual([{ name: "Anna", pts: 2 }]);
    noteViewer(b, "a", "Anna", later + 5000);
    expect(regulars(b, 5)).toEqual([{ name: "Anna", pts: 2 }]);
  });

  it("survives storage round trips and broken storage", () => {
    const b = freshBoard(T);
    noteViewer(b, "a", "Anna", T);
    addPoints(b, ["a"], 5, T);
    expect(streamTop(readBoard(JSON.stringify(b), T), 1)).toEqual([{ name: "Anna", pts: 5 }]);
    expect(readBoard("{broken", T).stream).toEqual({});
    expect(readBoard(JSON.stringify({ stream: {} }), T).weeks).toEqual({});
  });

  it("forgets weeks and viewers older than eight weeks", () => {
    const b = freshBoard(T);
    noteViewer(b, "a", "Anna", T);
    addPoints(b, ["a"], 5, T);
    const much = T + 9 * 7 * 86_400_000;
    noteViewer(b, "c", "Cleo", much);
    expect(Object.keys(b.weeks)).toEqual([]);
    expect(b.names).toEqual({ c: "Cleo" });
  });
});
