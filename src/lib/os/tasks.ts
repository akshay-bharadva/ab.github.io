import { isoDay } from "./dates";
import type { Project, Task } from "./db";

export const isOpen = (t: Task) => t.status === "todo" || t.status === "doing";

/** Dated first (earliest, then by time), then by priority, then oldest first. */
export function compareTasks(a: Task, b: Task): number {
  if (a.due_on !== b.due_on) return a.due_on === null ? 1 : b.due_on === null ? -1 : a.due_on < b.due_on ? -1 : 1;
  if (a.due_time !== b.due_time) return a.due_time === null ? 1 : b.due_time === null ? -1 : a.due_time < b.due_time ? -1 : 1;
  if (a.priority !== b.priority) return a.priority - b.priority;
  return a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : 0;
}

export function counts(tasks: Task[], projects: Project[], today: string) {
  const open = tasks.filter(isOpen);
  return {
    today: open.filter((t) => t.due_on !== null && t.due_on <= today).length,
    overdue: open.filter((t) => t.due_on !== null && t.due_on < today).length,
    upcoming: open.filter((t) => t.due_on !== null && t.due_on > today).length,
    inbox: open.filter((t) => !t.project_id && !t.due_on).length,
    all: open.length,
    project: Object.fromEntries(projects.map((p) => [p.id, open.filter((t) => t.project_id === p.id).length])) as Record<string, number>,
  };
}

/** "+home" or "+Side Projects" → the project whose name matches, ignoring case, spaces and dashes. */
export function findProject(projects: Project[], name: string): Project | undefined {
  const norm = (s: string) => s.toLowerCase().replace(/[\s_-]+/g, "");
  return projects.find((p) => norm(p.name) === norm(name));
}

/** The local day a task was finished; a task just ticked (not saved yet) counts as today. */
const doneOn = (t: Task, today: string) => (t.completed_at ? isoDay(new Date(t.completed_at)) : today);

/** Every day something was finished, for runs of days. */
export const doneDays = (tasks: Task[], today: string) => tasks.filter((t) => t.status === "done").map((t) => doneOn(t, today));

/** Finished today, and what's still due today or overdue. */
export function dayTally(tasks: Task[], today: string): { done: number; left: number } {
  return {
    done: tasks.filter((t) => t.status === "done" && doneOn(t, today) === today).length,
    left: tasks.filter((t) => isOpen(t) && t.due_on !== null && t.due_on <= today).length,
  };
}

/** A small, steady tilt for a sticky note, from its id: -1.5° to 1.5°. */
export function stickyTilt(id: string): number {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) | 0;
  return ((Math.abs(h) % 7) - 3) / 2;
}
