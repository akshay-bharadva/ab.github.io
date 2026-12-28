"use client";
// Fields & rules: your own columns on every task, and "when this happens,
// do that" rules that run as you add and change tasks on the Tasks screen.
import { CalendarDays, CheckSquare, Hash, ListChecks, Plus, Trash2, Type, Wand2, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { timeAgo } from "@/lib/admin/time";
import { todayIso } from "@/lib/os/dates";
import { forgetRules } from "@/lib/os/task-automation";
import { deleteRow, insertRow, listAll, listRows, updateRow, type FieldKind, type FieldValue, type Priority, type Project, type RuleAction, type RuleTrigger, type Task, type TaskField, type TaskRule, type TaskStatus } from "@/lib/os/db";
import { applyQuery, fieldValue, parseQuery, STATUS_LABEL } from "@/lib/os/task-query";
import { ACTION_LABEL, describeRule, relativeDay, RULE_IDEAS, TRIGGER_LABEL } from "@/lib/os/task-rules";
import { Shell } from "../admin-shell";
import { Button, cx, IconButton, Input, Select, Skeleton } from "../admin-ui";
import { GateNotice } from "../screens";
import { useToast } from "../toast";
import { useAdminGate } from "../use-admin-gate";
import { OsProblem } from "./shared";
import { FieldInput } from "./tasks-fields";

const KINDS: { id: FieldKind; label: string; icon: typeof Type; hint: string }[] = [
  { id: "select", label: "Choice", icon: ListChecks, hint: "One of a few options: a stage, a size" },
  { id: "number", label: "Number", icon: Hash, hint: "Hours, points, an amount" },
  { id: "date", label: "Date", icon: CalendarDays, hint: "Waiting until, follow up on" },
  { id: "checkbox", label: "Tick", icon: CheckSquare, hint: "Yes or no: billable, needs review" },
  { id: "text", label: "Text", icon: Type, hint: "A client, a link, a reference" },
];
const kindOf = (k: FieldKind) => KINDS.find((x) => x.id === k)!;

const FIELD_IDEAS: { name: string; kind: FieldKind; options?: string[] }[] = [
  { name: "Stage", kind: "select", options: ["Idea", "Doing", "Review", "Shipped"] },
  { name: "Hours", kind: "number" },
  { name: "Billable", kind: "checkbox" },
  { name: "Waiting-until", kind: "date" },
  { name: "Client", kind: "text" },
];

const sorted = <T extends { sort_key: number }>(xs: T[]) => [...xs].sort((a, b) => a.sort_key - b.sort_key);

export function TasksCustomizeScreen() {
  const { screen, error: gateError } = useAdminGate(["ready"]);
  const [fields, setFields] = useState<TaskField[] | null>(null);
  const [rules, setRules] = useState<TaskRule[] | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [error, setError] = useState<unknown>(null);
  // Other screens load rules once; after a change here they load them again.
  useEffect(() => forgetRules(), [fields, rules]);

  useEffect(() => {
    if (screen !== "ready") return;
    Promise.all([listRows("task_fields"), listRows("task_rules"), listAll("projects"), listAll("tasks")]).then(([f, r, p, t]) => {
      setFields(sorted(f));
      setRules(sorted(r));
      setProjects(p.sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name)));
      setTasks(t);
    }, setError);
  }, [screen]);

  if (screen !== "ready") return <GateNotice screen={screen} error={gateError} />;

  return (
    <Shell title="Fields & rules" crumbs={[{ label: "Plan" }, { label: "Tasks", href: "/admin/tasks/" }]} wide>
      <header className="mb-6">
        <h1 className="a-h1">Fields &amp; rules</h1>
        <p className="mt-1 max-w-2xl text-[13.5px] text-a-muted">Give tasks the details your work needs, then let rules do the small chores: set a date, add a tag, line up the follow-up.</p>
      </header>
      <OsProblem error={error} />
      {fields === null || rules === null ? (
        !error && <Skeleton className="h-80" />
      ) : (
        <div className="grid items-start gap-x-10 gap-y-10 xl:grid-cols-12">
          <Fields fields={fields} tasks={tasks} rules={rules} setFields={setFields} setTasks={setTasks} onError={setError} />
          <Rules rules={rules} fields={fields} projects={projects} tasks={tasks} setRules={setRules} onError={setError} />
        </div>
      )}
    </Shell>
  );
}

// ── Fields ───────────────────────────────────────────────────────────────

function Fields({ fields, tasks, rules, setFields, setTasks, onError }: { fields: TaskField[]; tasks: Task[]; rules: TaskRule[]; setFields: (f: TaskField[]) => void; setTasks: (t: Task[]) => void; onError: (e: unknown) => void }) {
  const [name, setName] = useState("");
  const [kind, setKind] = useState<FieldKind>("select");
  const [options, setOptions] = useState("");
  const [busy, setBusy] = useState(false);
  const { toast } = useToast();
  const clean = (s: string) => s.trim().replace(/[\s:"]+/g, "-").slice(0, 40);
  const taken = (n: string, except?: string) => fields.some((f) => f.id !== except && f.name.toLowerCase() === n.toLowerCase());
  const parseOptions = (s: string) => [...new Set(s.split(",").map((o) => o.trim().slice(0, 40)).filter(Boolean))].slice(0, 30);

  const add = async (row: { name: string; kind: FieldKind; options?: string[] }) => {
    const n = clean(row.name);
    if (!n || taken(n)) return;
    setBusy(true);
    try {
      const created = await insertRow("task_fields", { name: n, kind: row.kind, options: row.kind === "select" ? (row.options ?? []) : [] });
      setFields([...fields, created]);
      setName("");
      setOptions("");
      toast({ tone: "ok", title: `Added “${n}”`, body: "It shows on every task’s details and as a column in the Table." });
    } catch (e) {
      onError(e);
    } finally {
      setBusy(false);
    }
  };

  const save = async (f: TaskField, changes: Partial<TaskField>) => {
    try {
      const saved = await updateRow("task_fields", f.id, changes);
      setFields(fields.map((x) => (x.id === f.id ? saved : x)));
    } catch (e) {
      onError(e);
    }
  };

  const remove = async (f: TaskField) => {
    try {
      await deleteRow("task_fields", f.id);
      // Take its values off the tasks that had one.
      const had = tasks.filter((t) => t.fields && f.id in t.fields);
      const saved = await Promise.all(
        had.map((t) => {
          const rest = { ...t.fields };
          delete rest[f.id];
          return updateRow("tasks", t.id, { fields: rest });
        }),
      );
      setTasks(tasks.map((t) => saved.find((s) => s.id === t.id) ?? t));
      setFields(fields.filter((x) => x.id !== f.id));
      toast({ tone: "ok", title: `Deleted “${f.name}”`, body: had.length ? `Cleared from ${had.length} task${had.length === 1 ? "" : "s"}.` : undefined });
    } catch (e) {
      onError(e);
    }
  };

  return (
    <section aria-label="Fields" className="min-w-0 xl:col-span-5" data-testid="task-fields">
      <h2 className="a-label flex items-center gap-2">
        Fields <span className="h-px flex-1 bg-a-line" />
      </h2>
      {fields.length > 0 ? (
        <ul className="mt-3 divide-y divide-a-line border-y border-a-line">
          {fields.map((f) => (
            <FieldRow key={f.id} field={f} used={tasks.filter((t) => fieldValue(t, f) !== undefined).length} inRules={rules.filter((r) => (r.trigger === "field" && r.trigger_value === f.id) || r.actions.some((a) => a.type === "set_field" && a.field === f.id)).length} taken={(n) => taken(n, f.id)} clean={clean} parseOptions={parseOptions} onSave={(c) => save(f, c)} onDelete={() => remove(f)} />
          ))}
        </ul>
      ) : (
        <div className="mt-3">
          <p className="text-[13px] text-a-muted">No fields yet. Start from one of these, or make your own below.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {FIELD_IDEAS.map((i) => {
              const K = kindOf(i.kind).icon;
              return (
                <button key={i.name} type="button" onClick={() => add(i)} disabled={busy} className="inline-flex items-center gap-1.5 rounded-full border border-a-line px-3 py-1 text-[12.5px] hover:border-a-line-strong hover:bg-a-hover">
                  <K className="size-3.5 text-a-muted" aria-hidden />
                  {i.name}
                  <span className="text-a-faint">{kindOf(i.kind).label.toLowerCase()}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <form
        className="mt-5 space-y-3 rounded-[var(--a-radius)] border border-dashed border-a-line-strong p-4"
        onSubmit={(e) => {
          e.preventDefault();
          add({ name, kind, options: parseOptions(options) });
        }}
      >
        <p className="text-[13px] font-medium">New field</p>
        <div className="flex flex-wrap gap-2">
          <Input id="field-name" aria-label="Field name" placeholder="Name, e.g. Stage" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} className="w-44" />
          <Select id="field-kind" aria-label="Field type" value={kind} onChange={(e) => setKind(e.target.value as FieldKind)} className="w-auto">
            {KINDS.map((k) => (
              <option key={k.id} value={k.id}>
                {k.label}
              </option>
            ))}
          </Select>
        </div>
        <p className="text-[12px] text-a-muted">{kindOf(kind).hint}</p>
        {kind === "select" && <Input id="field-options" aria-label="Choices" placeholder="Choices, separated by commas: Idea, Doing, Review" value={options} onChange={(e) => setOptions(e.target.value)} />}
        {name && clean(name) !== name.trim() && <p className="text-[12px] text-a-muted">Saved as “{clean(name)}”, so it works in filters.</p>}
        {name && taken(clean(name)) && <p className="text-[12px] text-a-bad">There’s already a field called that.</p>}
        <Button type="submit" size="sm" icon={<Plus className="size-3.5" />} busy={busy} disabled={!clean(name) || taken(clean(name)) || (kind === "select" && !parseOptions(options).length)}>
          Add field
        </Button>
      </form>
    </section>
  );
}

function FieldRow({ field, used, inRules, taken, clean, parseOptions, onSave, onDelete }: { field: TaskField; used: number; inRules: number; taken: (n: string) => boolean; clean: (s: string) => string; parseOptions: (s: string) => string[]; onSave: (c: Partial<TaskField>) => void; onDelete: () => void }) {
  const [confirm, setConfirm] = useState(false);
  const K = kindOf(field.kind);
  return (
    <li className="py-3" data-field-row={field.name}>
      <div className="flex items-center gap-3">
        <K.icon className="size-4 shrink-0 text-a-muted" aria-label={K.label} />
        <input
          aria-label={`Name of ${field.name}`}
          defaultValue={field.name}
          maxLength={40}
          onBlur={(e) => {
            const n = clean(e.target.value);
            if (n && n !== field.name && !taken(n)) onSave({ name: n });
            else e.target.value = field.name;
          }}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
          className="min-w-0 flex-1 rounded bg-transparent px-1 text-[14px] font-medium outline-none hover:bg-a-hover focus:bg-a-hover"
        />
        <span className="shrink-0 text-[12px] text-a-faint tabular-nums">
          {used ? `on ${used} task${used === 1 ? "" : "s"}` : "unused"}
        </span>
        {confirm ? (
          <span className="flex shrink-0 gap-1">
            <Button size="sm" variant="danger" onClick={onDelete}>
              Delete
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setConfirm(false)}>
              Keep
            </Button>
          </span>
        ) : (
          <IconButton label={`Delete ${field.name}…`} onClick={() => setConfirm(true)}>
            <Trash2 className="size-4" />
          </IconButton>
        )}
      </div>
      {confirm && (
        <p className="mt-1 pl-7 text-[12px] text-a-bad">
          Its values come off {used} task{used === 1 ? "" : "s"}
          {inRules ? `, and ${inRules} rule${inRules === 1 ? "" : "s"} using it will stop working` : ""}.
        </p>
      )}
      {field.kind === "select" && (
        <input
          aria-label={`Choices for ${field.name}`}
          defaultValue={field.options.join(", ")}
          onBlur={(e) => {
            const next = parseOptions(e.target.value);
            if (next.length && next.join(",") !== field.options.join(",")) onSave({ options: next });
            else e.target.value = field.options.join(", ");
          }}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
          className="mt-1 ml-6 w-[calc(100%-1.5rem)] rounded bg-transparent px-1 text-[12.5px] text-a-muted outline-none hover:bg-a-hover focus:bg-a-hover"
        />
      )}
    </li>
  );
}

// ── Rules ────────────────────────────────────────────────────────────────

type Draft = { id?: string; name: string; trigger: RuleTrigger; trigger_value: string; condition: string; project_id: string | null; actions: RuleAction[] };
const BLANK: Draft = { name: "", trigger: "completed", trigger_value: "", condition: "", project_id: null, actions: [{ type: "add_tag", value: "" }] };

function Rules({ rules, fields, projects, tasks, setRules, onError }: { rules: TaskRule[]; fields: TaskField[]; projects: Project[]; tasks: Task[]; setRules: (r: TaskRule[]) => void; onError: (e: unknown) => void }) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const { toast } = useToast();

  const save = async (d: Draft) => {
    const row = { name: d.name.trim().slice(0, 80), trigger: d.trigger, trigger_value: d.trigger_value, condition: d.condition.trim(), project_id: d.project_id, actions: d.actions };
    try {
      if (d.id) {
        const saved = await updateRow("task_rules", d.id, row);
        setRules(rules.map((r) => (r.id === d.id ? saved : r)));
      } else {
        const created = await insertRow("task_rules", row);
        setRules([...rules, created]);
      }
      setDraft(null);
      toast({ tone: "ok", title: d.id ? "Rule saved" : "Rule on", body: "It runs as you add and change tasks on the Tasks screen." });
    } catch (e) {
      onError(e);
    }
  };
  const toggle = async (r: TaskRule) => {
    try {
      const saved = await updateRow("task_rules", r.id, { enabled: !r.enabled });
      setRules(rules.map((x) => (x.id === r.id ? saved : x)));
    } catch (e) {
      onError(e);
    }
  };
  const remove = async (r: TaskRule) => {
    try {
      await deleteRow("task_rules", r.id);
      setRules(rules.filter((x) => x.id !== r.id));
    } catch (e) {
      onError(e);
    }
  };

  return (
    <section aria-label="Rules" className="min-w-0 xl:col-span-7" data-testid="task-rules">
      <h2 className="a-label flex items-center gap-2">
        Rules <span className="h-px flex-1 bg-a-line" />
      </h2>
      {rules.length > 0 && (
        <ul className="mt-3 space-y-2">
          {rules.map((r) => (
            <RuleRow key={r.id} rule={r} sentence={describeRule(r, fields, projects)} onToggle={() => toggle(r)} onEdit={() => setDraft({ id: r.id, name: r.name, trigger: r.trigger, trigger_value: r.trigger_value, condition: r.condition, project_id: r.project_id, actions: r.actions })} onDelete={() => remove(r)} />
          ))}
        </ul>
      )}
      {!draft && rules.length === 0 && (
        <div className="mt-3">
          <p className="text-[13px] text-a-muted">No rules yet. Pick one to start from: you can change it before it’s saved.</p>
          <ul className="mt-3 grid gap-2 sm:grid-cols-3">
            {RULE_IDEAS.map((i) => (
              <li key={i.name}>
                <button type="button" onClick={() => setDraft({ name: i.name, trigger: i.trigger, trigger_value: i.trigger_value ?? "", condition: i.condition, project_id: null, actions: i.actions })} className="h-full w-full rounded-[var(--a-radius)] border border-a-line p-3 text-left hover:border-a-line-strong hover:bg-a-hover">
                  <span className="block text-[13px] font-medium">{i.name}</span>
                  <span className="mt-1 block text-[12px] text-a-muted">{describeRule({ ...i, trigger_value: i.trigger_value ?? "", project_id: null }, fields, projects)}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {draft ? (
        <RuleEditor key={draft.id ?? "new"} initial={draft} fields={fields} projects={projects} tasks={tasks} onSave={save} onCancel={() => setDraft(null)} />
      ) : (
        <Button className="mt-4" size="sm" variant="secondary" icon={<Wand2 className="size-3.5" />} onClick={() => setDraft(BLANK)}>
          New rule
        </Button>
      )}
    </section>
  );
}

function RuleRow({ rule, sentence, onToggle, onEdit, onDelete }: { rule: TaskRule; sentence: string; onToggle: () => void; onEdit: () => void; onDelete: () => void }) {
  const [confirm, setConfirm] = useState(false);
  return (
    <li className={cx("rounded-[var(--a-radius)] border border-a-line p-4", !rule.enabled && "opacity-60")} data-rule={rule.name}>
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-[14px] font-medium">{rule.name}</p>
          <p className="mt-0.5 text-[13px] text-a-muted">{sentence}</p>
          <p className="mt-1.5 text-[12px] text-a-faint" data-testid="rule-runs">
            {rule.runs ? `Ran ${rule.runs} time${rule.runs === 1 ? "" : "s"}${rule.last_run_at ? `, last ${timeAgo(rule.last_run_at)}` : ""}` : "Hasn’t run yet"}
          </p>
        </div>
        <button type="button" role="switch" aria-checked={rule.enabled} aria-label={`${rule.name}: on`} onClick={onToggle} className="relative mt-0.5 h-5 w-9 shrink-0 rounded-full bg-a-line-strong transition-colors aria-checked:bg-a-accent">
          <span className={cx("absolute top-0.5 left-0.5 size-4 rounded-full bg-white shadow transition-transform", rule.enabled && "translate-x-4")} />
        </button>
      </div>
      <div className="mt-2 flex gap-1">
        <Button size="sm" variant="ghost" onClick={onEdit}>
          Edit
        </Button>
        {confirm ? (
          <>
            <Button size="sm" variant="danger" onClick={onDelete}>
              Delete rule
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setConfirm(false)}>
              Keep
            </Button>
          </>
        ) : (
          <Button size="sm" variant="ghost" onClick={() => setConfirm(true)}>
            Delete…
          </Button>
        )}
      </div>
    </li>
  );
}

const ACTION_TYPES = Object.keys(ACTION_LABEL) as RuleAction["type"][];
function blankAction(type: RuleAction["type"], fields: TaskField[]): RuleAction {
  switch (type) {
    case "set_status":
      return { type, value: "doing" };
    case "set_priority":
      return { type, value: 1 };
    case "add_tag":
    case "remove_tag":
      return { type, value: "" };
    case "set_field":
      return { type, field: fields[0]?.id ?? "", value: null };
    case "set_due":
      return { type, value: "today" };
    case "move_project":
      return { type, value: null };
    case "create_task":
      return { type, title: "Follow up: {title}", due: "+3d" };
  }
}
const actionOk = (a: RuleAction, fields: TaskField[]) =>
  a.type === "add_tag" || a.type === "remove_tag" ? Boolean(a.value.replace(/^#/, "").trim()) : a.type === "set_field" ? fields.some((f) => f.id === a.field) : a.type === "set_due" ? relativeDay(a.value, todayIso()) !== undefined : a.type === "create_task" ? Boolean(a.title.trim()) : true;

function RuleEditor({ initial, fields, projects, tasks, onSave, onCancel }: { initial: Draft; fields: TaskField[]; projects: Project[]; tasks: Task[]; onSave: (d: Draft) => Promise<void>; onCancel: () => void }) {
  const [d, setD] = useState<Draft>(initial);
  const [busy, setBusy] = useState(false);
  const set = (c: Partial<Draft>) => setD((x) => ({ ...x, ...c }));
  const setAction = (i: number, a: RuleAction) => set({ actions: d.actions.map((x, j) => (j === i ? a : x)) });
  const query = useMemo(() => parseQuery(d.condition, fields), [d.condition, fields]);
  const today = todayIso();
  const matching = useMemo(() => (d.condition.trim() && !query.unknown.length ? applyQuery(tasks, query, { projects, deps: [], tasks, today, fields }).filter((t) => !d.project_id || t.project_id === d.project_id).length : null), [d.condition, d.project_id, query, tasks, projects, today, fields]);
  const ok = d.name.trim() && !query.unknown.length && d.actions.length > 0 && d.actions.every((a) => actionOk(a, fields)) && (d.trigger !== "field" || fields.some((f) => f.id === d.trigger_value)) && (d.trigger !== "status" || d.trigger_value);

  return (
    <form
      aria-label={initial.id ? "Edit rule" : "New rule"}
      className="mt-4 space-y-4 rounded-[var(--a-radius)] border border-a-line-strong bg-a-panel p-5"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!ok) return;
        setBusy(true);
        await onSave(d);
        setBusy(false);
      }}
    >
      <Input id="rule-name" aria-label="Rule name" placeholder="Name this rule" value={d.name} maxLength={80} onChange={(e) => set({ name: e.target.value })} className="text-[14px] font-medium" />

      <Step label="When">
        <Select id="rule-trigger" aria-label="When" value={d.trigger} onChange={(e) => set({ trigger: e.target.value as RuleTrigger, trigger_value: e.target.value === "status" ? "doing" : e.target.value === "field" ? (fields[0]?.id ?? "") : "" })} className="w-auto">
          {(Object.keys(TRIGGER_LABEL) as RuleTrigger[]).filter((t) => t !== "field" || fields.length).map((t) => (
            <option key={t} value={t}>
              {TRIGGER_LABEL[t]}
            </option>
          ))}
        </Select>
        {d.trigger === "status" && (
          <Select aria-label="Status" value={d.trigger_value} onChange={(e) => set({ trigger_value: e.target.value })} className="w-auto">
            {(["todo", "doing", "cancelled"] as TaskStatus[]).map((s) => (
              <option key={s} value={s}>
                {STATUS_LABEL[s]}
              </option>
            ))}
          </Select>
        )}
        {d.trigger === "field" && (
          <Select aria-label="Which field" value={d.trigger_value} onChange={(e) => set({ trigger_value: e.target.value })} className="w-auto">
            {fields.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </Select>
        )}
        <Select aria-label="In project" value={d.project_id ?? ""} onChange={(e) => set({ project_id: e.target.value || null })} className="w-auto">
          <option value="">in any project</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              in {p.name}
            </option>
          ))}
        </Select>
      </Step>

      <Step label="If it matches">
        <div className="w-full">
          <Input id="rule-condition" aria-label="Only if it matches" placeholder="Optional filter: #client p:1 stage:review" value={d.condition} onChange={(e) => set({ condition: e.target.value })} spellCheck={false} />
          <p className={cx("mt-1 text-[12px]", query.unknown.length ? "text-a-bad" : "text-a-muted")} role="status">
            {query.unknown.length ? `Not understood: ${query.unknown.join(" ")}` : matching === null ? "Leave empty to act on every task." : `${matching} task${matching === 1 ? "" : "s"} match this right now.`}
          </p>
        </div>
      </Step>

      <Step label="Then">
        <ol className="w-full space-y-2">
          {d.actions.map((a, i) => (
            <li key={i} className="flex flex-wrap items-center gap-2" data-action={i}>
              <Select aria-label={`Action ${i + 1}`} value={a.type} onChange={(e) => setAction(i, blankAction(e.target.value as RuleAction["type"], fields))} className="w-auto">
                {ACTION_TYPES.filter((t) => t !== "set_field" || fields.length).map((t) => (
                  <option key={t} value={t}>
                    {ACTION_LABEL[t]}
                  </option>
                ))}
              </Select>
              <ActionValue action={a} fields={fields} projects={projects} onChange={(x) => setAction(i, x)} index={i} />
              {d.actions.length > 1 && (
                <IconButton label={`Remove action ${i + 1}`} onClick={() => set({ actions: d.actions.filter((_, j) => j !== i) })}>
                  <X className="size-4" />
                </IconButton>
              )}
            </li>
          ))}
        </ol>
        {d.actions.length < 10 && (
          <Button type="button" size="sm" variant="ghost" icon={<Plus className="size-3.5" />} onClick={() => set({ actions: [...d.actions, blankAction("add_tag", fields)] })}>
            Add an action
          </Button>
        )}
      </Step>

      <p className="border-t border-a-line pt-3 text-[13px]" data-testid="rule-preview">
        {describeRule(d, fields, projects)}
      </p>
      <div className="flex gap-2">
        <Button type="submit" busy={busy} disabled={!ok}>
          {initial.id ? "Save rule" : "Turn rule on"}
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function Step({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-2 sm:grid-cols-[110px_minmax(0,1fr)] sm:items-start">
      <p className="pt-1.5 text-[12.5px] font-medium text-a-muted">{label}</p>
      <div className="flex min-w-0 flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}

const DUE_CHOICES = [
  ["today", "today"],
  ["tomorrow", "tomorrow"],
  ["+3d", "in 3 days"],
  ["+7d", "in a week"],
  ["+14d", "in 2 weeks"],
  ["none", "no date"],
] as const;

function ActionValue({ action: a, fields, projects, onChange, index }: { action: RuleAction; fields: TaskField[]; projects: Project[]; onChange: (a: RuleAction) => void; index: number }) {
  const label = `Action ${index + 1} value`;
  switch (a.type) {
    case "set_status":
      return (
        <Select aria-label={label} value={a.value} onChange={(e) => onChange({ ...a, value: e.target.value as TaskStatus })} className="w-auto">
          {(["todo", "doing", "done", "cancelled"] as TaskStatus[]).map((s) => (
            <option key={s} value={s}>
              {STATUS_LABEL[s]}
            </option>
          ))}
        </Select>
      );
    case "set_priority":
      return (
        <Select aria-label={label} value={a.value} onChange={(e) => onChange({ ...a, value: Number(e.target.value) as Priority })} className="w-auto">
          {[1, 2, 3, 4].map((p) => (
            <option key={p} value={p}>
              {p === 4 ? "No priority" : `Priority ${p}`}
            </option>
          ))}
        </Select>
      );
    case "add_tag":
    case "remove_tag":
      return <Input aria-label={label} placeholder="tag" value={a.value} maxLength={40} onChange={(e) => onChange({ ...a, value: e.target.value.replace(/\s+/g, "-") })} className="w-36" />;
    case "set_field": {
      const f = fields.find((x) => x.id === a.field);
      return (
        <>
          <Select aria-label={`${label}: field`} value={a.field} onChange={(e) => onChange({ ...a, field: e.target.value, value: null })} className="w-auto">
            {fields.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </Select>
          {f && <FieldInput key={f.id} field={f} compact value={a.value === null ? undefined : (a.value as FieldValue)} onChange={(v) => onChange({ ...a, value: v })} />}
        </>
      );
    }
    case "set_due":
      return (
        <Select aria-label={label} value={a.value} onChange={(e) => onChange({ ...a, value: e.target.value })} className="w-auto">
          {DUE_CHOICES.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </Select>
      );
    case "move_project":
      return (
        <Select aria-label={label} value={a.value ?? ""} onChange={(e) => onChange({ ...a, value: e.target.value || null })} className="w-auto">
          <option value="">No project</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </Select>
      );
    case "create_task":
      return (
        <>
          <Input aria-label={`${label}: title`} value={a.title} maxLength={300} onChange={(e) => onChange({ ...a, title: e.target.value })} className="w-56" title="{title} becomes the task’s own title" />
          <Select aria-label={`${label}: due`} value={a.due ?? "none"} onChange={(e) => onChange({ ...a, due: e.target.value === "none" ? undefined : e.target.value })} className="w-auto">
            {DUE_CHOICES.map(([v, l]) => (
              <option key={v} value={v}>
                due {l}
              </option>
            ))}
          </Select>
        </>
      );
  }
}
