import { describe, expect, it } from "vitest";
import { addDaysIso } from "./dates";
import { dueToday, heatmap, streak, successRate, thisWeekCount, weekStart, type Days, type Habit } from "./habits";

const TODAY = "2026-12-11"; // Friday; the week began Monday 7 Dec
const habit = (over: Partial<Habit> = {}): Habit => ({
  id: "h",
  name: "Read",
  color: "green",
  cadence: "daily",
  times_per_week: 3,
  target: 1,
  unit: "",
  sort_order: 0,
  created_at: "2026-11-01T00:00:00Z",
  updated_at: "",
  archived_at: null,
  ...over,
});
const days = (...pairs: [string, number][]): Days => new Map(pairs);
const run = (end: string, n: number, value = 1): [string, number][] => Array.from({ length: n }, (_, i) => [addDaysIso(end, -i), value]);

describe("weekStart", () => {
  it("is the Monday of the week", () => {
    expect(weekStart("2026-12-11")).toBe("2026-12-07");
    expect(weekStart("2026-12-07")).toBe("2026-12-07");
    expect(weekStart("2026-12-13")).toBe("2026-12-07"); // Sunday
  });
});

describe("daily streaks", () => {
  it("counts back from today when today is done", () => {
    expect(streak(habit(), days(...run(TODAY, 5)), TODAY)).toMatchObject({ current: 5, unit: "day" });
  });
  it("keeps yesterday's run alive while today is still open", () => {
    expect(streak(habit(), days(...run("2026-12-10", 4)), TODAY).current).toBe(4);
  });
  it("breaks after a missed day", () => {
    expect(streak(habit(), days(...run("2026-12-09", 4)), TODAY).current).toBe(0);
  });
  it("remembers the best run", () => {
    expect(streak(habit(), days(...run("2026-11-20", 9), ...run(TODAY, 2)), TODAY)).toMatchObject({ current: 2, best: 9 });
  });
  it("a day only counts once the target is reached", () => {
    const water = habit({ target: 8, unit: "glasses" });
    expect(streak(water, days([TODAY, 8], ["2026-12-10", 5], ["2026-12-09", 8]), TODAY).current).toBe(1);
  });
});

describe("weekly streaks", () => {
  const gym = habit({ cadence: "weekly", times_per_week: 3 });
  it("counts finished weeks, plus this week once met", () => {
    const logs = days(
      ["2026-11-23", 1], ["2026-11-25", 1], ["2026-11-27", 1], // week of 23 Nov: met
      ["2026-11-30", 1], ["2026-12-02", 1], ["2026-12-04", 1], // week of 30 Nov: met
      ["2026-12-08", 1], // this week: 1 of 3 so far
    );
    expect(streak(gym, logs, TODAY)).toMatchObject({ current: 2, unit: "week" });
    logs.set("2026-12-09", 1);
    logs.set("2026-12-10", 1);
    expect(streak(gym, logs, TODAY).current).toBe(3);
  });
  it("a short week breaks it", () => {
    expect(streak(gym, days(["2026-11-30", 1], ["2026-12-02", 1]), TODAY).current).toBe(0);
  });
  it("tracks this week's count and whether it's still due", () => {
    const logs = days(["2026-12-07", 1], ["2026-12-09", 1]);
    expect(thisWeekCount(gym, logs, TODAY)).toBe(2);
    expect(dueToday(gym, logs, TODAY)).toBe(true);
    logs.set(TODAY, 1);
    expect(dueToday(gym, logs, TODAY)).toBe(false);
  });
});

describe("successRate", () => {
  it("daily: share of the last 30 days, or of the days since it began", () => {
    expect(successRate(habit(), days(...run(TODAY, 15)), TODAY)).toBeCloseTo(0.5);
    expect(successRate(habit({ created_at: "2026-12-07T00:00:00Z" }), days(...run(TODAY, 4)), TODAY)).toBeCloseTo(0.8);
  });
  it("weekly: share of finished weeks met, not counting this one", () => {
    const gym = habit({ cadence: "weekly", times_per_week: 1, created_at: "2026-11-16T00:00:00Z" });
    // weeks of 16 Nov, 23 Nov, 30 Nov are finished; two were met.
    expect(successRate(gym, days(["2026-11-17", 1], ["2026-12-01", 1], [TODAY, 1]), TODAY)).toBeCloseTo(2 / 3);
  });
});

describe("heatmap", () => {
  it("is weeks of Monday-first days, ending this week, with future days marked", () => {
    const cols = heatmap(habit({ target: 4 }), days([TODAY, 4], ["2026-12-10", 2], ["2026-12-09", 1]), TODAY, 3);
    expect(cols).toHaveLength(3);
    const last = cols[2];
    expect(last[0].day).toBe("2026-12-07");
    expect(last.map((c) => c.level)).toEqual([0, 0, 1, 2, 4, 0, 0]);
    expect(last.map((c) => c.future)).toEqual([false, false, false, false, false, true, true]);
  });
});
