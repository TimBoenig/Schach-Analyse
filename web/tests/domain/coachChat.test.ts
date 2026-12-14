// Lucena's chat: free questions find their topic in German and English, and
// the answers are built from the player's numbers without making any up.
import { describe, expect, it } from "vitest";

import { findOpening, normalize, periodOf, understand, type Understood } from "../../src/domain/coach/chat";
import { STARTERS, TOPICS } from "../../src/domain/coach/lines/chat";
import { EMPTY_COACH_PROFILE } from "../../src/domain/coachProfile";
import type { PlayerProfile } from "../../src/domain/profile";
import { findPeople, findPerson, people, personFacts, results, runs } from "../../src/domain/coach/person";
import type { RawGame } from "../../src/domain/metrics/models";
import type { TrackedPlayer } from "../../src/domain/players";
import { type ChatData, reply } from "../../src/ui/chat/answers";
import { CHAT_MAX, parseChat } from "../../src/ui/chat/store";

const NONE: Understood = { topic: null, others: [], color: null, phase: null, period: null, follow: false, back: false };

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

  it("reads a named period and marks follow-ups", () => {
    expect(periodOf("Wie lief es in den letzten 30 Tagen?")).toBe("Last 30 Days");
    expect(periodOf("und in den letzten 2 Monaten")).toBe("Last 90 Days");
    expect(periodOf("diese Woche")).toBe("Last 7 Days");
    expect(periodOf("letzten Monat")).toBe("Last 30 Days");
    expect(periodOf("dieses Jahr")).toBe("This Year");
    expect(periodOf("Was habe ich heute gespielt")).toBe("Last 24 Hours");
    expect(periodOf("im gesamten Zeitraum")).toBe("All Time");
    expect(periodOf("Wie war meine letzte Partie?")).toBeNull();
    expect(periodOf("in den letzten Wochen")).toBeNull();
    expect(understand("und diese Woche?", "rating")).toMatchObject({ topic: "rating", period: "Last 7 Days", follow: true });
    expect(understand("und mit Schwarz?")).toMatchObject({ follow: true, back: false });
    expect(understand("Welche Eröffnungen spielt er?")).toMatchObject({ topic: "openings", follow: false, back: true });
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
  return { name: "Tim", profile: p, current: p, previous: null, period: "Letzte 90 Tage", date: "All Time", coach: EMPTY_COACH_PROFILE, streak: null, today: null, liga: null, games: [], usernames: ["tim"], players: [], ...over };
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
      const r = reply({ ...NONE, topic: tp.id }, "", data());
      expect([tp.id, r.paras.length > 0]).toEqual([tp.id, true]);
    }
  });
});

// ---------- people and the kept conversation ----------

let id = 0;
const game = (white: string, black: string, result: string, opening = "Sicilian Defense: Najdorf Variation", date = "2026.12.01"): RawGame =>
  ({ id: `g${++id}`, white, black, result, opening, date, white_elo: white === "tim" ? 1500 : 1600, black_elo: black === "tim" ? 1500 : 1600, source: "lichess", speed_category: "Blitz" }) as unknown as RawGame;
const games: RawGame[] = [
  game("tim", "MaxPower", "1-0", "Italian Game: Giuoco Piano", "2026.12.05"),
  game("tim", "MaxPower", "1-0", "Italian Game", "2026.12.04"),
  game("MaxPower", "tim", "1-0", "Sicilian Defense: Najdorf Variation", "2026.12.03"),
  game("MaxPower", "tim", "1-0", "Sicilian Defense", "2026.12.02"),
  game("MaxPower", "someone", "1-0", "Ruy Lopez", "2026.11.20"),
  game("tim", "blitz", "0-1"),
  game("tim", "blitz", "0-1"),
];
const friend: TrackedPlayer = { id: "anna", name: "Anna", accounts: [{ source: "lichess", username: "anna_k" }], friend: true, hidden: false, added_at: 0, imported_at: null };

describe("people", () => {
  const list = people([friend], games, ["tim"]);

  it("finds a friend by name and an opponent by full username", () => {
    expect(findPerson("Wie spiele ich gegen Anna?", list)?.playerId).toBe("anna");
    expect(findPerson("how do I do against maxpower", list)?.name).toBe("MaxPower");
  });

  it("takes the start of a name or a typo, and asks back when several fit", () => {
    expect(findPerson("Wie spiele ich gegen Max?", list)?.name).toBe("MaxPower");
    expect(findPerson("gegen maxpowr", list)?.name).toBe("MaxPower");
    // Without "gegen" only a question without a topic is read that loosely.
    expect(findPerson("Was sind meine Max Schwächen", list)).toBeNull();
    expect(findPerson("und Max?", list, true)?.name).toBe("MaxPower");
    const two = people([friend], [...games, game("tim", "Maxi_99", "1-0")], ["tim"]);
    expect(findPeople("Wie spiele ich gegen Max?", two).map((p) => p.name)).toEqual(["MaxPower", "Maxi_99"]);
    expect(findPerson("Wie spiele ich gegen Max?", two)).toBeNull();
    expect(findPerson("Wie spiele ich gegen mit Weiß?", list)).toBeNull();
  });

  it("never takes a word Lucena listens for as a name", () => {
    expect(findPerson("Wie läuft mein Blitz?", list)).toBeNull();
  });

  it("counts the record by colour and opening, and what the person plays", () => {
    const f = personFacts(games, ["tim"], findPerson("maxpower", list)!);
    expect(f.h2h).toMatchObject({ games: 4, wins: 2, losses: 2 });
    expect(f.colors.map((c) => [c.label, c.games, c.score_pct])).toEqual([["white", 2, 100], ["black", 2, 0]]);
    expect(f.openings.map((o) => [o.label, o.score_pct])).toEqual([["Italian Game", 100], ["Sicilian Defense", 0]]);
    expect(f.theirs.white[0]).toMatchObject({ label: "Sicilian Defense", games: 2 });
  });

  it("answers a question about a person with record, tips and last games", () => {
    const r = ask("Wie spiele ich gegen MaxPower?", data({ games, players: [friend] }));
    const text = [textOf(r), ...r.tail].join(" ");
    expect(text).toContain("Gegen MaxPower hast du 4 Partien gespielt");
    expect(text).toContain("Mit Weiß läuft es gegen MaxPower deutlich besser");
    expect(text).toContain("Mit Weiß spielt MaxPower am häufigsten Sizilianische Verteidigung");
    expect(text).toContain("2026.12.05");
    expect(r.links[0].route).toEqual({ view: "analysis", gameId: "g1" });
    expect(r.basis).toContain("MaxPower");
  });

  it("goes on with the person before when the name is left out", () => {
    const d = data({ games, players: [friend] });
    const first = ask("Wie spiele ich gegen Max?", d);
    expect(first.person).toBe("MaxPower");
    const q = "und mit Schwarz?";
    const r = reply(understand(q, "colors"), q, d, { last: first.person!, earlier: first.person! });
    expect(textOf(r)).toContain("Mit Schwarz gegen MaxPower: 2 Partien, 0 % der Punkte.");
    expect(textOf(r)).toContain("MaxPower spielt mit Weiß am häufigsten Sizilianische Verteidigung");
    // After another topic, only "ihn"/"er" still points back to the person.
    expect(reply(understand(q), q, d, { last: null, earlier: "MaxPower" }).person).toBeUndefined();
    const him = "Welche Eröffnungen spielt er?";
    expect(reply(understand(him), him, d, { last: null, earlier: "MaxPower" }).person).toBe("MaxPower");
  });

  it("counts a person's record in a named period only", () => {
    const now = Date.now() / 1000;
    const dated = (score: string, daysAgo: number) => ({ ...game("tim", "MaxPower", score), date: undefined, timestamp: now - daysAgo * 86400 }) as unknown as RawGame;
    const d = data({ games: [dated("1-0", 2), dated("0-1", 60), dated("0-1", 70)] });
    expect(textOf(ask("Wie spiele ich gegen MaxPower in den letzten 7 Tagen?", d))).toContain("hast du 1 Partien gespielt: 1 Siege");
    expect(textOf(ask("Wie spiele ich gegen MaxPower?", d))).toContain("3 Partien");
  });

  it("asks back with the full names when a short one fits several", () => {
    const r = ask("Wie spiele ich gegen Max?", data({ games: [...games, game("tim", "Maxi_99", "1-0")] }));
    expect(r.asks).toEqual(["Wie spiele ich gegen MaxPower?", "Wie spiele ich gegen Maxi_99?"]);
    expect(r.person).toBeUndefined();
  });

  it("names the last losses and the winning and losing runs", () => {
    const list = results(games, ["tim"]);
    expect(list.map((r) => r.score)).toEqual([1, 1, 0, 0, 0, 0]);
    expect(runs(list)).toEqual({ wins: { n: 2, until: "2026.12.05" }, losses: { n: 4, until: "2026.12.03" }, now: { win: true, n: 2 } });
    const d = data({ games });
    expect(textOf(ask("Gegen wen habe ich zuletzt verloren?", d))).toContain("gegen MaxPower (1600) mit Schwarz");
    expect(textOf(ask("Was war meine längste Siegesserie?", d))).toContain("2 Siege am Stück, bis zum 2026.12.05");
  });

  it("lists frequent opponents without bots and the duels with friends", () => {
    const d = data({ games, players: [friend] });
    expect(textOf(ask("Wer sind meine häufigsten Gegner?", d))).toContain("Am häufigsten spielst du gegen MaxPower");
    expect(textOf(ask("Wie stehe ich gegen meine Freunde?", d))).toContain("Anna noch keine Partie gegeneinander");
  });

  it("tells how the games end", () => {
    const d = data({ profile: profile({ statistics: { win_term_counts: { Checkmate: 3, Time: 1 }, loss_term_counts: { Time: 4, Resignation: 2 } } }) });
    const r = ask("Wie enden meine Partien?", d);
    expect(textOf(r)).toContain("Schachmatt 3");
    expect(r.tail.join(" ")).toContain("67 % deiner Niederlagen kommen durch die Uhr");
  });
});

describe("kept conversation", () => {
  const answer = reply({ ...NONE, topic: "hello" }, "", data());

  it("reads back what was saved and keeps the last messages", () => {
    const messages = Array.from({ length: CHAT_MAX + 6 }, (_, i) => (i % 2 ? { from: "lucena", reply: answer } : { from: "me", text: `q${i}` }));
    const back = parseChat(JSON.stringify({ messages, lastTopic: "rating" }));
    expect(back.messages).toHaveLength(CHAT_MAX);
    expect(back.messages.at(-1)).toEqual({ from: "lucena", reply: answer });
    expect(back.lastTopic).toBe("rating");
  });

  it("keeps who an answer was about and the questions offered", () => {
    const withPerson = { ...answer, person: "MaxPower", asks: ["Wie spiele ich gegen MaxPower?"] };
    expect(parseChat(JSON.stringify({ messages: [{ from: "lucena", reply: withPerson }] })).messages[0]).toEqual({ from: "lucena", reply: withPerson });
  });

  it("drops broken or outdated entries instead of crashing", () => {
    expect(parseChat("{oops")).toEqual({ messages: [], lastTopic: null });
    const back = parseChat(JSON.stringify({ messages: [{ from: "lucena", reply: { paras: "x" } }, { from: "lucena", reply: { ...answer, more: ["gone", "rating"] } }], lastTopic: "gone" }));
    expect(back.messages).toEqual([{ from: "lucena", reply: { ...answer, more: ["rating"] } }]);
    expect(back.lastTopic).toBeNull();
  });
});
