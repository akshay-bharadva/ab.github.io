import { describe, expect, it } from "vitest";
import { dueLabel } from "./dates";
import type { Project, Task } from "./db";
import { compareTasks, counts, dayTally, doneDays, findProject, stickyTilt } from "./tasks";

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

describe("stickyTilt", () => {
  it("tilts each note a little, the same way every time", () => {
    const t = stickyTilt("abc");
    expect(t).toBe(stickyTilt("abc"));
    expect(Math.abs(t)).toBeLessThanOrEqual(1.5);
  });
});

describe("counts", () => {
  it("counts open tasks per view and project", () => {
    const xs = [task({ due_on: "2026-12-10" }), task({ due_on: TODAY, project_id: "p" }), task({ due_on: "2026-12-12" }), task({}), task({ status: "done", due_on: TODAY })];
    const c = counts(xs, [project("p", "Home")], TODAY);
    expect([c.today, c.overdue, c.upcoming, c.inbox, c.all, c.project.p]).toEqual([2, 1, 1, 1, 4, 1]);
  });
});
