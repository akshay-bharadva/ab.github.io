import { addDaysIso, dayHeading, daysBetween, isoDay } from "./dates";
import type { Project, Task } from "./db";

export type View = { kind: "today" } | { kind: "upcoming" } | { kind: "inbox" } | { kind: "all" } | { kind: "done" } | { kind: "board" } | { kind: "project"; id: string };
export type Group = { key: string; title: string; tasks: Task[]; tone?: "bad" };

export const isOpen = (t: Task) => t.status === "todo" || t.status === "doing";

/** Dated first (earliest, then by time), then by priority, then oldest first. */
export function compareTasks(a: Task, b: Task): number {
  if (a.due_on !== b.due_on) return a.due_on === null ? 1 : b.due_on === null ? -1 : a.due_on < b.due_on ? -1 : 1;
  if (a.due_time !== b.due_time) return a.due_time === null ? 1 : b.due_time === null ? -1 : a.due_time < b.due_time ? -1 : 1;
  if (a.priority !== b.priority) return a.priority - b.priority;
  return a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : 0;
}

const UPCOMING_DAYS = 14;

export function groupTasks(view: View, tasks: Task[], projects: Project[], today: string): Group[] {
  const open = tasks.filter(isOpen).sort(compareTasks);
  const nonEmpty = (gs: Group[]) => gs.filter((g) => g.tasks.length > 0);
  const overdue = open.filter((t) => t.due_on !== null && t.due_on < today);
  const dueToday = open.filter((t) => t.due_on === today);

  switch (view.kind) {
    case "today":
      return nonEmpty([
        { key: "overdue", title: "Overdue", tasks: overdue, tone: "bad" },
        { key: "today", title: dayHeading(today, today), tasks: dueToday },
      ]);
    case "upcoming": {
      const days: Group[] = [];
      for (let i = 1; i <= UPCOMING_DAYS; i++) {
        const day = addDaysIso(today, i);
        days.push({ key: day, title: dayHeading(day, today), tasks: open.filter((t) => t.due_on === day) });
      }
      const later = open.filter((t) => t.due_on !== null && daysBetween(today, t.due_on) > UPCOMING_DAYS);
      return nonEmpty([
        { key: "overdue", title: "Overdue", tasks: overdue, tone: "bad" },
        { key: "today", title: dayHeading(today, today), tasks: dueToday },
        ...days,
        { key: "later", title: "Later", tasks: later },
      ]);
    }
    case "inbox":
      return nonEmpty([{ key: "inbox", title: "No project, no date", tasks: open.filter((t) => !t.project_id && !t.due_on) }]);
    case "all": {
      const byProject = projects.map((p) => ({ key: p.id, title: p.name, tasks: open.filter((t) => t.project_id === p.id) }));
      return nonEmpty([{ key: "none", title: "No project", tasks: open.filter((t) => !t.project_id || !projects.some((p) => p.id === t.project_id)) }, ...byProject]);
    }
    case "done": {
      const done = tasks
        .filter((t) => t.status === "done" || t.status === "cancelled")
        .sort((a, b) => (b.completed_at ?? b.updated_at).localeCompare(a.completed_at ?? a.updated_at))
        .slice(0, 200);
      return nonEmpty([{ key: "done", title: "Recently finished", tasks: done }]);
    }
    case "board":
      return []; // The board lays tasks out in columns instead (boardColumns).
    case "project": {
      const mine = open.filter((t) => t.project_id === view.id);
      return nonEmpty([
        { key: "dated", title: "Scheduled", tasks: mine.filter((t) => t.due_on) },
        { key: "undated", title: "Anytime", tasks: mine.filter((t) => !t.due_on) },
      ]);
    }
  }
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

export type Column = "todo" | "doing" | "done";
export const COLUMNS: { id: Column; label: string }[] = [
  { id: "todo", label: "To do" },
  { id: "doing", label: "Doing" },
  { id: "done", label: "Done" },
];
const BOARD_DONE_DAYS = 7;

/**
 * The board: open tasks by status, in the usual order, and what was finished
 * in the last week (newest first), optionally for one project ("none" for
 * tasks without one).
 */
export function boardColumns(tasks: Task[], today: string, project: string | null = null): Record<Column, Task[]> {
  const mine = tasks.filter((t) => project === null || (project === "none" ? !t.project_id : t.project_id === project));
  const since = addDaysIso(today, -(BOARD_DONE_DAYS - 1));
  return {
    todo: mine.filter((t) => t.status === "todo").sort(compareTasks),
    doing: mine.filter((t) => t.status === "doing").sort(compareTasks),
    done: mine
      .filter((t) => t.status === "done" && doneOn(t, today) >= since)
      .sort((a, b) => (b.completed_at ?? "9").localeCompare(a.completed_at ?? "9")),
  };
}

/** A small, steady tilt for a sticky note, from its id: -1.5° to 1.5°. */
export function stickyTilt(id: string): number {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) | 0;
  return ((Math.abs(h) % 7) - 3) / 2;
}
