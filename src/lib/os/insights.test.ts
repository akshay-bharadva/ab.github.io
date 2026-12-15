import { describe, expect, it } from "vitest";
import { addDaysIso } from "./dates";
import type { FocusSession } from "./focus";
import type { Habit, HabitLog } from "./habits";
import { comparisons, focusMinutes, moodByWeekday, moodSummary, moodTrend, sentence, urgeTimes, type Inputs } from "./insights";
import type { Checkin } from "./mind";
import type { Urge, UrgeLog } from "./urges";

const T = "2026-12-15";
const ts = "2026-01-01T00:00:00Z";
const ci = (day: string, mood: number): Checkin => ({ id: day, day, mood, energy: null, feelings: [], note: "", created_at: ts, updated_at: ts });
const habit = (id: string, name: string, extra: Partial<Habit> = {}): Habit => ({ id, name, color: "green", cadence: "daily", times_per_week: 3, target: 1, unit: "", sort_order: 0, created_at: "2026-11-01T09:00:00", updated_at: ts, archived_at: null, ...extra });
const log = (habit_id: string, day: string, value = 1): HabitLog => ({ id: `${habit_id}${day}`, habit_id, day, value, created_at: ts, updated_at: ts });
const urge = (id: string, archived_at: string | null = null): Urge => ({ id, name: id, goal: "quit", started_on: "2026-11-01", reasons: "", plan: "", sort_order: 0, created_at: ts, updated_at: ts, archived_at });
const ulog = (urge_id: string, at: string, acted = false): UrgeLog => ({ id: at, urge_id, at, before: 6, after: 3, acted, trigger: "", place: "", feeling: "", helped: "", surfed_seconds: null, plan_id: null, note: "", created_at: ts, updated_at: ts });
const focus = (start: string, min: number | null): FocusSession => ({ id: start, task_id: null, kind: "pomodoro", planned_min: 25, started_at: start, ended_at: min === null ? null : new Date(Date.parse(start) + min * 60000).toISOString(), note: "", created_at: ts, updated_at: ts });

// 20 days: mood 4 on even days (when "Walk" is done), 2 on odd days.
const days = Array.from({ length: 20 }, (_, i) => addDaysIso(T, -i));
const checkins = days.map((d, i) => ci(d, i % 2 ? 2 : 4));
const base: Inputs = { checkins, habits: [], habitLogs: [], focus: [], urges: [], urgeLogs: [] };

describe("mood over time", () => {
  it("gives every day, with a 7-day average once 4 of 7 days have check-ins", () => {
    const t = moodTrend([ci("2026-12-10", 3), ci("2026-12-12", 5), ci("2026-12-13", 4), ci("2026-12-15", 4)], T, 7);
    expect(t).toHaveLength(7);
    expect(t[0]).toEqual({ day: "2026-12-09", mood: null, avg: null });
    expect(t.at(-1)).toEqual({ day: T, mood: 4, avg: 4 });
    expect(t.find((p) => p.day === "2026-12-14")!.avg).toBeNull();
  });
  it("summarises the range against the one before", () => {
    const s = moodSummary(checkins, T, 10);
    expect(s).toEqual({ days: 10, mood: 3, previousDays: 10, previous: 3 });
    expect(moodSummary([ci(T, 5)], T, 10).previous).toBeNull();
  });
  it("averages per weekday, Monday first", () => {
    const w = moodByWeekday([ci("2026-12-14", 2), ci("2026-12-07", 4), ci("2026-12-13", 5)]); // Mon, Mon, Sun
    expect(w[0]).toEqual({ day: "Mon", mood: 3, n: 2 });
    expect(w[6]).toEqual({ day: "Sun", mood: 5, n: 1 });
    expect(w[3]).toEqual({ day: "Thu", mood: null, n: 0 });
  });
});

describe("days with vs without", () => {
  it("finds a clear habit pattern and says it plainly", () => {
    const logs = days.filter((_, i) => i % 2 === 0).map((d) => log("w", d));
    const [c] = comparisons({ ...base, habits: [habit("w", "Walk")], habitLogs: logs }, addDaysIso(T, -89));
    expect(c).toMatchObject({ label: "Walk", with: { mood: 4, n: 10 }, without: { mood: 2, n: 10 }, diff: 2, notable: true });
    expect(sentence(c)).toBe("On days you did “Walk”, your mood averaged 4, against 2 on other days (+2).");
  });
  it("only counts a habit's done days at its target, and days since it existed", () => {
    // Target 3: value 1 doesn't count. Made 5 days ago: too few days on one side.
    const logs = days.map((d) => log("r", d, 1));
    expect(comparisons({ ...base, habits: [habit("r", "Read", { target: 3 })], habitLogs: logs }, "2026-01-01")).toEqual([]);
    expect(comparisons({ ...base, habits: [habit("n", "New", { created_at: `${addDaysIso(T, -4)}T09:00:00` })], habitLogs: days.slice(0, 2).map((d) => log("n", d)) }, "2026-01-01")).toEqual([]);
    expect(comparisons({ ...base, habits: [habit("a", "Old", { archived_at: ts })], habitLogs: days.filter((_, i) => i % 2 === 0).map((d) => log("a", d)) }, "2026-01-01")).toEqual([]);
  });
  it("marks small gaps as no clear difference", () => {
    const flat = days.map((d, i) => ci(d, i % 4 === 0 ? 3 : i % 4 === 1 ? 4 : i % 4 === 2 ? 4 : 3));
    const logs = days.filter((_, i) => i % 2 === 0).map((d) => log("w", d));
    const [c] = comparisons({ ...base, checkins: flat, habits: [habit("w", "Walk")], habitLogs: logs }, "2026-01-01");
    expect(c.notable).toBe(false);
    expect(sentence(c)).toMatch(/no clear difference/);
  });
  it("compares focus days of 25+ minutes, and urge days", () => {
    const f = days.filter((_, i) => i % 2 === 0).map((d) => focus(`${d}T10:00:00`, 30));
    f.push(focus(`${days[1]}T10:00:00`, 10), focus(`${days[3]}T10:00:00`, null));
    const u = days.filter((_, i) => i % 2 === 1).map((d) => ulog("x", `${d}T21:00:00`));
    const cs = comparisons({ ...base, focus: f, urges: [urge("x")], urgeLogs: u }, "2026-01-01");
    expect(cs.find((c) => c.source === "focus")).toMatchObject({ with: { mood: 4 }, without: { mood: 2 }, notable: true });
    expect(cs.find((c) => c.source === "urge")).toMatchObject({ with: { mood: 2 }, without: { mood: 4 }, diff: -2 });
    expect(sentence(cs.find((c) => c.source === "urge")!)).toMatch(/\(−2\)/);
  });
  it("adds up focus per local day and ignores unfinished sessions", () => {
    const m = focusMinutes([focus("2026-12-15T09:00:00", 25), focus("2026-12-15T14:00:00", 50), focus("2026-12-14T09:00:00", null)]);
    expect(m.get("2026-12-15")).toBe(75);
    expect(m.has("2026-12-14")).toBe(false);
  });
});

describe("when urges come", () => {
  it("counts by time of day and weekday, with a peak only when it clearly leads", () => {
    const logs = [
      ...Array.from({ length: 6 }, (_, i) => ulog("x", `2026-12-${String(8 + i).padStart(2, "0")}T21:30:00`, i < 2)),
      ulog("x", "2026-12-14T08:00:00"),
      ulog("x", "2026-12-14T13:00:00"),
      ulog("x", "2026-12-14T02:00:00"),
      ulog("x", "2026-12-15T19:00:00"),
      ulog("old", "2026-12-15T19:00:00"),
    ];
    const t = urgeTimes(logs, [urge("x"), urge("old", ts)], "2026-11-01");
    expect(t.total).toBe(10);
    expect(t.bands.map((b) => b.count)).toEqual([1, 1, 1, 7]);
    expect(t.bands[3].acted).toBe(2);
    expect(t.peak).toBe("Evening");
    expect(t.weekdays[0]).toEqual({ day: "Mon", count: 3 }); // the three on Monday the 14th
    expect(t.weekdays[1]).toEqual({ day: "Tue", count: 2 }); // the 8th and the 15th
  });
  it("names no peak with too few logs", () => {
    expect(urgeTimes([ulog("x", "2026-12-14T21:00:00")], [urge("x")], "2026-11-01").peak).toBeNull();
  });
});
