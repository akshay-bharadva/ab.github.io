import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Task, TaskRule } from "./db";

// A tiny in-memory database behind the db module.
const store = vi.hoisted(() => ({ tasks: [] as Task[], rules: [] as TaskRule[], n: 0 }));
vi.mock("./db", () => {
  class OsSetupError extends Error {}
  const base = (row: Partial<Task>): Task => ({ id: `t${++store.n}`, title: "", notes_md: "", project_id: null, status: "todo", priority: 4, due_on: null, due_time: null, estimate_min: null, tags: [], completed_at: null, created_at: "", updated_at: "", archived_at: null, fields: {}, ...row });
  return {
    OsSetupError,
    listRows: async (name: string) => (name === "task_rules" ? store.rules : []),
    listAll: async (name: string) => (name === "tasks" ? store.tasks : []),
    listTaskDeps: async () => [],
    insertRow: async (_: string, row: Partial<Task>) => {
      const t = base(row);
      store.tasks.push(t);
      return t;
    },
    updateRow: async (name: string, id: string, c: Partial<Task> & Partial<TaskRule>) => {
      if (name === "task_rules") return { ...store.rules.find((r) => r.id === id)!, ...c };
      const i = store.tasks.findIndex((t) => t.id === id);
      store.tasks[i] = { ...store.tasks[i], ...c };
      return store.tasks[i];
    },
    deleteRow: async (_: string, id: string) => {
      store.tasks = store.tasks.filter((t) => t.id !== id);
    },
  };
});

const { addTask, changeTask, forgetRules, undoRun } = await import("./task-automation");
const rule = (over: Partial<TaskRule>): TaskRule => ({ id: `r${++store.n}`, name: "Rule", enabled: true, trigger: "completed", trigger_value: "", condition: "", actions: [], project_id: null, runs: 0, last_run_at: null, sort_key: store.n, created_at: "", updated_at: "", ...over });

beforeEach(() => {
  store.tasks = [];
  store.rules = [];
  forgetRules();
});

describe("rules outside the Tasks screen", () => {
  it("run on a task added anywhere, in the same save flow", async () => {
    store.rules = [rule({ name: "Urgent", trigger: "created", condition: "p:1", actions: [{ type: "add_tag", value: "now" }] })];
    const { task, ran } = await addTask({ title: "Call the bank", priority: 1 });
    expect(task.tags).toEqual(["now"]);
    expect(ran?.fired.map((r) => r.name)).toEqual(["Urgent"]);
    expect((await addTask({ title: "Someday" })).ran).toBeNull();
  });

  it("run when a task is completed, and can be taken back", async () => {
    store.rules = [rule({ actions: [{ type: "create_task", title: "Review {title}" }, { type: "set_priority", value: 2 }] })];
    const { task } = await addTask({ title: "Ship it" });
    const done = await changeTask(task, { status: "done" });
    expect(done.task).toMatchObject({ status: "done", priority: 2 });
    expect(store.tasks.map((t) => t.title)).toEqual(["Ship it", "Review Ship it"]);
    const back = await undoRun(done.ran!);
    expect(back).toMatchObject({ status: "done", priority: 4 });
    expect(store.tasks.map((t) => t.title)).toEqual(["Ship it"]);
  });

  it("leave a change alone when no rule waits for it", async () => {
    store.rules = [rule({ actions: [{ type: "set_priority", value: 1 }] })];
    const { task } = await addTask({ title: "Plan" });
    expect((await changeTask(task, { title: "Plan the week" })).ran).toBeNull();
  });
});
