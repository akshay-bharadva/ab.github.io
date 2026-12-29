// The task views engine: a filter you type (in the spirit of GitHub's
// "is:open label:bug"), grouping, sorting, manual order, subtasks,
// dependencies and the timeline. Pure, so every layout shows the same tasks.
import { addDaysIso, dayHeading, daysBetween, isoDay } from "./dates";
import type { FieldValue, Priority, Project, Task, TaskDep, TaskField, TaskGroupBy, TaskSection, TaskSortBy, TaskStatus } from "./db";
import { compareTasks, isOpen } from "./tasks";

// ── Filter ───────────────────────────────────────────────────────────────

type Test = (t: Task, c: Ctx) => boolean;
export type Ctx = { projects: Project[]; deps: TaskDep[]; tasks: Task[]; today: string; fields?: TaskField[] };
export type Query = { tests: Test[]; text: string[]; unknown: string[]; hasStatus: boolean };

const STATUS_WORDS: Record<string, (t: Task, c: Ctx) => boolean> = {
  open: (t) => isOpen(t),
  todo: (t) => t.status === "todo",
  doing: (t) => t.status === "doing",
  done: (t) => t.status === "done",
  closed: (t) => !isOpen(t),
  cancelled: (t) => t.status === "cancelled",
  blocked: (t, c) => blockers(t.id, c.deps, c.tasks).length > 0,
  overdue: (t, c) => isOpen(t) && t.due_on !== null && t.due_on < c.today,
  sub: (t) => Boolean(t.parent_id),
};
const STATUS_ONLY = new Set(["open", "todo", "doing", "done", "closed", "cancelled"]);

/** "today", "tomorrow", "7d", "2w", "-3d" or a date → a day; null if it isn't one. */
export function dayOf(v: string, today: string): string | null {
  v = v.replace(/^\+/, "");
  if (v === "today") return today;
  if (v === "tomorrow") return addDaysIso(today, 1);
  if (v === "yesterday") return addDaysIso(today, -1);
  const rel = /^(-?\d{1,3})([dw])$/.exec(v);
  if (rel) return addDaysIso(today, Number(rel[1]) * (rel[2] === "w" ? 7 : 1));
  return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null;
}

/** "<7d" → a test on a date field; null when it doesn't parse. */
function dateTest(field: "due_on" | "start_on", expr: string): Test | null {
  if (expr === "none") return (t) => !t[field];
  if (expr === "any") return (t) => Boolean(t[field]);
  const m = /^(<=|>=|<|>|=)?(.+)$/.exec(expr);
  if (!m) return null;
  const op = m[1] ?? "=";
  const probe = dayOf(m[2], "2000-01-01");
  if (!probe) return null;
  return (t, c) => {
    const d = t[field];
    if (!d) return false;
    const day = dayOf(m[2], c.today)!;
    return op === "<" ? d < day : op === "<=" ? d <= day : op === ">" ? d > day : op === ">=" ? d >= day : d === day;
  };
}

const norm = (s: string) => s.toLowerCase().replace(/[\s_-]+/g, "");

// ── Your own fields ──────────────────────────────────────────────────────

export const fieldValue = (t: Task, f: TaskField): FieldValue | undefined => {
  const v = t.fields?.[f.id];
  return v === "" || v === null ? undefined : v;
};
export const findField = (fields: TaskField[], name: string) => fields.find((f) => norm(f.name) === norm(name));
const YES = new Set(["yes", "true", "1", "on", "y"]);
const NO = new Set(["no", "false", "0", "off", "n"]);

/** How a field's value reads: "3", "Yes", "Dec 28". */
export function showValue(f: TaskField, v: FieldValue | undefined): string {
  if (v === undefined) return "";
  if (f.kind === "checkbox") return v ? "Yes" : "No";
  if (f.kind === "date" && typeof v === "string") return new Date(`${v}T00:00`).toLocaleDateString("en-CA", { month: "short", day: "numeric" });
  return String(v);
}

/** A test on one of your fields: "stage:review", "estimate:>3", "billable:yes", "due-back:<7d", any/none. */
function fieldTest(f: TaskField, expr: string): Test | null {
  if (expr === "any") return (t) => fieldValue(t, f) !== undefined;
  if (expr === "none") return (t) => fieldValue(t, f) === undefined;
  switch (f.kind) {
    case "checkbox":
      if (YES.has(expr)) return (t) => fieldValue(t, f) === true;
      if (NO.has(expr)) return (t) => fieldValue(t, f) !== true;
      return null;
    case "number": {
      const m = /^(<=|>=|<|>|=)?(-?\d+(?:\.\d+)?)$/.exec(expr);
      if (!m) return null;
      const n = Number(m[2]);
      const op = m[1] ?? "=";
      return (t) => {
        const v = fieldValue(t, f);
        if (typeof v !== "number") return false;
        return op === "<" ? v < n : op === "<=" ? v <= n : op === ">" ? v > n : op === ">=" ? v >= n : v === n;
      };
    }
    case "date": {
      const m = /^(<=|>=|<|>|=)?(.+)$/.exec(expr);
      if (!m || !dayOf(m[2], "2000-01-01")) return null;
      const op = m[1] ?? "=";
      return (t, c) => {
        const d = fieldValue(t, f);
        if (typeof d !== "string") return false;
        const day = dayOf(m[2], c.today)!;
        return op === "<" ? d < day : op === "<=" ? d <= day : op === ">" ? d > day : op === ">=" ? d >= day : d === day;
      };
    }
    case "select":
      return (t) => norm(String(fieldValue(t, f) ?? "")) === norm(expr);
    case "text":
      return (t) => String(fieldValue(t, f) ?? "").toLowerCase().includes(expr);
  }
}

/**
 * Parses a filter. Words match the title and notes; "-" in front of any
 * token negates it. Understood:
 *   is:open|todo|doing|done|closed|cancelled|blocked|overdue|sub
 *   p:1 (or p:1,2)   #tag   +project   no:project|due|tags|section
 *   due:today|tomorrow|overdue|<7d|>=2026-12-01|none|any   start:… (the same)
 *   <field>:<value> for your own fields (see fieldTest), no:<field>
 */
export function parseQuery(input: string, fields: TaskField[] = []): Query {
  const q: Query = { tests: [], text: [], unknown: [], hasStatus: false };
  for (const raw of input.match(/-?"[^"]*"|\S+/g) ?? []) {
    const neg = raw.startsWith("-") && raw.length > 1;
    const tok = (neg ? raw.slice(1) : raw).replace(/^"|"$/g, "");
    let test: Test | null = null;
    const lower = tok.toLowerCase();
    if (lower.startsWith("is:") && STATUS_WORDS[lower.slice(3)]) {
      test = STATUS_WORDS[lower.slice(3)];
      if (STATUS_ONLY.has(lower.slice(3)) && !neg) q.hasStatus = true;
    } else if (/^p:[1-4](,[1-4])*$/.test(lower)) {
      const ps = new Set(lower.slice(2).split(",").map(Number));
      test = (t) => ps.has(t.priority);
    } else if (tok.startsWith("#") && tok.length > 1) {
      const tag = lower.slice(1);
      test = (t) => t.tags.some((x) => x.toLowerCase() === tag);
    } else if (tok.startsWith("+") && tok.length > 1) {
      const name = norm(tok.slice(1));
      test = (t, c) => norm(c.projects.find((p) => p.id === t.project_id)?.name ?? "") === name;
    } else if (lower.startsWith("no:")) {
      const what = lower.slice(3);
      const f = findField(fields, what);
      test = what === "project" ? (t) => !t.project_id : what === "due" ? (t) => !t.due_on : what === "tags" ? (t) => t.tags.length === 0 : what === "section" ? (t) => !t.section_id : f ? fieldTest(f, "none") : null;
    } else if (lower.startsWith("due:")) {
      test = lower === "due:overdue" ? STATUS_WORDS.overdue : dateTest("due_on", lower.slice(4));
    } else if (lower.startsWith("start:")) {
      test = dateTest("start_on", lower.slice(6));
    } else if (/^[^:]+:./.test(tok) && findField(fields, tok.slice(0, tok.indexOf(":")))) {
      test = fieldTest(findField(fields, tok.slice(0, tok.indexOf(":")))!, lower.slice(lower.indexOf(":") + 1));
    } else if (!/^[a-z]+:/.test(lower)) {
      const word = lower;
      test = (t) => t.title.toLowerCase().includes(word) || t.notes_md.toLowerCase().includes(word);
      if (!neg) q.text.push(word);
    }
    if (!test) {
      q.unknown.push(raw);
      continue;
    }
    const base = test;
    q.tests.push(neg ? (t, c) => !base(t, c) : base);
  }
  return q;
}

/** The tasks a query matches. With no status word, cancelled tasks stay out. */
export function applyQuery(tasks: Task[], query: Query, ctx: Ctx): Task[] {
  return tasks.filter((t) => !t.archived_at && (query.hasStatus || t.status !== "cancelled") && query.tests.every((f) => f(t, ctx)));
}

// ── Dependencies and subtasks ────────────────────────────────────────────

/** The open tasks that `id` is waiting on. */
export function blockers(id: string, deps: TaskDep[], tasks: Task[]): Task[] {
  const ids = new Set(deps.filter((d) => d.task_id === id).map((d) => d.blocked_by));
  return tasks.filter((t) => ids.has(t.id) && isOpen(t));
}

/** The tasks waiting on `id`. */
export function blocking(id: string, deps: TaskDep[], tasks: Task[]): Task[] {
  const ids = new Set(deps.filter((d) => d.blocked_by === id).map((d) => d.task_id));
  return tasks.filter((t) => ids.has(t.id));
}

/** Tasks `id` could be blocked by without making a loop (and not itself or its subtasks). */
export function canBlock(id: string, deps: TaskDep[], tasks: Task[]): Task[] {
  // Everything that already waits on `id`, directly or not, can't block it.
  const waiting = new Set([id]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const d of deps)
      if (waiting.has(d.blocked_by) && !waiting.has(d.task_id)) {
        waiting.add(d.task_id);
        grew = true;
      }
  }
  const already = new Set(deps.filter((d) => d.task_id === id).map((d) => d.blocked_by));
  return tasks.filter((t) => !waiting.has(t.id) && !already.has(t.id) && t.parent_id !== id && !t.archived_at && t.status !== "cancelled");
}

export const subtasksOf = (id: string, tasks: Task[]) => tasks.filter((t) => t.parent_id === id).sort(byManual);

export function subtaskProgress(id: string, tasks: Task[]): { done: number; total: number } {
  const subs = tasks.filter((t) => t.parent_id === id && t.status !== "cancelled");
  return { done: subs.filter((t) => t.status === "done").length, total: subs.length };
}

// ── Sorting and manual order ─────────────────────────────────────────────

export type SortBy = TaskSortBy | "completed";
export const keyOf = (t: Task) => t.sort_key ?? Date.parse(t.created_at) / 1000;
const byManual = (a: Task, b: Task) => keyOf(a) - keyOf(b) || a.id.localeCompare(b.id);
const nullsLast = (a: string | null | undefined, b: string | null | undefined) => (a === b ? 0 : !a ? 1 : !b ? -1 : a < b ? -1 : 1);

export function sortTasks(tasks: Task[], by: SortBy): Task[] {
  const cmp: Record<SortBy, (a: Task, b: Task) => number> = {
    manual: byManual,
    due: compareTasks,
    start: (a, b) => nullsLast(a.start_on, b.start_on) || compareTasks(a, b),
    priority: (a, b) => a.priority - b.priority || compareTasks(a, b),
    created: (a, b) => b.created_at.localeCompare(a.created_at),
    title: (a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: "base" }),
    completed: (a, b) => (b.completed_at ?? b.updated_at).localeCompare(a.completed_at ?? a.updated_at),
  };
  return [...tasks].sort(cmp[by]);
}

/**
 * A sort key between two neighbours, for dropping a task between them. At
 * an end it steps a whole unit past the neighbour.
 */
export function keyBetween(before: number | undefined, after: number | undefined, now = Date.now() / 1000): number {
  if (before === undefined && after === undefined) return now;
  if (before === undefined) return after! - 1;
  if (after === undefined) return before + 1;
  return (before + after) / 2;
}

/**
 * Where a task lands when dropped at `index` of `list` (the list as shown,
 * with the task itself possibly in it): the key between its new neighbours.
 */
export function keyForDrop(list: Task[], moving: string, index: number): number {
  const rest = list.filter((t) => t.id !== moving);
  return keyBetween(rest[index - 1] ? keyOf(rest[index - 1]) : undefined, rest[index] ? keyOf(rest[index]) : undefined);
}

// ── Grouping ─────────────────────────────────────────────────────────────

export type Group = { key: string; title: string; tasks: Task[]; tone?: "bad"; color?: string };

export const STATUS_LABEL: Record<TaskStatus, string> = { todo: "To do", doing: "Doing", done: "Done", cancelled: "Cancelled" };
export const GROUP_LABEL: Record<Exclude<TaskGroupBy, `field:${string}`>, string> = { none: "No grouping", status: "Status", priority: "Priority", project: "Project", section: "Section", due: "Due date" };
export const SORT_LABEL: Record<SortBy, string> = { manual: "Manual", due: "Due date", start: "Start date", priority: "Priority", created: "Newest", title: "Title", completed: "Recently done" };
const DUE_DAYS = 14;

export const fieldOfGroup = (by: TaskGroupBy, fields: TaskField[] = []) => (by.startsWith("field:") ? fields.find((f) => f.id === by.slice(6)) : undefined);
/** "Status", or a field's own name. */
export const groupLabel = (by: TaskGroupBy, fields: TaskField[] = []) => (by.startsWith("field:") ? (fieldOfGroup(by, fields)?.name ?? "Field") : GROUP_LABEL[by as keyof typeof GROUP_LABEL]);
/** The fields a view can be grouped by: the ones with a few set values. */
export const groupableFields = (fields: TaskField[]) => fields.filter((f) => f.kind === "select" || f.kind === "checkbox");

/**
 * Splits tasks into groups, in a fixed order per field. Empty groups are
 * kept only where they're somewhere to drop a task (status, sections).
 */
export function groupBy(tasks: Task[], by: TaskGroupBy, ctx: { projects: Project[]; sections: TaskSection[]; project: string | null; today: string; fields?: TaskField[] }): Group[] {
  const { today } = ctx;
  const make = (key: string, title: string, f: (t: Task) => boolean, extra: Partial<Group> = {}): Group => ({ key, title, tasks: tasks.filter(f), ...extra });
  if (by.startsWith("field:")) {
    const field = fieldOfGroup(by, ctx.fields);
    if (!field) return [{ key: "all", title: "", tasks }];
    const none = make("none", `No ${field.name}`, (t) => fieldValue(t, field) === undefined);
    if (field.kind === "checkbox") return [make("yes", "Yes", (t) => fieldValue(t, field) === true), make("no", "No", (t) => fieldValue(t, field) !== true)];
    const known = field.kind === "select" ? field.options : [];
    const extra = [...new Set(tasks.map((t) => fieldValue(t, field)).filter((v) => v !== undefined && !known.includes(String(v))).map(String))].sort();
    // Every choice is a column to drop into; values no longer among them still show.
    return [...[...known, ...extra].map((o) => make(`v:${o}`, o, (t) => fieldValue(t, field) !== undefined && String(fieldValue(t, field)) === o)), ...(none.tasks.length || field.kind === "select" ? [none] : [])];
  }
  switch (by as Exclude<TaskGroupBy, `field:${string}`>) {
    case "none":
      return [{ key: "all", title: "", tasks }];
    case "status":
      return (["todo", "doing", "done", "cancelled"] as TaskStatus[])
        .map((s) => make(s, STATUS_LABEL[s], (t) => t.status === s))
        .filter((g) => g.key !== "cancelled" || g.tasks.length > 0);
    case "priority":
      return ([1, 2, 3, 4] as Priority[]).map((p) => make(`p${p}`, p === 4 ? "No priority" : `Priority ${p}`, (t) => t.priority === p)).filter((g) => g.tasks.length);
    case "project":
      return [make("none", "No project", (t) => !t.project_id || !ctx.projects.some((p) => p.id === t.project_id)), ...ctx.projects.map((p) => make(p.id, p.name, (t) => t.project_id === p.id, { color: p.color }))].filter((g) => g.tasks.length);
    case "section": {
      const sections = ctx.sections.filter((s) => s.project_id === ctx.project).sort((a, b) => a.sort_key - b.sort_key);
      const known = new Set(sections.map((s) => s.id));
      const loose = make("none", "No section", (t) => !t.section_id || !known.has(t.section_id));
      return [...(loose.tasks.length || !sections.length ? [loose] : []), ...sections.map((s) => make(s.id, s.name, (t) => t.section_id === s.id))];
    }
    case "due": {
      const last = addDaysIso(today, DUE_DAYS - 1);
      const days = Array.from({ length: DUE_DAYS }, (_, i) => addDaysIso(today, i));
      return [
        make("overdue", "Overdue", (t) => t.due_on !== null && t.due_on < today && isOpen(t), { tone: "bad" }),
        make("earlier", "Earlier", (t) => t.due_on !== null && t.due_on < today && !isOpen(t)),
        ...days.map((d) => make(d, dayHeading(d, today), (t) => t.due_on === d)),
        make("later", "Later", (t) => t.due_on !== null && t.due_on > last),
        make("none", "No date", (t) => !t.due_on),
      ].filter((g) => g.tasks.length);
    }
  }
}

/** What changes on a task dropped into a group; null where that can't be set by moving (overdue, earlier, later). */
export function groupPatch(by: TaskGroupBy, key: string): Partial<Task> | null {
  if (by.startsWith("field:")) {
    const id = by.slice(6);
    return { fields: { [id]: key === "yes" ? true : key === "no" ? false : key === "none" ? "" : key.slice(2) } };
  }
  switch (by as Exclude<TaskGroupBy, `field:${string}`>) {
    case "none":
      return {};
    case "status":
      return { status: key as TaskStatus };
    case "priority":
      return { priority: Number(key.slice(1)) as Priority };
    case "project":
      return { project_id: key === "none" ? null : key, section_id: null };
    case "section":
      return { section_id: key === "none" ? null : key };
    case "due":
      return key === "none" ? { due_on: null, due_time: null } : /^\d{4}-\d{2}-\d{2}$/.test(key) ? { due_on: key } : null;
  }
}

/**
 * Nests subtasks under their parent when both are shown; a subtask whose
 * parent isn't shown stands on its own (so a subtask due today is in Today).
 */
export function topLevel(shown: Task[]): Task[] {
  const ids = new Set(shown.map((t) => t.id));
  return shown.filter((t) => !t.parent_id || !ids.has(t.parent_id));
}

// ── Timeline ─────────────────────────────────────────────────────────────

export type Bar = { task: Task; from: string; to: string; offset: number; span: number; point: boolean };

/**
 * Bars for tasks with a start or due date, over a range that covers them
 * and today, padded a little each side, at most a year.
 */
export function timeline(tasks: Task[], today: string): { from: string; days: number; bars: Bar[]; undated: Task[] } {
  const dated = tasks.filter((t) => t.start_on || t.due_on);
  const ends = dated.flatMap((t) => [t.start_on, t.due_on].filter(Boolean) as string[]);
  let from = [today, ...ends].sort()[0];
  let to = [addDaysIso(today, 27), ...ends].sort().at(-1)!;
  from = addDaysIso(from < addDaysIso(today, -180) ? addDaysIso(today, -180) : from, -3);
  if (daysBetween(from, to) > 365) to = addDaysIso(from, 365);
  to = addDaysIso(to, 3);
  const bars = dated
    .map((t) => {
      const a = t.start_on ?? t.due_on!;
      const b = t.due_on ?? t.start_on!;
      return { task: t, from: a, to: b, offset: daysBetween(from, a), span: daysBetween(a, b) + 1, point: !t.start_on || !t.due_on };
    })
    .filter((b) => b.offset + b.span > 0 && b.offset <= daysBetween(from, to));
  return { from, days: daysBetween(from, to) + 1, bars, undated: tasks.filter((t) => !t.start_on && !t.due_on) };
}

/** Moving a bar by whole days keeps its length. */
export function shiftDates(t: Task, days: number): Partial<Task> {
  return { start_on: t.start_on ? addDaysIso(t.start_on, days) : null, due_on: t.due_on ? addDaysIso(t.due_on, days) : null };
}

// ── Views ────────────────────────────────────────────────────────────────

export type Layout = "list" | "table" | "board" | "timeline";
export type ViewSpec = { layout: Layout; query: string; group_by: TaskGroupBy; sort_by: SortBy };

/** The built-in views. */
export const PRESETS: { id: string; label: string; spec: ViewSpec; empty: string }[] = [
  { id: "today", label: "Today", spec: { layout: "list", query: "is:open due:<=today", group_by: "due", sort_by: "due" }, empty: "Nothing due today" },
  { id: "upcoming", label: "Upcoming", spec: { layout: "list", query: "is:open due:any", group_by: "due", sort_by: "due" }, empty: "Nothing scheduled" },
  { id: "inbox", label: "Inbox", spec: { layout: "list", query: "is:open no:project no:due", group_by: "none", sort_by: "manual" }, empty: "Inbox zero" },
  { id: "all", label: "All open", spec: { layout: "list", query: "is:open", group_by: "project", sort_by: "manual" }, empty: "Nothing open" },
  { id: "board", label: "Board", spec: { layout: "board", query: "", group_by: "status", sort_by: "manual" }, empty: "Nothing here" },
  { id: "done", label: "Done", spec: { layout: "list", query: "is:done", group_by: "none", sort_by: "completed" }, empty: "Nothing finished yet" },
];

/** A project's own view: its open tasks by section, in your order. */
export const PROJECT_SPEC: ViewSpec = { layout: "list", query: "is:open", group_by: "section", sort_by: "manual" };

/**
 * The tasks a view shows, grouped and sorted. On a board grouped by status,
 * Done keeps only the last 7 days.
 */
export function runView(spec: ViewSpec, all: Task[], ctx: Ctx & { sections: TaskSection[]; project: string | null }): { groups: Group[]; shown: Task[]; query: Query } {
  const query = parseQuery(spec.query, ctx.fields);
  let shown = applyQuery(ctx.project ? all.filter((t) => t.project_id === ctx.project) : all, query, ctx);
  if (spec.layout === "board" && spec.group_by === "status") {
    const since = addDaysIso(ctx.today, -6);
    shown = shown.filter((t) => t.status !== "done" || !t.completed_at || isoDay(new Date(t.completed_at)) >= since);
  }
  const sorted = sortTasks(topLevel(shown), spec.sort_by);
  return { groups: groupBy(sorted, spec.group_by, { projects: ctx.projects, sections: ctx.sections, project: ctx.project, today: ctx.today, fields: ctx.fields }), shown, query };
}

/** Merges a field change into a task's fields; an empty value clears it. */
export function mergeFields(t: Task, change: Record<string, FieldValue | null>): Record<string, FieldValue> {
  const next: Record<string, FieldValue> = { ...(t.fields ?? {}) };
  for (const [k, v] of Object.entries(change)) {
    if (v === null || v === "") delete next[k];
    else next[k] = v;
  }
  return next;
}

/** Setting a start or due date, keeping start ≤ due by moving the other one along. */
export function datePatch(t: Task, field: "start_on" | "due_on", value: string | null): Partial<Task> {
  if (field === "due_on") {
    if (!value) return { due_on: null, due_time: null };
    return t.start_on && t.start_on > value ? { due_on: value, start_on: value } : { due_on: value };
  }
  if (!value) return { start_on: null };
  return t.due_on && t.due_on < value ? { start_on: value, due_on: value } : { start_on: value };
}

// ── Filter chips: the same query, built by clicking ─────────────────────────

/** A query's tokens, as typed (quoted phrases stay whole). */
export const tokensOf = (query: string) => query.match(/-?"[^"]*"|\S+/g) ?? [];

/** Which chips replace each other: one due date, one priority, one project. */
const familyOf = (tok: string): string | null => {
  const t = tok.toLowerCase();
  if (t.startsWith("due:") || t === "is:overdue" || t === "no:due") return "due";
  if (t.startsWith("p:")) return "p";
  if (t.startsWith("+") || t === "no:project") return "project";
  return null;
};

export const hasToken = (query: string, token: string) => tokensOf(query).some((t) => t.toLowerCase() === token.toLowerCase());

/**
 * Turns a chip on or off. On, it replaces any token of its family (picking
 * "Due today" drops "due:<7d"); off, only that token goes. Whatever else was
 * typed stays as it was.
 */
export function toggleToken(query: string, token: string): string {
  const toks = tokensOf(query);
  const on = hasToken(query, token);
  const fam = familyOf(token);
  const kept = toks.filter((t) => t.toLowerCase() !== token.toLowerCase() && (on || fam === null || familyOf(t) !== fam));
  return (on ? kept : [...kept, token]).join(" ");
}

/** The +project token for a project; spaces and dashes don't matter when matching. */
export const projectToken = (name: string) => `+${name.toLowerCase().replace(/[\s_]+/g, "-")}`;

/** The project a query picks, if it picks one by name. */
export function pickedProject(query: string, projects: Project[]): Project | undefined {
  const tok = tokensOf(query).find((t) => t.startsWith("+") && t.length > 1);
  return tok ? projects.find((p) => norm(p.name) === norm(tok.slice(1))) : undefined;
}
