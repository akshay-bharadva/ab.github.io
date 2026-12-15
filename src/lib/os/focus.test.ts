import { describe, expect, it } from "vitest";
import { byTask, clock, dayStreak, duration, focusedMin, lastSevenDays, overdueEnd, remaining, sessionWrap, type FocusSession } from "./focus";

const at = (day: string, time: string) => new Date(`${day}T${time}:00`).toISOString();
let n = 0;
const session = (started: string, planned: number, ended: string | null, task_id: string | null = null): FocusSession => ({
  id: `s${++n}`,
  task_id,
  kind: "pomodoro",
  planned_min: planned,
  started_at: started,
  ended_at: ended,
  note: "",
  created_at: "",
  updated_at: "",
});

describe("the clock", () => {
  const s = session(at("2026-12-11", "09:00"), 25, null);
  it("counts down from the planned length", () => {
    expect(remaining(s, Date.parse(at("2026-12-11", "09:10")))).toBe(15 * 60_000);
    expect(remaining(s, Date.parse(at("2026-12-11", "10:00")))).toBe(0);
    expect(remaining(s, Date.parse(at("2026-12-11", "08:59")))).toBe(25 * 60_000); // a clock a tick behind
  });
  it("formats minutes and seconds, rounding up so it never shows 0:00 early", () => {
    expect(clock(25 * 60_000)).toBe("25:00");
    expect(clock(59_001)).toBe("1:00");
    expect(clock(4_000)).toBe("0:04");
    expect(clock(65 * 60_000)).toBe("1:05:00");
  });
  it("finishes an overdue session at its planned end, not now", () => {
    expect(overdueEnd(s, Date.parse(at("2026-12-11", "09:10")))).toBeNull();
    expect(overdueEnd(s, Date.parse(at("2026-12-11", "13:00")))).toBe(at("2026-12-11", "09:25"));
  });
  it("counts focused time up to the end, or the plan while running", () => {
    expect(focusedMin(session(at("2026-12-11", "09:00"), 25, at("2026-12-11", "09:12")))).toBe(12);
    expect(focusedMin(s, Date.parse(at("2026-12-11", "11:00")))).toBe(25);
  });
});

describe("totals", () => {
  const sessions = [
    session(at("2026-12-11", "09:00"), 25, at("2026-12-11", "09:25"), "t1"),
    session(at("2026-12-11", "10:00"), 50, at("2026-12-11", "10:50"), "t2"),
    session(at("2026-12-10", "09:00"), 25, at("2026-12-10", "09:25"), "t1"),
    session(at("2026-12-01", "09:00"), 25, at("2026-12-01", "09:25")),
  ];
  it("adds up the last seven days, oldest first", () => {
    const week = lastSevenDays(sessions, "2026-12-11");
    expect(week).toHaveLength(7);
    expect(week[0].day).toBe("2026-12-05");
    expect(week.slice(-2).map((d) => d.minutes)).toEqual([25, 75]);
  });
  it("groups by task, largest first", () => {
    expect(byTask(sessions.slice(0, 3))).toEqual([
      { task_id: "t1", minutes: 50, count: 2 },
      { task_id: "t2", minutes: 50, count: 1 },
    ]);
  });
  it("counts a streak of days that stays alive until today ends", () => {
    expect(dayStreak(sessions, "2026-12-11")).toBe(2);
    expect(dayStreak(sessions.slice(2), "2026-12-11")).toBe(1);
    expect(dayStreak(sessions, "2026-12-13")).toBe(0);
  });
  it("says durations in words", () => {
    expect(duration(40)).toBe("40 min");
    expect(duration(85)).toBe("1 h 25 min");
    expect(duration(120)).toBe("2 h");
  });
});

describe("the end of a session", () => {
  it("says how today stands against the goal", () => {
    expect(sessionWrap(25, 25, 60, { before: 0, after: 1 })).toEqual({ lines: ["25 min today, 35 min to your goal."], goalHit: false });
    expect(sessionWrap(75, 25, 60, { before: 3, after: 3 })).toEqual({ lines: ["That’s your 1 h for today. Well done."], goalHit: true });
    expect(sessionWrap(100, 25, 60, { before: 3, after: 3 }).lines).toEqual(["1 h 40 min today, past your goal."]);
  });
  it("counts the run of focus days when today starts it again", () => {
    expect(sessionWrap(25, 25, 60, { before: 2, after: 3 }).lines.at(-1)).toBe("3 days of focus in a row.");
    expect(sessionWrap(25, 25, 60, { before: 0, after: 1 }).lines).toHaveLength(1);
  });
});
