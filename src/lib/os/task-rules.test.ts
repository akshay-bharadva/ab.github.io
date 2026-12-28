import { describe, expect, it } from "vitest";
import type { Project, Task, TaskField, TaskRule } from "./db";
import { groupBy, groupPatch, mergeFields, parseQuery, applyQuery, type Ctx } from "./task-query";
import { describeRule, relativeDay, runRules, triggers } from "./task-rules";

const TODAY = "2026-12-28";
let n = 0;
const task = (over: Partial<Task> = {}): Task => ({
  id: `t${++n}`, title: `Task ${n}`, notes_md: "", project_id: null, status: "todo", priority: 4, due_on: null, due_time: null, estimate_min: null,
  tags: [], completed_at: null, created_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-01T00:00:00Z", archived_at: null,
  section_id: null, parent_id: null, sort_key: n, start_on: null, fields: {}, ...over,
});
const field = (id: string, name: string, kind: TaskField["kind"], options: string[] = []): TaskField => ({ id, name, kind, options, sort_key: 0, created_at: "", updated_at: "" });
const rule = (over: Partial<TaskRule>): TaskRule => ({
  id: `r${++n}`, name: "Rule", enabled: true, trigger: "completed", trigger_value: "", condition: "", actions: [], project_id: null,
  runs: 0, last_run_at: null, sort_key: n, created_at: "", updated_at: "", ...over,
});
const stage = field("f-stage", "Stage", "select", ["Idea", "Doing", "Review"]);
const hours = field("f-hours", "Hours", "number");
const billable = field("f-bill", "Billable", "checkbox");
const back = field("f-back", "Due-back", "date");
const client = field("f-client", "Client", "text");
const fields = [stage, hours, billable, back, client];
const work: Project = { id: "work", name: "Work", color: "blue", sort_order: 0, created_at: "", updated_at: "", archived_at: null };
const ctx: Ctx = { projects: [work], deps: [], tasks: [], today: TODAY, fields };

describe("filters on your own fields", () => {
  const xs = [
    task({ title: "a", fields: { "f-stage": "Review", "f-hours": 5, "f-bill": true, "f-back": "2026-12-30", "f-client": "Acme Ltd" } }),
    task({ title: "b", fields: { "f-stage": "Idea", "f-hours": 1 } }),
    task({ title: "c" }),
  ];
  const run = (q: string) => applyQuery(xs, parseQuery(q, fields), ctx).map((t) => t.title);
  it("matches a choice, a number, a tick, a date and text", () => {
    expect(run("stage:review")).toEqual(["a"]);
    expect(run("hours:>2")).toEqual(["a"]);
    expect(run("hours:<=1")).toEqual(["b"]);
    expect(run("billable:yes")).toEqual(["a"]);
    expect(run("billable:no")).toEqual(["b", "c"]);
    expect(run("due-back:<7d")).toEqual(["a"]);
    expect(run("client:acme")).toEqual(["a"]);
  });
  it("knows set, unset and negation, and leaves unknown names unknown", () => {
    expect(run("stage:any")).toEqual(["a", "b"]);
    expect(run("no:stage")).toEqual(["c"]);
    expect(run("-stage:idea")).toEqual(["a", "c"]);
    expect(parseQuery("colour:red", fields).unknown).toEqual(["colour:red"]);
    expect(parseQuery("hours:lots", fields).unknown).toEqual(["hours:lots"]);
  });
});

describe("grouping by a field", () => {
  it("makes a group per choice, in order, plus one for unset", () => {
    const xs = [task({ fields: { "f-stage": "Review" } }), task({ fields: {} }), task({ fields: { "f-stage": "Gone" } })];
    const g = groupBy(xs, "field:f-stage", { projects: [], sections: [], project: null, today: TODAY, fields });
    expect(g.map((x) => [x.title, x.tasks.length])).toEqual([["Idea", 0], ["Doing", 0], ["Review", 1], ["Gone", 1], ["No Stage", 1]]);
  });
  it("splits a tick into yes and no, and dropping sets the value", () => {
    const g = groupBy([task({ fields: { "f-bill": true } }), task()], "field:f-bill", { projects: [], sections: [], project: null, today: TODAY, fields });
    expect(g.map((x) => x.tasks.length)).toEqual([1, 1]);
    expect(groupPatch("field:f-stage", "v:Review")).toEqual({ fields: { "f-stage": "Review" } });
    expect(groupPatch("field:f-bill", "no")).toEqual({ fields: { "f-bill": false } });
    expect(mergeFields(task({ fields: { "f-stage": "Idea", "f-hours": 2 } }), { "f-stage": "", "f-bill": true })).toEqual({ "f-hours": 2, "f-bill": true });
  });
});

describe("rules", () => {
  it("fire on the change they wait for", () => {
    const open = task();
    const done = { ...open, status: "done" as const };
    expect(triggers({ trigger: "completed", trigger_value: "" }, { before: open, after: done })).toBe(true);
    expect(triggers({ trigger: "completed", trigger_value: "" }, { before: done, after: done })).toBe(false);
    expect(triggers({ trigger: "created", trigger_value: "" }, { before: null, after: open })).toBe(true);
    expect(triggers({ trigger: "status", trigger_value: "doing" }, { before: open, after: { ...open, status: "doing" } })).toBe(true);
    expect(triggers({ trigger: "field", trigger_value: "f-stage" }, { before: open, after: { ...open, fields: { "f-stage": "Review" } } })).toBe(true);
    expect(triggers({ trigger: "field", trigger_value: "f-stage" }, { before: open, after: { ...open, fields: { "f-hours": 1 } } })).toBe(false);
  });

  it("act only when the task matches their filter and project", () => {
    const before = task({ project_id: "work", tags: ["client"] });
    const after = { ...before, status: "done" as const };
    const rules = [
      rule({ condition: "#client", actions: [{ type: "create_task", title: "Invoice for {title}", due: "+3d" }, { type: "add_tag", value: "#billed" }] }),
      rule({ condition: "#home", actions: [{ type: "set_priority", value: 1 }] }),
      rule({ project_id: "other", actions: [{ type: "set_priority", value: 2 }] }),
      rule({ enabled: false, actions: [{ type: "set_priority", value: 3 }] }),
    ];
    const r = runRules(rules, { before, after }, ctx);
    expect(r.fired.map((x) => x.id)).toEqual([rules[0].id]);
    expect(r.patch).toEqual({ tags: ["client", "billed"] });
    expect(r.create).toEqual([{ title: `Invoice for ${before.title}`, project_id: "work", due_on: "2026-12-31", tags: [] }]);
  });

  it("see what earlier rules did, and report only real changes", () => {
    const t = task({ priority: 1 });
    const rules = [
      rule({ trigger: "created", actions: [{ type: "set_field", field: "f-stage", value: "Idea" }] }),
      rule({ trigger: "created", condition: "stage:idea p:1", actions: [{ type: "set_due", value: "today" }, { type: "set_priority", value: 1 }] }),
    ];
    const r = runRules(rules, { before: null, after: t }, ctx);
    expect(r.patch).toEqual({ fields: { "f-stage": "Idea" }, due_on: TODAY });
    expect(r.fired).toHaveLength(2);
  });

  it("skip a rule whose filter no longer parses", () => {
    const t = task();
    const r = runRules([rule({ trigger: "created", condition: "gone:yes", actions: [{ type: "set_priority", value: 1 }] })], { before: null, after: t }, ctx);
    expect(r.fired).toEqual([]);
  });

  it("read as a sentence", () => {
    expect(relativeDay("+2w", TODAY)).toBe("2027-01-11");
    expect(relativeDay("none", TODAY)).toBeNull();
    expect(relativeDay("soon", TODAY)).toBeUndefined();
    const r = rule({ condition: "#client", project_id: "work", actions: [{ type: "create_task", title: "Invoice {title}", due: "+3d" }, { type: "set_field", field: "f-stage", value: "Review" }] });
    expect(describeRule(r, fields, [work])).toBe("When a task is completed in Work, if it matches #client: add “Invoice {title}”, due in 3 days and set Stage to Review.");
  });
});
