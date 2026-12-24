import { describe, expect, it } from "vitest";
import type { Task } from "./db";
import { doneLevel, yearGrid } from "./year";

const task = (completed: Date): Task => ({ id: String(Math.random()), title: "t", notes_md: "", project_id: null, status: "done", priority: 4, due_on: null, due_time: null, estimate_min: null, tags: [], completed_at: completed.toISOString(), created_at: "", updated_at: "", archived_at: null });
const checkin = (day: string, mood: number) => ({ id: day, day, mood, energy: null, feelings: [], note: "", created_at: "", updated_at: "" });

describe("yearGrid", () => {
  it("lays the year out in Monday-first weeks", () => {
    const g = yearGrid(2026, "2026-12-24", {});
    // 1 Jan 2026 is a Thursday: three empty days before it.
    expect(g.weeks[0].slice(0, 4).map((c) => c?.day ?? null)).toEqual([null, null, null, "2026-01-01"]);
    expect(g.weeks.every((w) => w.length === 7)).toBe(true);
    expect(g.weeks.flat().filter(Boolean)).toHaveLength(365);
    expect(g.months.map((m) => m.label)).toHaveLength(12);
    expect(g.months[0]).toEqual({ label: "Jan", week: 0 });
    expect(g.daysSoFar).toBe(358);
    const last = g.weeks.flat().filter(Boolean).at(-1)!;
    expect(last).toMatchObject({ day: "2026-12-31", future: true, level: 0 });
  });

  it("colours days by mood and by how much got done", () => {
    const g = yearGrid(2026, "2026-12-24", {
      checkins: [checkin("2026-12-20", 4), checkin("2026-12-21", 2), checkin("2025-12-31", 5), checkin("2026-12-26", 5)],
      tasks: [task(new Date(2026, 11, 21, 9)), task(new Date(2026, 11, 21, 18)), task(new Date(2026, 11, 22, 10))],
      habits: [{ id: "w", name: "Water", color: "blue", cadence: "daily", times_per_week: 7, target: 8, unit: "", sort_order: 0, created_at: "", updated_at: "", archived_at: null }],
      logs: [
        { id: "1", habit_id: "w", day: "2026-12-21", value: 8, created_at: "", updated_at: "" },
        { id: "2", habit_id: "w", day: "2026-12-22", value: 3, created_at: "", updated_at: "" }, // short of the target
      ],
      focus: [{ id: "f", task_id: null, kind: "pomodoro", planned_min: 25, started_at: new Date(2026, 11, 21, 7).toISOString(), ended_at: new Date(2026, 11, 21, 7, 25).toISOString(), note: "", created_at: "", updated_at: "" }],
      good: [{ id: "g", kind: "good", day: "2026-12-23", text: "x", source: "", created_at: "", updated_at: "" }],
    });
    const cell = (day: string) => g.weeks.flat().find((c) => c?.day === day)!;
    expect(cell("2026-12-20")).toMatchObject({ mood: 4, done: 1, level: 1 });
    // Check-in, two tasks, water, focus: 5 things.
    expect(cell("2026-12-21")).toMatchObject({ mood: 2, done: 5, level: 3 });
    expect(cell("2026-12-22")).toMatchObject({ mood: null, done: 1 });
    expect(cell("2026-12-23")).toMatchObject({ done: 1 });
    // A future check-in isn't shown; last year's isn't counted.
    expect(cell("2026-12-26")).toMatchObject({ future: true, mood: null, done: 0 });
    expect(g.moodDays).toBe(2);
    expect(g.activeDays).toBe(4);
    expect(g.bestRun).toBe(4);
  });

  it("buckets how much got done", () => {
    expect([0, 1, 2, 3, 4, 5, 7, 8, 20].map(doneLevel)).toEqual([0, 1, 1, 2, 2, 3, 3, 4, 4]);
  });
});
