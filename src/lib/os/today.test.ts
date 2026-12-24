import { describe, expect, it } from "vitest";
import type { CalEvent } from "./calendar";
import type { Task } from "./db";
import type { FocusSession } from "./focus";
import type { Habit } from "./habits";
import type { Topic } from "./learning";
import { dayProgress, todayPlan } from "./today";

const TODAY = "2026-12-14";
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
const habit = (over: Partial<Habit>): Habit => ({ id: `h${++n}`, name: "Habit", color: "blue", cadence: "daily", times_per_week: 7, target: 1, unit: "", sort_order: 0, created_at: "", updated_at: "", archived_at: null, ...over });
const event = (over: Partial<CalEvent>): CalEvent => ({ id: `e${++n}`, calendar_id: "c", title: "Event", all_day: true, starts_at: null, ends_at: null, start_on: TODAY, end_on: TODAY, location: "", notes: "", rrule: null, created_at: "", updated_at: "", ...over });

describe("todayPlan", () => {
  it("leaves out modules that aren't set up", () => {
    expect(todayPlan({}, TODAY)).toEqual({ clear: true });
  });

  it("lists open tasks due today or earlier, overdue first, and counts them", () => {
    const overdue = task({ due_on: "2026-12-10" });
    const today = task({ due_on: TODAY, priority: 1 });
    const later = task({ due_on: "2026-12-20" });
    const done = task({ due_on: TODAY, status: "done" });
    const undated = task({});
    const plan = todayPlan({ tasks: [later, today, done, undated, overdue] }, TODAY);
    expect(plan.tasks).toEqual({ list: [overdue, today], overdue: 1, total: 2 });
    expect(plan.clear).toBe(false);
  });

  it("caps the task list but keeps the full count", () => {
    const tasks = Array.from({ length: 9 }, () => task({ due_on: TODAY }));
    const plan = todayPlan({ tasks }, TODAY, Date.now(), 6);
    expect([plan.tasks!.list.length, plan.tasks!.total]).toEqual([6, 9]);
  });

  it("includes today's events, repeating ones too", () => {
    const once = event({ title: "Dentist" });
    const weekly = event({ title: "Standup", start_on: "2026-12-07", end_on: "2026-12-07", rrule: "FREQ=WEEKLY" });
    const other = event({ title: "Tomorrow", start_on: "2026-12-15", end_on: "2026-12-15" });
    const titles = todayPlan({ calendar: { events: [once, weekly, other], exceptions: [] } }, TODAY).events!.map((o) => o.event.title);
    expect(titles.sort()).toEqual(["Dentist", "Standup"]);
  });

  it("splits habits into done and still to do", () => {
    const read = habit({ name: "Read" });
    const run = habit({ name: "Run" });
    const plan = todayPlan({ habits: { habits: [read, run], logs: [{ id: "l", habit_id: read.id, day: TODAY, value: 1, created_at: "", updated_at: "" }] } }, TODAY);
    expect(plan.habits).toMatchObject({ done: 1, total: 2, left: [run] });
    expect(plan.clear).toBe(false);
  });

  it("counts reviews due and focus minutes today", () => {
    const topic = { id: "x", subject_id: "s", status: "learning", due_on: "2026-12-13", lapses: 0, created_at: "" } as Topic;
    const now = Date.parse(`${TODAY}T15:00:00`);
    const session: FocusSession = { id: "f", task_id: null, kind: "pomodoro", planned_min: 25, started_at: new Date(now - 30 * 60_000).toISOString(), ended_at: new Date(now - 5 * 60_000).toISOString(), note: "", created_at: "", updated_at: "" };
    const plan = todayPlan({ topics: [topic], focus: [session] }, TODAY, now);
    expect([plan.reviews, plan.focusMin]).toEqual([1, 25]);
  });

  it("is clear when nothing is left", () => {
    expect(todayPlan({ tasks: [task({ due_on: "2026-12-20" })], topics: [], habits: { habits: [], logs: [] } }, TODAY).clear).toBe(true);
  });
});

describe("dayProgress", () => {
  it("counts tasks finished today and habits done against what's still due", () => {
    const local = (h: number) => new Date(2026, 11, 14, h).toISOString();
    const input = {
      tasks: [
        task({ status: "done", completed_at: local(9), due_on: TODAY }),
        task({ status: "done", completed_at: new Date(2026, 11, 13, 20).toISOString() }), // yesterday: not counted
        task({ due_on: TODAY }),
        task({ due_on: "2026-12-10" }), // overdue counts as still due
        task({ due_on: "2026-12-20" }), // later: not due
      ],
      habits: { habits: [habit({ id: "a" }), habit({ id: "b" })], logs: [{ id: "l", habit_id: "a", day: TODAY, value: 1, created_at: "", updated_at: "" }] },
    };
    expect(dayProgress(input, todayPlan(input, TODAY), TODAY)).toEqual({ done: 2, total: 5 });
  });

  it("is undefined when there's nothing to count", () => {
    expect(dayProgress({}, todayPlan({}, TODAY), TODAY)).toBeUndefined();
    expect(dayProgress({ tasks: [] }, todayPlan({ tasks: [] }, TODAY), TODAY)).toBeUndefined();
  });
});
