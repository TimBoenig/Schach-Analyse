// Lucena's chat: free questions find their topic in German and English, and
// the answers are built from the player's numbers without making any up.
import { describe, expect, it } from "vitest";

import { findOpening, normalize, understand } from "../../src/domain/coach/chat";
import { STARTERS, TOPICS } from "../../src/domain/coach/lines/chat";
import { EMPTY_COACH_PROFILE } from "../../src/domain/coachProfile";
import type { PlayerProfile } from "../../src/domain/profile";
import { type ChatData, reply } from "../../src/ui/chat/answers";

describe("understand", () => {
  it("finds every topic from its own question, in both languages", () => {
    for (const tp of TOPICS) for (const q of tp.ask) expect([q, understand(q).topic]).toEqual([q, tp.id]);
  });

  it("reads free wording, compounds and typos", () => {
    const topic = (q: string) => understand(q).topic;
    expect(topic("wo liegen denn meine Schwaechen")).toBe("weaknesses");
    expect(topic("Ich stelle ständig Figuren ein, wie oft passiert das?")).toBe("blunders");
    expect(topic("hab ich eine Endspielschwäche?")).toBe("phases");
    expect(topic("wie ist mein raiting")).toBe("rating");
    expect(topic("what should I practise")).toBe("training");
    expect(topic("am i improving lately")).toBe("form");
    expect(topic("Verliere ich oft auf Zeit?")).toBe("time");
  });

  it("does not guess when nothing is recognised", () => {
    expect(understand("Wie wird das Wetter morgen in Hamburg").topic).toBeNull();
    expect(understand("").topic).toBeNull();
  });

  it("reads colour and phase, and keeps the topic for a follow-up", () => {
    expect(understand("Welche Eröffnungen spiele ich mit Schwarz?")).toMatchObject({ topic: "openings", color: "black" });
    expect(understand("und mit Weiß?", "openings")).toMatchObject({ topic: "openings", color: "white" });
    expect(understand("und mit Weiß?", "rating")).toMatchObject({ topic: "colors", color: "white" });
    expect(understand("Wie gut ist mein Endspiel?")).toMatchObject({ topic: "phases", phase: "endgame" });
  });

  it("offers the other topics a question touches", () => {
    expect(understand("Meine Schwächen in der Eröffnung").others).toContain("openings");
  });

  it("normalises umlauts and punctuation", () => {
    expect(normalize("Größte Schwächen?!")).toBe("groesste schwaechen");
  });
});

describe("findOpening", () => {
  const list = [
    { name: "Sicilian Defense", de: "Sizilianische Verteidigung", games: 12 },
    { name: "Queen's Gambit Declined", de: "Abgelehntes Damengambit", games: 4 },
    { name: "Queen's Gambit", de: "Damengambit", games: 9 },
    { name: "Caro-Kann Defense", de: "Caro-Kann-Verteidigung", games: 2 },
  ];
  const find = (q: string) => findOpening(q, list, (o) => [o.name, o.de])?.name ?? null;

  it("finds an opening by one telling word in either language", () => {
    expect(find("Wie läuft mein Sizilianisch?")).toBe("Sicilian Defense");
    expect(find("how is my sicilian")).toBe("Sicilian Defense");
    expect(find("caro kann?")).toBe("Caro-Kann Defense");
  });

  it("prefers the full name, then the most played", () => {
    expect(find("Wie läuft das Damengambit")).toBe("Queen's Gambit");
    expect(find("abgelehntes Damengambit")).toBe("Queen's Gambit Declined");
  });

  it("ignores words every opening has", () => {
    expect(find("Wie laufen meine Eröffnungen in der Verteidigung")).toBeNull();
  });
});

const profile = (over: Partial<PlayerProfile> = {}): PlayerProfile => ({
  usernames: ["tim"],
  total_games: 40,
  analyzed_games: 30,
  is_empty: false,
  overview: { wins: 20, draws: 4, losses: 16, score_pct: 55, avg_accuracy: 78.4, quality_counts: { Blunder: 45, Brilliant: 2, Great: 5 } },
  skills: [],
  strengths: [],
  weaknesses: [{ key: "endgame", title: "Endspiel", text: "Im Endspiel verlierst du am meisten.", category: "Fähigkeit", strength: 1 }],
  style: null,
  patterns: [],
  openings_best: [],
  openings_worst: [],
  trends: {},
  breakdowns: {},
  training_plan: [],
  exercises: [],
  recent_games: [],
  error_series: [],
  facts: [],
  rating: null,
  strength: null,
  deep: null,
  openings: null,
  moves: null,
  error_patterns: null,
  statistics: {},
  ...over,
});

const data = (over: Partial<ChatData> = {}): ChatData => {
  const p = "profile" in over ? over.profile! : profile();
  return { name: "Tim", profile: p, current: p, previous: null, period: "Letzte 90 Tage", coach: EMPTY_COACH_PROFILE, streak: null, today: null, liga: null, ...over };
};
const ask = (q: string, d = data()) => reply(understand(q), q, d);
const textOf = (r: ReturnType<typeof reply>) => [...r.paras, ...r.points.map((p) => `${p.head ?? ""} ${p.text}`)].join(" ");

describe("reply", () => {
  it("answers from the player's numbers and names its basis", () => {
    const r = ask("Wie oft patze ich?");
    expect(textOf(r)).toContain("1,50 Patzer pro Partie");
    expect(r.basis).toContain("Letzte 90 Tage");
    expect(r.basis).toContain("40 Partien");
  });

  it("lists the tested weaknesses", () => {
    expect(textOf(ask("Was sind meine größten Schwächen?"))).toContain("Im Endspiel verlierst du am meisten.");
  });

  it("asks for games or an analysis instead of inventing numbers", () => {
    const none = ask("Wie oft patze ich?", data({ profile: null }));
    expect(none.links.map((l) => l.route)).toContainEqual({ view: "games", import: true });
    expect(none.basis).toBe("");
    const unanalysed = ask("Wie oft patze ich?", data({ profile: profile({ is_empty: true, analyzed_games: 0 }) }));
    expect(textOf(unanalysed)).toContain("analysiert");
    expect(textOf(unanalysed)).not.toContain("Patzer pro Partie");
  });

  it("says so when it did not understand, and offers questions", () => {
    const r = ask("Wie wird das Wetter?");
    expect(r.paras[0]).toContain("nicht sicher verstanden");
    expect(r.more).toEqual([...STARTERS]);
  });

  it("says so when a topic has no data yet", () => {
    expect(ask("Bringe ich Gewinnstellungen nach Hause?").paras[0]).toContain("zu wenig");
  });

  it("knows an opening the player does not play", () => {
    const r = ask("Was ist die Idee der Sizilianischen Verteidigung?");
    expect(r.paras[0]).toContain("Sizilianische Verteidigung");
    expect(r.points.length).toBeGreaterThan(2);
  });

  it("has an answer for every topic without crashing on an empty profile", () => {
    for (const tp of TOPICS) {
      const r = reply({ topic: tp.id, others: [], color: null, phase: null }, "", data());
      expect([tp.id, r.paras.length > 0]).toEqual([tp.id, true]);
    }
  });
});
