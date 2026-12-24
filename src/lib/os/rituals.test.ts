import { describe, expect, it } from "vitest";
import type { Occurrence } from "./calendar";
import type { Task } from "./db";
import { duration } from "./focus";
import { DEFAULT_TIMES, fitLine, freeMinutes, moveTo, planCandidates, ritualPhase, wrapUp } from "./rituals";

// Thursday 24 December 2026.
const TODAY = "2026-12-24";
let n = 0;
const task = (over: Partial<Task>): Task => ({
  id: `t${++n}`,
  title: `Task ${n}`,
  notes_md: "",
  project_id: null,
  status: "todo",
  priority: 4,
  due_on: null,
  due_time: null,
  estimate_min: null,
  tags: [],
  completed_at: null,
  created_at: `2026-12-01T00:00:0${n % 10}Z`,
  updated_at: "",
  archived_at: null,
  ...over,
});
const at = (h: number, m = 0) => new Date(2026, 11, 24, h, m);
const timed = (from: Date, to: Date): Occurrence => ({ key: String(++n), event: {} as never, allDay: false, startDay: TODAY, endDay: TODAY, start: from, end: to, repeating: false });

describe("ritualPhase", () => {
  const none = { planned: false, wrapped: false };
  it("offers the plan until it's done, then nothing until wrap-up time", () => {
    expect(ritualPhase(at(6), DEFAULT_TIMES, none)).toBe("plan");
    expect(ritualPhase(at(17), DEFAULT_TIMES, none)).toBe("plan");
    expect(ritualPhase(at(9), DEFAULT_TIMES, { planned: true, wrapped: false })).toBeNull();
  });
  it("offers the wrap-up from wrap-up time, and just after midnight", () => {
    expect(ritualPhase(at(20, 30), DEFAULT_TIMES, { planned: true, wrapped: false })).toBe("wrap");
    expect(ritualPhase(at(21), DEFAULT_TIMES, none)).toBe("wrap");
    expect(ritualPhase(at(1), DEFAULT_TIMES, none)).toBe("wrap");
    expect(ritualPhase(at(22), DEFAULT_TIMES, { planned: true, wrapped: true })).toBeNull();
    expect(ritualPhase(at(19), { wrap: "18:00", dayEnd: "22:00" }, { planned: true, wrapped: false })).toBe("wrap");
  });
});

describe("planCandidates", () => {
  it("picks what's due or overdue, and offers what's started or top priority", () => {
    const due = task({ title: "due", due_on: TODAY });
    const late = task({ title: "late", due_on: "2026-12-20" });
    const started = task({ title: "started", start_on: "2026-12-22", due_on: "2027-01-10" });
    const urgent = task({ title: "urgent", priority: 1 });
    const later = task({ title: "later", due_on: "2027-01-02" });
    const doneT = task({ title: "done", due_on: TODAY, status: "done" });
    const sub = task({ title: "sub", due_on: TODAY, parent_id: due.id });
    const got = planCandidates([due, late, started, urgent, later, doneT, sub], TODAY);
    expect(got.map((c) => [c.task.title, c.picked, c.overdue])).toEqual([
      ["late", true, true],
      ["due", true, false],
      ["started", false, false],
      ["urgent", false, false],
    ]);
  });
});

describe("freeMinutes", () => {
  it("counts from now to the day's end, minus timed events", () => {
    // 6:00 to 22:30 is 990 min; work 8–16:30 (510) and gym 17:30–19:30 (120) leave 360.
    const events = [timed(at(8), at(16, 30)), timed(at(17, 30), at(19, 30))];
    expect(freeMinutes(events, at(6), TODAY, "22:30")).toBe(360);
  });
  it("counts overlapping events once and only the part still ahead", () => {
    const events = [timed(at(18), at(20)), timed(at(19), at(21)), timed(at(8), at(9))];
    expect(freeMinutes(events, at(18, 30), TODAY, "22:30")).toBe(90);
  });
  it("ignores all-day events and is 0 after the day's end", () => {
    const allDay: Occurrence = { key: "a", event: {} as never, allDay: true, startDay: TODAY, endDay: TODAY, start: null, end: null, repeating: false };
    expect(freeMinutes([allDay], at(21), TODAY, "22:30")).toBe(90);
    expect(freeMinutes([], at(23), TODAY, "22:30")).toBe(0);
  });
});

describe("wrapUp", () => {
  it("lists what got done today and what's still due", () => {
    const doneToday = task({ title: "a", status: "done", completed_at: at(10).toISOString() });
    const doneBefore = task({ title: "b", status: "done", completed_at: new Date(2026, 11, 23, 22).toISOString() });
    const left = task({ title: "c", due_on: TODAY });
    const late = task({ title: "d", due_on: "2026-12-01" });
    const future = task({ title: "e", due_on: "2026-12-30" });
    const got = wrapUp([doneToday, doneBefore, left, late, future], TODAY);
    expect(got.done.map((t) => t.title)).toEqual(["a"]);
    expect(got.left.map((t) => t.title)).toEqual(["d", "c"]);
  });
});

describe("moveTo", () => {
  it("moves to tomorrow, next Monday, or off the calendar", () => {
    expect(moveTo("tomorrow", TODAY)).toBe("2026-12-25");
    expect(moveTo("next-week", TODAY)).toBe("2026-12-28");
    expect(moveTo("next-week", "2026-12-28")).toBe("2027-01-04"); // a Monday: the next one
    expect(moveTo("no-date", TODAY)).toBeNull();
  });
});

describe("fitLine", () => {
  it("says whether the plan fits the free time", () => {
    expect(fitLine(90, 360, duration)).toEqual({ over: false, line: "About 1 h 30 min planned, 6 h free. That fits." });
    expect(fitLine(240, 90, duration)).toEqual({ over: true, line: "About 4 h planned, but only 1 h 30 min free: 2 h 30 min too much. Move something to another day." });
    expect(fitLine(0, 60, duration).line).toBe("You have about 1 h free today.");
  });
});
