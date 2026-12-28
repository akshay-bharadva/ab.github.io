import { describe, expect, it } from "vitest";
import type { Occurrence } from "./calendar";
import type { Task } from "./db";
import type { FocusSession } from "./focus";
import type { Habit, HabitLog } from "./habits";
import { buildAxis, clockOf, freeGaps, pct, shortDuration } from "./day-axis";

const today = "2026-12-28";
const at = (h: number, m = 0, day = today) => {
  const [y, mo, d] = day.split("-").map(Number);
  return new Date(y, mo - 1, d, h, m);
};
const event = (title: string, from: Date, to: Date): Occurrence => ({ key: title, event: { title } as Occurrence["event"], allDay: false, start: from, end: to, startDay: today, endDay: today }) as Occurrence;
const task = (over: Partial<Task>): Task => ({ id: over.title ?? "t", title: "t", notes_md: "", project_id: null, status: "todo", priority: 4, due_on: null, due_time: null, estimate_min: null, tags: [], completed_at: null, created_at: "", updated_at: "", archived_at: null, ...over }) as Task;

describe("day axis", () => {
  it("places events, focus, tasks and habits on today's hours", () => {
    const focus: FocusSession[] = [
      { id: "f1", task_id: null, kind: "pomodoro", planned_min: 25, started_at: at(9).toISOString(), ended_at: at(9, 25).toISOString(), note: "", created_at: "", updated_at: "" },
      { id: "f2", task_id: null, kind: "deep", planned_min: 50, started_at: at(13).toISOString(), ended_at: null, note: "Write-up", created_at: "", updated_at: "" },
      { id: "old", task_id: null, kind: "deep", planned_min: 50, started_at: at(9, 0, "2026-12-27").toISOString(), ended_at: null, note: "", created_at: "", updated_at: "" },
    ];
    const habits: Habit[] = [{ id: "h", name: "Gym", target: 1 } as Habit, { id: "w", name: "Water", target: 8 } as Habit];
    const logs: HabitLog[] = [
      { id: "l1", habit_id: "h", day: today, value: 1, created_at: "", updated_at: at(6, 30).toISOString() },
      { id: "l2", habit_id: "w", day: today, value: 3, created_at: "", updated_at: at(10).toISOString() },
    ];
    const tasks = [task({ title: "Call", due_on: today, due_time: "11:00" }), task({ title: "Late", due_on: today, due_time: "16:00" }), task({ title: "Done", status: "done", completed_at: at(12, 10).toISOString() }), task({ title: "Anytime", due_on: today })];
    const axis = buildAxis({ events: [event("Standup", at(10), at(10, 15))], focus, tasks, habits: { habits, logs } }, today, at(14), "22:30");
    expect(axis.events).toEqual([{ key: "Standup", title: "Standup", from: 600, to: 615 }]);
    expect(axis.focus.map((f) => [f.title, f.from, f.to, Boolean(f.live)])).toEqual([
      ["Focus", 540, 565, false],
      ["Write-up", 780, 840, true],
    ]);
    expect(axis.tasks.map((t) => [t.title, t.at, t.done, t.overdue])).toEqual([
      ["Call", 660, false, true],
      ["Done", 730, true, undefined],
      ["Late", 960, false, false],
    ]);
    expect(axis.habits.map((h) => [h.title, h.at])).toEqual([["Gym", 390]]);
    expect([axis.start, axis.end]).toEqual([360, 1380]);
  });

  it("finds free time ahead, around events", () => {
    const events = [
      { key: "a", title: "a", from: 600, to: 660 },
      { key: "b", title: "b", from: 670, to: 700 },
    ];
    expect(freeGaps(events, 540, 800).map((g) => [g.from, g.to])).toEqual([
      [540, 600],
      [700, 800],
    ]);
    expect(freeGaps(events, 630, 720)).toEqual([]);
  });

  it("scales minutes to the window", () => {
    expect(pct(420, { start: 360, end: 480 })).toBe(50);
    expect(pct(0, { start: 360, end: 480 })).toBe(0);
    expect(clockOf(545)).toBe("9:05");
    expect([shortDuration(23), shortDuration(65), shortDuration(180)]).toEqual(["23m", "1h 5m", "3h"]);
  });
});
