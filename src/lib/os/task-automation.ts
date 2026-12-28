// Rules wherever tasks are added or changed: Today, Focus, the evening
// wrap-up, capture, Inventory, Mind and Mind maps all go through addTask and
// changeTask, so a rule works the same everywhere. The Tasks screen has its
// rules and tasks loaded already; it runs them itself and shares finishRun
// and undoRun from here.
import { todayIso } from "./dates";
import { deleteRow, insertRow, listAll, listRows, listTaskDeps, OsSetupError, updateRow, type Task, type TaskField, type TaskRule } from "./db";
import { runRules, triggers, type RuleResult } from "./task-rules";

/** What a run of rules did, enough to say so and to take it back. */
export type Ran = {
  task: Task;
  /** The values the rules overwrote on the task, to put back on undo. */
  previous: Partial<Task>;
  made: Task[];
  fired: TaskRule[];
};

const optional = <T>(p: Promise<T>): Promise<T | null> => p.catch((e) => (e instanceof OsSetupError ? null : Promise.reject(e)));

let cache: Promise<{ rules: TaskRule[]; fields: TaskField[] }> | null = null;
/** After rules or fields change: load them afresh next time. */
export const forgetRules = () => {
  cache = null;
};
function load() {
  cache ??= Promise.all([optional(listRows("task_rules")), optional(listRows("task_fields"))]).then(
    ([r, f]) => ({ rules: (r ?? []).filter((x) => x.enabled).sort((a, b) => a.sort_key - b.sort_key), fields: f ?? [] }),
    (e) => {
      cache = null;
      throw e;
    },
  );
  return cache;
}

/** The rules a change sets off, worked out against your tasks as they are now. */
async function plan(before: Task | null, after: Task): Promise<RuleResult | null> {
  const { rules, fields } = await load();
  const live = rules.filter((r) => triggers(r, { before, after }));
  if (!live.length) return null;
  const [projects, deps, tasks] = await Promise.all([listAll("projects"), optional(listTaskDeps()), listAll("tasks")]);
  const r = runRules(live, { before, after }, { projects, deps: deps ?? [], tasks, today: todayIso(), fields });
  return r.fired.length ? r : null;
}

/**
 * After the task is saved with the rules' changes: adds the tasks they make
 * and counts the run. `before` is the task as it was just before the rules
 * touched it.
 */
export async function finishRun(r: RuleResult, before: Task, saved: Task): Promise<Ran> {
  const made = await Promise.all(r.create.map((row) => insertRow("tasks", row)));
  const at = new Date().toISOString();
  const fired = await Promise.all(r.fired.map((rule) => updateRow("task_rules", rule.id, { runs: rule.runs + 1, last_run_at: at }).catch(() => ({ ...rule, runs: rule.runs + 1, last_run_at: at }))));
  const previous = Object.fromEntries(Object.keys(r.patch).map((k) => [k, before[k as keyof Task] ?? null])) as Partial<Task>;
  return { task: saved, previous, made, fired };
}

/** Takes back what a run did: its tasks go, and the values it changed come back. */
export async function undoRun(ran: Ran): Promise<Task> {
  await Promise.all(ran.made.map((t) => deleteRow("tasks", t.id)));
  return Object.keys(ran.previous).length ? updateRow("tasks", ran.task.id, ran.previous) : ran.task;
}

/** Adds a task, then runs the "added" rules on it. A rule that fails never stops the task being added. */
export async function addTask(row: Partial<Task>): Promise<{ task: Task; ran: Ran | null }> {
  let task = await insertRow("tasks", row);
  try {
    const r = await plan(null, task);
    if (!r) return { task, ran: null };
    const before = task;
    if (Object.keys(r.patch).length) task = await updateRow("tasks", task.id, r.patch);
    return { task, ran: await finishRun(r, before, task) };
  } catch (e) {
    console.warn("Task rules didn't run", e);
    return { task, ran: null };
  }
}

/** Changes a task, with what the rules it sets off add, in one save. */
export async function changeTask(task: Task, changes: Partial<Task>): Promise<{ task: Task; ran: Ran | null }> {
  const after = { ...task, ...changes };
  const r = await plan(task, after).catch((e) => {
    console.warn("Task rules didn't run", e);
    return null;
  });
  const saved = await updateRow("tasks", task.id, r ? { ...changes, ...r.patch } : changes);
  if (!r) return { task: saved, ran: null };
  try {
    return { task: saved, ran: await finishRun(r, after, saved) };
  } catch (e) {
    console.warn("Task rules didn't finish", e);
    return { task: saved, ran: null };
  }
}
