// The two daily rituals on Today: plan the morning (pick what fits the time
// you really have) and wrap up the evening (move what's left, note what was
// good, set up tomorrow). Pure and deterministic, so it's easy to test.
import type { Occurrence } from "./calendar";
import { addDaysIso } from "./dates";
import type { Task } from "./db";
import { compareTasks, isOpen } from "./tasks";

export type RitualTimes = { wrap: string; dayEnd: string };
/** Home by 8 on weekdays: wrap up at 8:30 pm, with the day ending at 10:30 pm. */
export const DEFAULT_TIMES: RitualTimes = { wrap: "20:30", dayEnd: "22:30" };
/** What a task without an estimate is counted as. */
export const DEFAULT_ESTIMATE = 30;

const localDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const at = (day: string, hhmm: string) => {
  const [y, m, d] = day.split("-").map(Number);
  const [h, mi] = hhmm.split(":").map(Number);
  return new Date(y, m - 1, d, h, mi);
};
const minutes = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

export type Phase = "plan" | "wrap" | null;

/**
 * Which ritual Today offers: the plan until it's done or skipped (and only
 * before wrap-up time), then the wrap-up from wrap-up time until it's done.
 */
export function ritualPhase(now: Date, times: RitualTimes, state: { planned: boolean; wrapped: boolean }): Phase {
  const t = now.getHours() * 60 + now.getMinutes();
  // Past midnight but before 4 am still counts as last night's wrap-up window.
  if (t >= minutes(times.wrap) || t < 4 * 60) return state.wrapped ? null : "wrap";
  return state.planned ? null : "plan";
}

/** Top-level tasks worth considering today, with whether each starts picked. */
export function planCandidates(tasks: Task[], today: string): { task: Task; picked: boolean; overdue: boolean }[] {
  return tasks
    .filter((t) => isOpen(t) && !t.parent_id)
    .filter((t) => (t.due_on !== null && t.due_on <= today) || (t.start_on != null && t.start_on <= today) || (t.due_on === null && t.priority === 1))
    .sort(compareTasks)
    .map((task) => ({ task, picked: task.due_on !== null && task.due_on <= today, overdue: task.due_on !== null && task.due_on < today }));
}

export const estimateOf = (t: Pick<Task, "estimate_min">) => t.estimate_min ?? DEFAULT_ESTIMATE;

/**
 * Free minutes left today: from now (or the start of the day) to the day's
 * end, minus timed events in that window. Overlapping events count once.
 */
export function freeMinutes(events: Occurrence[], now: Date, today: string, dayEnd: string): number {
  const end = at(today, dayEnd).getTime();
  const start = Math.max(now.getTime(), at(today, "00:00").getTime());
  if (end <= start) return 0;
  const busy = events
    .filter((o) => !o.allDay && o.start && o.end)
    .map((o) => [Math.max(o.start!.getTime(), start), Math.min(o.end!.getTime(), end)] as const)
    .filter(([s, e]) => e > s)
    .sort((a, b) => a[0] - b[0]);
  let taken = 0;
  let reach = start;
  for (const [s, e] of busy) {
    const from = Math.max(s, reach);
    if (e > from) taken += e - from;
    reach = Math.max(reach, e);
  }
  return Math.round((end - start - taken) / 60_000);
}

/** The evening's look back: what got done today, and what's still due. */
export function wrapUp(tasks: Task[], today: string): { done: Task[]; left: Task[] } {
  const done = tasks.filter((t) => t.status === "done" && t.completed_at && localDay(new Date(t.completed_at)) === today && !t.parent_id);
  const left = tasks.filter((t) => isOpen(t) && !t.parent_id && t.due_on !== null && t.due_on <= today).sort(compareTasks);
  return { done, left };
}

export type Move = "tomorrow" | "next-week" | "no-date";
/** The new due date for a task moved on from `today`. */
export function moveTo(move: Move, today: string): string | null {
  if (move === "no-date") return null;
  if (move === "tomorrow") return addDaysIso(today, 1);
  const [y, m, d] = today.split("-").map(Number);
  const dow = new Date(y, m - 1, d).getDay(); // next Monday
  return addDaysIso(today, ((8 - dow) % 7) || 7);
}

/** "On track", or by how much the plan is over the free time. */
export function fitLine(planned: number, free: number, fmt: (min: number) => string): { over: boolean; line: string } {
  if (planned === 0) return { over: false, line: free ? `You have about ${fmt(free)} free today.` : "No free time left today." };
  if (planned <= free) return { over: false, line: `About ${fmt(planned)} planned, ${fmt(free)} free. That fits.` };
  return { over: true, line: `About ${fmt(planned)} planned, but only ${fmt(free)} free: ${fmt(planned - free)} too much. Move something to another day.` };
}
