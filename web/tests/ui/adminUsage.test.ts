// Admin usage numbers: change against the period before, and hints only where the numbers carry them.
import { describe, expect, it } from "vitest";

import type { AdminActivity, AdminFunnel } from "../../src/app/adminApi";
import { activityHints, change, visitorHints } from "../../src/ui/admin/AdminPanel";

const funnel = (over: Partial<AdminFunnel> = {}): AdminFunnel => ({
  days: 30,
  from: "2026-11-12",
  to: "2026-12-11",
  all: { visitors: 100, landing: 60, import: 30, analysed: 20, signup: 5 },
  landing: { visitors: 60, import: 30, analysed: 20, signup: 5, converted: 22 },
  accounts: 5,
  byDay: [],
  sources: [],
  devices: [
    { device: "phone", visitors: 70, landing: 40, converted: 8, tracked: 40, bounced: 30 },
    { device: "desktop", visitors: 30, landing: 20, converted: 14, tracked: 20, bounced: 4 },
  ],
  areasSince: "2026-11-12",
  ...over,
});

describe("admin usage", () => {
  it("shows the change against the period before, nothing without a base", () => {
    expect(change(125, 100)).toContain("+25");
    expect(change(80, 100)).toContain("-20");
    expect(change(5, 0)).toBe("");
    expect(change(5, undefined)).toBe("");
  });

  it("points at the phone when it converts clearly worse, and at a high bounce", () => {
    const hints = visitorHints(funnel()).join("\n");
    expect(hints).toMatch(/20 %.*70 %/);
    expect(hints).toMatch(/57 %/);
  });

  it("keeps quiet on the older SQL function without device details", () => {
    const hints = visitorHints(funnel({ devices: [{ device: "phone", visitors: 70 }], areasSince: undefined })).join("\n");
    expect(hints).not.toMatch(/Handy|verlassen/);
  });
});

describe("account regularity hints", () => {
  const act = (over: Partial<AdminActivity> = {}): AdminActivity => ({
    since: "2026-11-01",
    accounts: 10,
    dau: 1,
    wau: 3,
    mau: 6,
    avgDaily28: 0.5,
    activeDays: { d1: 4, d2_3: 1, d4_7: 1, d8_14: 0, d15: 0 },
    lastSeen: { today: 1, week: 2, month: 3, gone: 4, never: 0 },
    byDay: [],
    cohorts: [
      { week: "2026-11-16", size: 4, back: [1, 0, null, null] },
      { week: "2026-11-23", size: 2, back: [1, null, null, null] },
      { week: "2026-12-07", size: 3, back: [null, null, null, null] },
    ],
    ...over,
  });

  it("names one-day accounts, week-1 return over finished weeks only, and gone accounts", () => {
    const hints = activityHints(act()).join("\n");
    expect(hints).toMatch(/67 %.*einem Tag/);
    expect(hints).toMatch(/33 %/); // 2 of 6 in finished weeks; the running week is left out
    expect(hints).toMatch(/4 Konten/);
  });

  it("stays quiet with too few accounts", () => {
    expect(activityHints(act({ mau: 2, accounts: 3, cohorts: [] }))).toEqual([]);
  });
});
