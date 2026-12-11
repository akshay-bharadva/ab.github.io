import { addDaysIso, dayHeading, daysBetween } from "./dates";
import type { Project, Task } from "./db";

export type View = { kind: "today" } | { kind: "upcoming" } | { kind: "inbox" } | { kind: "all" } | { kind: "done" } | { kind: "project"; id: string };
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
