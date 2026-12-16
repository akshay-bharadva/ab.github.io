import { describe, expect, it } from "vitest";
import { dueLabel } from "./dates";
import type { Project, Task } from "./db";
import { boardColumns, compareTasks, counts, dayTally, doneDays, findProject, groupTasks, stickyTilt } from "./tasks";

const TODAY = "2026-12-11"; // a Friday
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
  created_at: `2026-12-01T00:00:${String(n).padStart(2, "0")}Z`,
  updated_at: "2026-12-01T00:00:00Z",
  archived_at: null,
  ...over,
});
const project = (id: string, name: string): Project => ({ id, name, color: "blue", sort_order: 0, created_at: "", updated_at: "", archived_at: null });

const titles = (gs: { title: string; tasks: Task[] }[]) => gs.map((g) => [g.title, g.tasks.map((t) => t.title)]);

describe("groupTasks", () => {
  const home = project("p1", "Home");
  const tasks = [
    task({ title: "late", due_on: "2026-12-09" }),
    task({ title: "today p1 9:00", due_on: TODAY, due_time: "09:00", priority: 1 }),
    task({ title: "today p2", due_on: TODAY, priority: 2 }),
    task({ title: "today 08:00", due_on: TODAY, due_time: "08:00", priority: 4 }),
    task({ title: "monday", due_on: "2026-12-14", project_id: "p1" }),
    task({ title: "far", due_on: "2027-02-01" }),
    task({ title: "inbox" }),
    task({ title: "someday at home", project_id: "p1" }),
    task({ title: "finished", status: "done", due_on: TODAY, completed_at: "2026-12-10T10:00:00Z" }),
    task({ title: "dropped", status: "cancelled", completed_at: "2026-12-11T10:00:00Z" }),
  ];

  it("today: overdue first, then today's by time, then priority", () => {
    expect(titles(groupTasks({ kind: "today" }, tasks, [home], TODAY))).toEqual([
      ["Overdue", ["late"]],
      ["Today · Fri 11 Dec", ["today 08:00", "today p1 9:00", "today p2"]],
    ]);
  });

  it("upcoming: day by day for two weeks, then later; finished tasks never show", () => {
    const gs = groupTasks({ kind: "upcoming" }, tasks, [home], TODAY);
    expect(gs.map((g) => g.title)).toEqual(["Overdue", "Today · Fri 11 Dec", "Mon 14 Dec", "Later"]);
    expect(gs.flatMap((g) => g.tasks).some((t) => t.status === "done")).toBe(false);
  });

  it("inbox: no project and no date", () => {
    expect(titles(groupTasks({ kind: "inbox" }, tasks, [home], TODAY))).toEqual([["No project, no date", ["inbox"]]]);
  });

  it("project: scheduled, then anytime", () => {
    expect(titles(groupTasks({ kind: "project", id: "p1" }, tasks, [home], TODAY))).toEqual([
      ["Scheduled", ["monday"]],
      ["Anytime", ["someday at home"]],
    ]);
  });

  it("done: newest finished first, cancelled included", () => {
    expect(titles(groupTasks({ kind: "done" }, tasks, [home], TODAY))).toEqual([["Recently finished", ["dropped", "finished"]]]);
  });

  it("all: tasks of a deleted project land in No project", () => {
    const orphan = task({ title: "orphan", project_id: "gone" });
    expect(groupTasks({ kind: "all" }, [orphan], [home], TODAY)[0].tasks.map((t) => t.title)).toEqual(["orphan"]);
  });

  it("counts match the views", () => {
    expect(counts(tasks, [home], TODAY)).toMatchObject({ today: 4, overdue: 1, upcoming: 2, inbox: 1, all: 8, project: { p1: 2 } });
  });
});

describe("helpers", () => {
  it("compareTasks: undated last", () => {
    const [a, b] = [task({ due_on: null }), task({ due_on: "2026-12-20" })];
    expect([a, b].sort(compareTasks)[0]).toBe(b);
  });
  it("findProject ignores case, spaces and dashes", () => {
    const ps = [project("1", "Side Projects")];
    expect(findProject(ps, "side-projects")?.id).toBe("1");
    expect(findProject(ps, "sideprojects")?.id).toBe("1");
    expect(findProject(ps, "side")).toBeUndefined();
  });
  it("dueLabel", () => {
    expect(dueLabel(TODAY, null, TODAY)).toBe("Today");
    expect(dueLabel("2026-12-12", "17:00:00", TODAY)).toBe("Tomorrow 17:00");
    expect(dueLabel("2026-12-14", null, TODAY)).toBe("Mon");
    expect(dueLabel("2026-12-25", null, TODAY)).toBe("25 Dec");
    expect(dueLabel("2027-01-05", null, TODAY)).toBe("5 Jan 2027");
    expect(dueLabel("2026-12-10", null, TODAY)).toBe("Yesterday");
  });
});

describe("dayTally and doneDays", () => {
  // Local noon, so the day is the same in every time zone the tests run in.
  const at = (day: string) => new Date(`${day}T12:00`).toISOString();
  const xs = [
    task({ status: "done", completed_at: at(TODAY) }),
    task({ status: "done", completed_at: null }), // just ticked, not saved yet
    task({ status: "done", completed_at: at("2026-12-10") }),
    task({ status: "cancelled", completed_at: null }),
    task({ due_on: TODAY }),
    task({ due_on: "2026-12-09", status: "doing" }),
    task({ due_on: "2026-12-12" }),
  ];
  it("counts what was finished today and what's still due", () => {
    expect(dayTally(xs, TODAY)).toEqual({ done: 2, left: 2 });
  });
  it("lists the days something was finished, not cancelled", () => {
    expect(doneDays(xs, TODAY).sort()).toEqual(["2026-12-10", TODAY, TODAY]);
  });
});

describe("boardColumns", () => {
  const at = (day: string) => new Date(`${day}T12:00`).toISOString();
  const xs = [
    task({ title: "later", status: "todo" }),
    task({ title: "soon", status: "todo", due_on: TODAY, project_id: "p" }),
    task({ title: "on it", status: "doing", project_id: "p" }),
    task({ title: "ticked", status: "done", completed_at: null }),
    task({ title: "this week", status: "done", completed_at: at("2026-12-05") }),
    task({ title: "long ago", status: "done", completed_at: at("2026-12-04") }),
    task({ title: "dropped", status: "cancelled" }),
  ];
  const titles = (c: Record<string, Task[]>) => Object.fromEntries(Object.entries(c).map(([k, v]) => [k, v.map((t) => t.title)]));
  it("puts open tasks by status, and the last week's done newest first", () => {
    expect(titles(boardColumns(xs, TODAY))).toEqual({ todo: ["soon", "later"], doing: ["on it"], done: ["ticked", "this week"] });
  });
  it("filters by project, or to tasks without one", () => {
    expect(titles(boardColumns(xs, TODAY, "p"))).toEqual({ todo: ["soon"], doing: ["on it"], done: [] });
    expect(titles(boardColumns(xs, TODAY, "none")).todo).toEqual(["later"]);
  });
  it("tilts each note a little, the same way every time", () => {
    const t = stickyTilt("abc");
    expect(t).toBe(stickyTilt("abc"));
    expect(Math.abs(t)).toBeLessThanOrEqual(1.5);
  });
});
