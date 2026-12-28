// Automation rules for Tasks: "when a task is completed, if it matches
// +work, create a follow-up due in 3 days". The admin is a static site, so
// rules run in the browser, on the Tasks screen, right after the change
// that triggers them. Pure, so it can be tested and shown before it runs.
//
// One pass: what a rule changes doesn't trigger other rules (or itself),
// and tasks a rule creates don't run "created" rules. No loops, ever.
import type { FieldValue, Project, RuleAction, RuleTrigger, Task, TaskField, TaskRule, TaskStatus } from "./db";
import { applyQuery, dayOf, mergeFields, parseQuery, showValue, STATUS_LABEL, type Ctx } from "./task-query";
import { isOpen } from "./tasks";

export type RuleEvent = { before: Task | null; after: Task };
export type RuleResult = { patch: Partial<Task>; create: Partial<Task>[]; fired: TaskRule[] };

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** Whether a change is the one a rule waits for. */
export function triggers(rule: Pick<TaskRule, "trigger" | "trigger_value">, { before, after }: RuleEvent): boolean {
  switch (rule.trigger) {
    case "created":
      return before === null;
    case "completed":
      return before !== null && isOpen(before) && after.status === "done";
    case "status":
      return before !== null && before.status !== after.status && after.status === rule.trigger_value;
    case "field":
      return before !== null && !same(before.fields?.[rule.trigger_value], after.fields?.[rule.trigger_value]);
  }
}

/** "+3d", "today", "none": a due date relative to today; undefined if it doesn't parse. */
export function relativeDay(v: string, today: string): string | null | undefined {
  if (v === "none") return null;
  return dayOf(v, today) ?? undefined;
}

/** What one action changes on the task, given what it looks like so far. */
function applyAction(a: RuleAction, t: Task, today: string): { patch: Partial<Task>; create?: Partial<Task> } {
  switch (a.type) {
    case "set_status":
      return { patch: { status: a.value } };
    case "set_priority":
      return { patch: { priority: a.value } };
    case "add_tag": {
      const tag = a.value.replace(/^#/, "").trim().toLowerCase();
      return { patch: tag && !t.tags.includes(tag) ? { tags: [...t.tags, tag] } : {} };
    }
    case "remove_tag": {
      const tag = a.value.replace(/^#/, "").trim().toLowerCase();
      return { patch: t.tags.includes(tag) ? { tags: t.tags.filter((x) => x !== tag) } : {} };
    }
    case "set_field":
      return { patch: { fields: mergeFields(t, { [a.field]: a.value }) } };
    case "set_due": {
      const day = relativeDay(a.value, today);
      if (day === undefined) return { patch: {} };
      return { patch: day === null ? { due_on: null, due_time: null } : t.start_on && t.start_on > day ? { due_on: day, start_on: day } : { due_on: day } };
    }
    case "move_project":
      return { patch: t.project_id === a.value ? {} : { project_id: a.value, section_id: null } };
    case "create_task": {
      const title = a.title.replaceAll("{title}", t.title).trim().slice(0, 300) || t.title.slice(0, 300);
      const due = a.due ? relativeDay(a.due, today) : null;
      return { patch: {}, create: { title, project_id: t.project_id, due_on: due ?? null, tags: [] } };
    }
  }
}

/**
 * Runs the enabled rules a change triggers, in order. Each rule sees the
 * task as earlier rules left it; its filter decides whether it acts.
 */
export function runRules(rules: TaskRule[], event: RuleEvent, ctx: Ctx): RuleResult {
  let task = event.after;
  const patch: Partial<Task> = {};
  const create: Partial<Task>[] = [];
  const fired: TaskRule[] = [];
  for (const rule of rules) {
    if (!rule.enabled || !triggers(rule, event)) continue;
    if (rule.project_id && task.project_id !== rule.project_id) continue;
    // A filter of "" matches everything, cancelled tasks included.
    const q = parseQuery(rule.condition, ctx.fields);
    if (q.unknown.length) continue;
    if (rule.condition.trim() && !applyQuery([{ ...task, archived_at: null }], { ...q, hasStatus: true }, ctx).length) continue;
    for (const a of rule.actions) {
      const r = applyAction(a, task, ctx.today);
      Object.assign(patch, r.patch);
      task = { ...task, ...r.patch };
      if (r.create) create.push(r.create);
    }
    fired.push(rule);
  }
  // Only what actually differs from the task as saved.
  const real = Object.fromEntries(Object.entries(patch).filter(([k, v]) => !same(v, event.after[k as keyof Task]))) as Partial<Task>;
  return { patch: real, create, fired };
}

// ── Saying a rule in words ───────────────────────────────────────────────

export const TRIGGER_LABEL: Record<RuleTrigger, string> = {
  created: "a task is added",
  completed: "a task is completed",
  status: "a task moves to a status",
  field: "a field changes",
};

export const ACTION_LABEL: Record<RuleAction["type"], string> = {
  set_status: "Set status",
  set_priority: "Set priority",
  add_tag: "Add tag",
  remove_tag: "Remove tag",
  set_field: "Set a field",
  set_due: "Set due date",
  move_project: "Move to project",
  create_task: "Create a task",
};

const dueWords = (v: string) => (v === "none" ? "no date" : v === "today" ? "today" : v === "tomorrow" ? "tomorrow" : /^\+?(\d+)([dw])$/.test(v) ? `in ${v.replace(/^\+?(\d+)([dw])$/, (_, n, u) => `${n} ${u === "w" ? "week" : "day"}${n === "1" ? "" : "s"}`)}` : v);

export function describeTrigger(rule: Pick<TaskRule, "trigger" | "trigger_value">, fields: TaskField[]): string {
  if (rule.trigger === "status") return `a task moves to ${STATUS_LABEL[rule.trigger_value as TaskStatus] ?? rule.trigger_value}`;
  if (rule.trigger === "field") return `${fields.find((f) => f.id === rule.trigger_value)?.name ?? "a field"} changes`;
  return TRIGGER_LABEL[rule.trigger];
}

export function describeAction(a: RuleAction, fields: TaskField[], projects: Project[]): string {
  switch (a.type) {
    case "set_status":
      return `set status to ${STATUS_LABEL[a.value]}`;
    case "set_priority":
      return a.value === 4 ? "clear the priority" : `set priority ${a.value}`;
    case "add_tag":
      return `add #${a.value.replace(/^#/, "")}`;
    case "remove_tag":
      return `remove #${a.value.replace(/^#/, "")}`;
    case "set_field": {
      const f = fields.find((x) => x.id === a.field);
      if (!f) return "set a field that was deleted";
      return a.value === null || a.value === "" ? `clear ${f.name}` : `set ${f.name} to ${showValue(f, a.value as FieldValue)}`;
    }
    case "set_due":
      return a.value === "none" ? "clear the due date" : `make it due ${dueWords(a.value)}`;
    case "move_project":
      return a.value ? `move it to ${projects.find((p) => p.id === a.value)?.name ?? "a project"}` : "take it out of its project";
    case "create_task":
      return `add “${a.title}”${a.due ? `, due ${dueWords(a.due)}` : ""}`;
  }
}

/** "When a task is completed, if it matches +work: add “Invoice {title}”, due in 3 days." */
export function describeRule(rule: Pick<TaskRule, "trigger" | "trigger_value" | "condition" | "actions" | "project_id">, fields: TaskField[], projects: Project[]): string {
  const where = rule.project_id ? ` in ${projects.find((p) => p.id === rule.project_id)?.name ?? "a project"}` : "";
  const cond = rule.condition.trim() ? `, if it matches ${rule.condition.trim()}` : "";
  const acts = rule.actions.map((a) => describeAction(a, fields, projects));
  const list = acts.length > 1 ? `${acts.slice(0, -1).join(", ")} and ${acts.at(-1)}` : (acts[0] ?? "");
  return `When ${describeTrigger(rule, fields)}${where}${cond}: ${list}.`;
}

/** Rules to start from, so the page is never a blank form. */
export const RULE_IDEAS: { name: string; trigger: RuleTrigger; trigger_value?: string; condition: string; actions: RuleAction[] }[] = [
  { name: "Urgent goes to today", trigger: "created", condition: "p:1 no:due", actions: [{ type: "set_due", value: "today" }] },
  { name: "Doing means today", trigger: "status", trigger_value: "doing", condition: "no:due", actions: [{ type: "set_due", value: "today" }] },
  { name: "Follow up after a week", trigger: "completed", condition: "#followup", actions: [{ type: "create_task", title: "Follow up: {title}", due: "+7d" }] },
];

/** The note after rules ran: "Rule ran: “Invoice clients”", "Added “Invoice Acme”." */
export function ruleNotice(fired: { name: string }[], made: { title: string }[]): { title: string; body?: string } {
  const names = fired.map((x) => `“${x.name}”`).join(", ");
  return { title: fired.length > 1 ? `Rules ran: ${names}` : `Rule ran: ${names}`, body: made.length ? `Added ${made.map((t) => `“${t.title}”`).join(", ")}.` : undefined };
}
