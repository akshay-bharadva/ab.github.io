import { describe, expect, it } from "vitest";
import { daysFree, insights, promptAt } from "./urges";

describe("days free", () => {
  it("counts from the start, today included", () => {
    expect(daysFree("2026-12-14", [], "2026-12-14")).toEqual({ current: 1, thisYear: 1, longest: 1, total: 1, slips: 0 });
    expect(daysFree("2026-12-01", [], "2026-12-14").current).toBe(14);
  });
  it("a slip restarts the run but never erases the year", () => {
    const d = daysFree("2026-12-01", ["2026-12-10"], "2026-12-14");
    expect(d).toEqual({ current: 4, thisYear: 13, longest: 9, total: 14, slips: 1 });
  });
  it("a slip today means today isn't free, but the rest still counts", () => {
    expect(daysFree("2026-12-01", ["2026-12-14"], "2026-12-14")).toMatchObject({ current: 0, thisYear: 13, longest: 13 });
  });
  it("only this year counts towards the year", () => {
    expect(daysFree("2026-12-20", [], "2027-01-03")).toMatchObject({ current: 15, thisYear: 3 });
  });
  it("ignores slips before the start", () => {
    expect(daysFree("2026-12-10", ["2026-12-01"], "2026-12-14").slips).toBe(0);
  });
});

describe("insights", () => {
  const at = (day: number, hour: number) => new Date(2026, 11, day, hour).toISOString();
  const log = (day: number, hour: number, extra: Partial<{ acted: boolean; trigger: string; helped: string; after: number | null; before: number }> = {}) => ({ at: at(day, hour), before: 8, after: null, acted: false, trigger: "", helped: "", ...extra });
  it("waits for five urges", () => {
    expect(insights([log(1, 22), log(2, 22)])).toBeNull();
  });
  it("names risky times only when clear", () => {
    // 11–14 Dec 2026: Fri, Sat, Sun, Mon; 12 Dec is a Saturday.
    const i = insights([log(12, 22), log(12, 23), log(12, 21), log(11, 9), log(14, 13)])!;
    expect(i.riskyPart).toBe("in the evening");
    expect(i.riskyDay).toBe("Saturdays");
    const even = insights([log(7, 1), log(8, 7), log(9, 13), log(10, 19), log(11, 2)])!;
    expect([even.riskyPart, even.riskyDay]).toEqual([null, null]);
  });
  it("finds repeated triggers and what helps, best first", () => {
    const i = insights([
      log(1, 9, { trigger: "Bored", helped: "Walk", after: 3 }),
      log(2, 9, { trigger: "bored ", helped: "walk", after: 4 }),
      log(3, 9, { trigger: "Stress", helped: "Music", acted: true, after: 8 }),
      log(4, 9, { trigger: "stress", helped: "music", after: 5 }),
      log(5, 9, { trigger: "Tired", helped: "Shower", after: null }),
    ])!;
    expect(i.triggers.map((t) => [t.label, t.n])).toEqual([["Bored", 2], ["Stress", 2]]);
    expect(i.helps.map((h) => [h.label, h.held, h.used])).toEqual([["Walk", 2, 2], ["Music", 1, 2]]);
    expect([i.count, i.held, i.drop]).toEqual([5, 4, 3]);
  });
});

describe("surfing", () => {
  it("moves through the prompts", () => {
    expect(promptAt(0)).toMatch(/^Notice/);
    expect(promptAt(45)).toMatch(/^Where/);
    expect(promptAt(3600)).toMatch(/^Rate it again/);
  });
});
