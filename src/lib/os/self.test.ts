import { describe, expect, it } from "vitest";
import { filterTreats, goodStreak, hardWeek, minutesLabel, pick, type Treat } from "./self";

describe("pick", () => {
  const items = Array.from({ length: 10 }, (_, i) => ({ id: `id-${i}` }));
  it("is stable for a seed and varies between seeds", () => {
    expect(pick(items, "2026-12-14", 3)).toEqual(pick(items, "2026-12-14", 3));
    expect(pick(items, "2026-12-14", 3)).toHaveLength(3);
    const days = new Set(Array.from({ length: 7 }, (_, d) => pick(items, `2026-12-${10 + d}`, 1)[0].id));
    expect(days.size).toBeGreaterThan(1);
  });
  it("copes with fewer items than asked for", () => {
    expect(pick(items.slice(0, 2), "x", 5)).toHaveLength(2);
  });
});

describe("hardWeek", () => {
  const c = (day: string, mood: number) => ({ day, mood });
  it("needs three check-ins averaging 2.5 or less", () => {
    expect(hardWeek([c("2026-12-14", 1), c("2026-12-13", 2)], "2026-12-14")).toBe(false);
    expect(hardWeek([c("2026-12-14", 2), c("2026-12-12", 2), c("2026-12-09", 3)], "2026-12-14")).toBe(true);
    expect(hardWeek([c("2026-12-14", 2), c("2026-12-12", 3), c("2026-12-09", 3)], "2026-12-14")).toBe(false);
    expect(hardWeek([c("2026-12-14", 1), c("2026-12-12", 1), c("2026-12-07", 1)], "2026-12-14")).toBe(false); // 7th is 8 days back
  });
});

describe("goodStreak", () => {
  const g = (day: string, kind: "good" | "win" = "good") => ({ day, kind });
  it("counts days in a row, ending today or yesterday", () => {
    expect(goodStreak([g("2026-12-14"), g("2026-12-14"), g("2026-12-13"), g("2026-12-11")], "2026-12-14")).toBe(2);
    expect(goodStreak([g("2026-12-13"), g("2026-12-12")], "2026-12-14")).toBe(2);
    expect(goodStreak([g("2026-12-12")], "2026-12-14")).toBe(0);
    expect(goodStreak([g("2026-12-14", "win")], "2026-12-14")).toBe(0);
  });
  it("crosses month ends", () => {
    expect(goodStreak([g("2027-01-01"), g("2026-12-31"), g("2026-12-30")], "2027-01-01")).toBe(3);
  });
});

describe("treats", () => {
  const t = (name: string, minutes: number, cost: 0 | 1 | 2, energy: 1 | 2 | 3) => ({ id: name, name, minutes, cost, energy }) as Treat;
  const all = [t("tea", 10, 0, 1), t("walk", 30, 0, 2), t("dinner", 90, 2, 2)];
  it("filters by time, cost and effort", () => {
    expect(filterTreats(all, { maxMinutes: 30 }).map((x) => x.name)).toEqual(["tea", "walk"]);
    expect(filterTreats(all, { freeOnly: true, easyOnly: true }).map((x) => x.name)).toEqual(["tea"]);
    expect(filterTreats(all, {})).toHaveLength(3);
  });
  it("labels durations", () => {
    expect([minutesLabel(10), minutesLabel(60), minutesLabel(90)]).toEqual(["10 min", "1 h", "1 h 30 min"]);
  });
});
