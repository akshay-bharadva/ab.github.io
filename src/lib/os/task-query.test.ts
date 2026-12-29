import { describe, expect, it } from "vitest";
import type { Project, Task, TaskDep, TaskSection } from "./db";
import { applyQuery, hasToken, pickedProject, projectToken, toggleToken, tokensOf, datePatch, blockers, blocking, canBlock, groupBy, groupPatch, keyBetween, keyForDrop, parseQuery, PRESETS, runView, shiftDates, sortTasks, subtaskProgress, timeline, topLevel, type Ctx } from "./task-query";

const TODAY = "2026-12-16";
let n = 0;
const task = (over: Partial<Task> = {}): Task => ({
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
  created_at: `2026-12-01T00:00:${String(n % 60).padStart(2, "0")}Z`,
  updated_at: "2026-12-01T00:00:00Z",
  archived_at: null,
  section_id: null,
  parent_id: null,
  sort_key: n,
  start_on: null,
  ...over,
});
const project = (id: string, name: string): Project => ({ id, name, color: "blue", sort_order: 0, created_at: "", updated_at: "", archived_at: null });
const section = (id: string, project_id: string, name: string, sort_key: number): TaskSection => ({ id, project_id, name, sort_key, created_at: "", updated_at: "" });
const titles = (ts: Task[]) => ts.map((t) => t.title);

const projects = [project("home", "Home"), project("side", "Side Projects")];
const xs = [
  task({ title: "pay rent", due_on: "2026-12-15", priority: 1, tags: ["money"], project_id: "home" }),
  task({ title: "call mom", due_on: TODAY, status: "doing" }),
  task({ title: "write post", due_on: "2026-12-20", project_id: "side", notes_md: "about Rust", start_on: "2026-12-17" }),
  task({ title: "idea", tags: ["someday"] }),
  task({ title: "shipped", status: "done", completed_at: "2026-12-14T10:00:00Z", project_id: "side" }),
  task({ title: "dropped", status: "cancelled" }),
];
const deps: TaskDep[] = [{ task_id: xs[2].id, blocked_by: xs[0].id, created_at: "" }];
const ctx: Ctx = { projects, deps, tasks: xs, today: TODAY };
const run = (q: string) => titles(applyQuery(xs, parseQuery(q), ctx));

describe("parseQuery and applyQuery", () => {
  it("leaves cancelled tasks out unless a status is asked for", () => {
    expect(run("")).not.toContain("dropped");
    expect(run("is:cancelled")).toEqual(["dropped"]);
  });
  it("filters by status, priority, tag, project and words", () => {
    expect(run("is:open")).toEqual(["pay rent", "call mom", "write post", "idea"]);
    expect(run("is:doing")).toEqual(["call mom"]);
    expect(run("p:1")).toEqual(["pay rent"]);
    expect(run("p:1,4 is:open")).toEqual(["pay rent", "call mom", "write post", "idea"]);
    expect(run("#money")).toEqual(["pay rent"]);
    expect(run("+side-projects")).toEqual(["write post", "shipped"]);
    expect(run("+home")).toEqual(["pay rent"]);
    expect(run("rust")).toEqual(["write post"]);
    expect(run("no:project is:open")).toEqual(["call mom", "idea"]);
  });
  it("negates any token with a dash", () => {
    expect(run("is:open -#someday -p:1")).toEqual(["call mom", "write post"]);
    expect(run("-is:done")).toEqual(["pay rent", "call mom", "write post", "idea"]);
  });
  it("compares dates, relative or exact", () => {
    expect(run("due:today")).toEqual(["call mom"]);
    expect(run("due:<=today")).toEqual(["pay rent", "call mom"]);
    expect(run("due:overdue")).toEqual(["pay rent"]);
    expect(run("due:<7d")).toEqual(["pay rent", "call mom", "write post"]);
    expect(run("due:>=2026-12-20")).toEqual(["write post"]);
    expect(run("due:none is:open")).toEqual(["idea"]);
    expect(run("start:any")).toEqual(["write post"]);
    expect(run("start:tomorrow")).toEqual(["write post"]);
  });
  it("knows what's blocked", () => {
    expect(run("is:blocked")).toEqual(["write post"]);
    expect(run("is:open -is:blocked")).toEqual(["pay rent", "call mom", "idea"]);
  });
  it("reports what it didn't understand, and quotes keep spaces", () => {
    const q = parseQuery('owner:me due:someday "rent"');
    expect(q.unknown).toEqual(["owner:me", "due:someday"]);
    expect(titles(applyQuery(xs, q, ctx))).toEqual(["pay rent"]);
  });
});

describe("dependencies", () => {
  it("lists open blockers and what a task blocks", () => {
    expect(titles(blockers(xs[2].id, deps, xs))).toEqual(["pay rent"]);
    expect(titles(blocking(xs[0].id, deps, xs))).toEqual(["write post"]);
    // A done blocker no longer blocks.
    expect(blockers(xs[2].id, deps, xs.map((t) => (t.id === xs[0].id ? { ...t, status: "done" as const } : t)))).toEqual([]);
  });
  it("never offers a blocker that would make a loop", () => {
    const a = task({ title: "a" });
    const b = task({ title: "b" });
    const c = task({ title: "c" });
    const sub = task({ title: "a's subtask", parent_id: a.id });
    const ds: TaskDep[] = [
      { task_id: b.id, blocked_by: a.id, created_at: "" },
      { task_id: c.id, blocked_by: b.id, created_at: "" },
    ];
    expect(titles(canBlock(a.id, ds, [a, b, c, sub]))).toEqual([]);
    expect(titles(canBlock(c.id, ds, [a, b, c, sub]))).toEqual(["a", "a's subtask"]);
  });
});

describe("subtasks", () => {
  const parent = task({ title: "trip" });
  const s1 = task({ title: "flights", parent_id: parent.id, status: "done" });
  const s2 = task({ title: "hotel", parent_id: parent.id, due_on: TODAY });
  const s3 = task({ title: "visa", parent_id: parent.id, status: "cancelled" });
  it("counts progress, leaving cancelled out", () => {
    expect(subtaskProgress(parent.id, [parent, s1, s2, s3])).toEqual({ done: 1, total: 2 });
  });
  it("nests under a shown parent, and stands alone otherwise", () => {
    expect(titles(topLevel([parent, s1, s2]))).toEqual(["trip"]);
    expect(titles(topLevel([s2]))).toEqual(["hotel"]);
  });
});

describe("sorting and manual order", () => {
  it("sorts by each field", () => {
    const open = applyQuery(xs, parseQuery("is:open"), ctx);
    expect(titles(sortTasks(open, "priority"))[0]).toBe("pay rent");
    expect(titles(sortTasks(open, "title"))).toEqual(["call mom", "idea", "pay rent", "write post"]);
    expect(titles(sortTasks(open, "start"))[0]).toBe("write post");
    expect(titles(sortTasks(open, "manual"))).toEqual(["pay rent", "call mom", "write post", "idea"]);
  });
  it("finds a key between neighbours, or past an end", () => {
    expect(keyBetween(1, 2)).toBe(1.5);
    expect(keyBetween(undefined, 5)).toBe(4);
    expect(keyBetween(5, undefined)).toBe(6);
    expect(keyBetween(undefined, undefined, 99)).toBe(99);
  });
  it("places a dropped task between its new neighbours", () => {
    const list = [task({ sort_key: 10 }), task({ sort_key: 20 }), task({ sort_key: 30 })];
    expect(keyForDrop(list, list[2].id, 0)).toBe(9);
    expect(keyForDrop(list, list[2].id, 1)).toBe(15);
    expect(keyForDrop(list, list[0].id, 2)).toBe(31);
  });
});

describe("grouping", () => {
  const g = (by: Parameters<typeof groupBy>[1], ts = xs, extra: { sections?: TaskSection[]; project?: string | null } = {}) =>
    groupBy(ts, by, { projects, sections: extra.sections ?? [], project: extra.project ?? null, today: TODAY }).map((x) => [x.title, titles(x.tasks)]);
  it("by status keeps empty columns to drop into", () => {
    expect(g("status", xs.slice(0, 2))).toEqual([
      ["To do", ["pay rent"]],
      ["Doing", ["call mom"]],
      ["Done", []],
    ]);
  });
  it("by due date: overdue, each day, later, none", () => {
    const later = task({ title: "far", due_on: "2027-03-01" });
    expect(g("due", [...xs.slice(0, 4), later])).toEqual([
      ["Overdue", ["pay rent"]],
      ["Today · Wed 16 Dec", ["call mom"]],
      ["Sun 20 Dec", ["write post"]],
      ["Later", ["far"]],
      ["No date", ["idea"]],
    ]);
  });
  it("by project and priority", () => {
    expect(g("project", xs.slice(0, 4)).map((x) => x[0])).toEqual(["No project", "Home", "Side Projects"]);
    expect(g("priority", xs.slice(0, 2)).map((x) => x[0])).toEqual(["Priority 1", "No priority"]);
  });
  it("by section, in section order, with loose tasks first", () => {
    const secs = [section("s2", "home", "Doing it", 2), section("s1", "home", "Planning", 1), section("x", "side", "Other", 0)];
    const a = task({ title: "a", project_id: "home", section_id: "s2" });
    const b = task({ title: "b", project_id: "home" });
    expect(g("section", [a, b], { sections: secs, project: "home" })).toEqual([
      ["No section", ["b"]],
      ["Planning", []],
      ["Doing it", ["a"]],
    ]);
  });
  it("says what a drop into a group changes", () => {
    expect(groupPatch("status", "doing")).toEqual({ status: "doing" });
    expect(groupPatch("priority", "p2")).toEqual({ priority: 2 });
    expect(groupPatch("project", "none")).toEqual({ project_id: null, section_id: null });
    expect(groupPatch("section", "s1")).toEqual({ section_id: "s1" });
    expect(groupPatch("due", "2026-12-18")).toEqual({ due_on: "2026-12-18" });
    expect(groupPatch("due", "overdue")).toBeNull();
  });
});

describe("timeline", () => {
  it("draws bars from start to due, and points for one date", () => {
    const a = task({ title: "a", start_on: "2026-12-14", due_on: "2026-12-18" });
    const b = task({ title: "b", due_on: "2026-12-20" });
    const c = task({ title: "c" });
    const t = timeline([a, b, c], TODAY);
    expect(t.from).toBe("2026-12-11");
    expect(t.bars.map((x) => [x.task.title, x.offset, x.span, x.point])).toEqual([
      ["a", 3, 5, false],
      ["b", 9, 1, true],
    ]);
    expect(titles(t.undated)).toEqual(["c"]);
    expect(t.days).toBeGreaterThanOrEqual(28);
  });
  it("moves both dates together", () => {
    expect(shiftDates(task({ start_on: "2026-12-14", due_on: "2026-12-18" }), 2)).toEqual({ start_on: "2026-12-16", due_on: "2026-12-20" });
  });
});

describe("views", () => {
  const preset = (id: string) => PRESETS.find((p) => p.id === id)!.spec;
  const full = { ...ctx, sections: [], project: null };
  it("Today shows overdue and today's tasks", () => {
    const v = runView(preset("today"), xs, full);
    expect(v.groups.map((g) => [g.title, titles(g.tasks)])).toEqual([
      ["Overdue", ["pay rent"]],
      ["Today · Wed 16 Dec", ["call mom"]],
    ]);
  });
  it("the board's Done keeps only the last week", () => {
    const old = task({ title: "long ago", status: "done", completed_at: "2026-11-01T10:00:00Z" });
    const v = runView(preset("board"), [...xs, old], { ...full, tasks: [...xs, old] });
    expect(titles(v.groups.find((g) => g.key === "done")!.tasks)).toEqual(["shipped"]);
  });
  it("a project view shows only that project", () => {
    const v = runView({ layout: "list", query: "", group_by: "none", sort_by: "manual" }, xs, { ...full, project: "side" });
    expect(titles(v.shown)).toEqual(["write post", "shipped"]);
  });
});

describe("datePatch", () => {
  const t = task({ start_on: "2026-12-10", due_on: "2026-12-20" });
  it("keeps the start on or before the due date", () => {
    expect(datePatch(t, "due_on", "2026-12-05")).toEqual({ due_on: "2026-12-05", start_on: "2026-12-05" });
    expect(datePatch(t, "start_on", "2026-12-25")).toEqual({ start_on: "2026-12-25", due_on: "2026-12-25" });
    expect(datePatch(t, "due_on", "2026-12-12")).toEqual({ due_on: "2026-12-12" });
  });
  it("clears the time with the due date", () => {
    expect(datePatch(t, "due_on", null)).toEqual({ due_on: null, due_time: null });
  });
});

describe("filter chips", () => {
  it("adds a chip's token and takes it out again", () => {
    expect(toggleToken("is:open", "p:1")).toBe("is:open p:1");
    expect(toggleToken("is:open p:1", "p:1")).toBe("is:open");
  });
  it("swaps a token of the same family instead of piling them up", () => {
    expect(toggleToken("is:open due:<7d", "due:today")).toBe("is:open due:today");
    expect(toggleToken("is:open is:overdue", "due:today")).toBe("is:open due:today");
    expect(toggleToken("+home p:2", "+work")).toBe("p:2 +work");
  });
  it("keeps what was typed by hand, quoted phrases included", () => {
    expect(toggleToken('"tax return" #admin', "is:blocked")).toBe('"tax return" #admin is:blocked');
    expect(tokensOf('"tax return" #admin')).toEqual(['"tax return"', "#admin"]);
  });
  it("matches chips without caring about case", () => {
    expect(hasToken("IS:OPEN", "is:open")).toBe(true);
    expect(toggleToken("Due:Today", "due:today")).toBe("");
  });
  it("names a project the way the filter reads it", () => {
    const projects = [{ id: "a", name: "Home Office" }] as Project[];
    expect(projectToken("Home Office")).toBe("+home-office");
    expect(pickedProject("is:open +home-office", projects)?.id).toBe("a");
    expect(pickedProject("is:open", projects)).toBeUndefined();
    const ctx = { projects, deps: [], tasks: [], today: "2026-12-29" } as Ctx;
    const t = { id: "1", title: "x", notes_md: "", project_id: "a", tags: [], status: "todo", priority: 4 } as unknown as Task;
    expect(applyQuery([t], parseQuery(projectToken("Home Office")), ctx)).toHaveLength(1);
  });
});
