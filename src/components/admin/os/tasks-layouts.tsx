"use client";
// The four ways to see tasks: List, Table, Board (sticky notes) and Timeline.
// All take the same groups from the views engine (src/lib/os/task-query.ts)
// and the same actions, so a task behaves the same wherever it's shown.
import { CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, CornerDownRight, Flag, GripVertical, Lock, NotebookText, Pencil, Plus, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { addDaysIso, daysBetween, dueLabel } from "@/lib/os/dates";
import type { Priority, Project, Task, TaskDep, TaskField, TaskSection, TaskStatus } from "@/lib/os/db";
import { blockers, datePatch, fieldValue, groupPatch, mergeFields, shiftDates, STATUS_LABEL, subtaskProgress, subtasksOf, timeline, type Group, type SortBy, type ViewSpec } from "@/lib/os/task-query";
import { isOpen, stickyTilt } from "@/lib/os/tasks";
import { cx, Input, Select } from "../admin-ui";
import { Burst } from "./cheer";
import { COLOR_CLASS, PRIORITY } from "./shared";
import { FieldChips, FieldInput } from "./tasks-fields";

export type Actions = {
  /** Tick or untick. */
  toggle: (t: Task) => void;
  patch: (t: Task, changes: Partial<Task>) => void;
  open: (id: string) => void;
  /** Dropped into group `key` at `index` of `list` (the group as shown). */
  drop: (t: Task, key: string, index: number, list: Task[]) => void;
  sort: (by: SortBy) => void;
};
export type SectionOps = { add: (name: string) => void; rename: (id: string, name: string) => void; remove: (id: string) => void };
export type LayoutProps = {
  groups: Group[];
  spec: ViewSpec;
  all: Task[];
  projects: Project[];
  sections: TaskSection[];
  deps: TaskDep[];
  today: string;
  openId: string | null;
  /** In a project, its id: the project column stays out. */
  project: string | null;
  act: Actions;
  sectionOps: SectionOps | null;
  /** Your own fields (schema v26); empty without them. */
  fields: TaskField[];
};

const fmt = (d: string) => new Date(`${d}T00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

// ── Pieces shared by the layouts ─────────────────────────────────────────────

function Tick({ task, onToggle, small }: { task: Task; onToggle: () => void; small?: boolean }) {
  const done = !isOpen(task);
  // Bumped when it's ticked here, to play the pop once.
  const [pop, setPop] = useState(0);
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={done}
      aria-label={done ? `Mark “${task.title}” as not done` : `Complete “${task.title}”`}
      onClick={() => {
        if (!done) setPop((p) => p + 1);
        onToggle();
      }}
      className={cx(
        "group/tick relative flex shrink-0 items-center justify-center rounded-full border-[1.5px] transition-colors pointer-coarse:after:absolute pointer-coarse:after:-inset-3 pointer-coarse:after:content-['']",
        small ? "size-4" : "mt-0.5 size-[18px]",
        done ? "border-a-faint bg-a-faint text-a-bg" : PRIORITY[task.priority].ring,
        !done && "hover:bg-a-hover",
      )}
    >
      {done ? <Check key={pop} className={cx("size-3", pop > 0 && "a-tick")} strokeWidth={3} /> : <Check className="size-3 opacity-0 group-hover/tick:opacity-40" strokeWidth={3} />}
      {done && pop > 0 && <Burst key={`b${pop}`} className="text-a-accent" dots={6} />}
    </button>
  );
}

function Meta({ task, today, project, all, deps, showProject, fields }: { task: Task; today: string; project?: Project; all: Task[]; deps: TaskDep[]; showProject: boolean; fields: TaskField[] }) {
  const done = !isOpen(task);
  const overdue = !done && task.due_on !== null && task.due_on < today;
  const subs = subtaskProgress(task.id, all);
  const waiting = blockers(task.id, deps, all);
  const parent = task.parent_id ? all.find((t) => t.id === task.parent_id) : undefined;
  const hasFields = fields.some((f) => fieldValue(task, f) !== undefined);
  if (!task.due_on && !task.start_on && !project && !task.tags.length && !task.notes_md && !subs.total && !waiting.length && !parent && !hasFields) return null;
  return (
    <span className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[12px] text-a-muted">
      {waiting.length > 0 && (
        <span className="inline-flex items-center gap-1 text-a-warn" title={`Waiting on ${waiting.map((w) => w.title).join(", ")}`} data-blocked>
          <Lock className="size-3" /> Blocked
        </span>
      )}
      {(task.start_on || task.due_on) && (
        <span className={cx("inline-flex items-center gap-1", overdue && "text-a-bad", task.due_on === today && !done && "text-a-ok")}>
          <CalendarDays className="size-3" />
          {task.start_on && task.due_on && task.start_on !== task.due_on ? `${fmt(task.start_on)} → ${dueLabel(task.due_on, task.due_time, today)}` : task.due_on ? dueLabel(task.due_on, task.due_time, today) : `Starts ${fmt(task.start_on!)}`}
        </span>
      )}
      {subs.total > 0 && (
        <span className={cx("inline-flex items-center gap-1 tabular-nums", subs.done === subs.total && "text-a-ok")} aria-label={`${subs.done} of ${subs.total} subtasks done`}>
          <CornerDownRight className="size-3" />
          {subs.done}/{subs.total}
        </span>
      )}
      {parent && <span className="truncate">in {parent.title}</span>}
      {task.notes_md && <NotebookText className="size-3" aria-label="Has notes" />}
      {task.tags.map((t) => (
        <span key={t}>#{t}</span>
      ))}
      <FieldChips task={task} fields={fields} />
      {project && showProject && (
        <span className="ml-auto inline-flex items-center gap-1.5">
          <span className={cx("size-2 rounded-full", COLOR_CLASS[project.color])} />
          {project.name}
        </span>
      )}
    </span>
  );
}

function GroupHeader({ group, count, collapsed, onCollapse, section }: { group: Group; count: number; collapsed: boolean; onCollapse: () => void; section: { rename: (name: string) => void; remove: () => void } | null }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(group.title);
  const [confirm, setConfirm] = useState(false);
  return (
    <h2 className={cx("group/h mb-1.5 flex items-center gap-2 border-b border-a-line pb-1.5 text-[12.5px] font-semibold", group.tone === "bad" && "text-a-bad")}>
      <button type="button" onClick={onCollapse} aria-expanded={!collapsed} aria-label={`${collapsed ? "Show" : "Hide"} ${group.title}`} className="-ml-1 rounded p-0.5 text-a-faint hover:bg-a-hover">
        <ChevronDown className={cx("size-3.5 transition-transform", collapsed && "-rotate-90")} />
      </button>
      {group.color && <span className={cx("size-2 rounded-full", COLOR_CLASS[group.color])} />}
      {editing ? (
        <input
          autoFocus
          aria-label="Section name"
          value={name}
          maxLength={80}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => {
            setEditing(false);
            if (name.trim() && name.trim() !== group.title) section!.rename(name.trim());
            else setName(group.title);
          }}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
          className="min-w-0 flex-1 rounded bg-a-hover px-1 outline-none"
        />
      ) : (
        <span>{group.title}</span>
      )}
      <span className="font-normal text-a-faint tabular-nums">{count}</span>
      {section && !editing && (
        <span className="ml-auto flex items-center gap-1 font-normal opacity-0 group-hover/h:opacity-100 focus-within:opacity-100 pointer-coarse:opacity-100">
          {confirm ? (
            <>
              <button type="button" className="rounded px-1.5 text-a-bad hover:bg-a-hover" onClick={section.remove}>
                Delete section
              </button>
              <button type="button" className="rounded px-1.5 text-a-muted hover:bg-a-hover" onClick={() => setConfirm(false)}>
                Keep
              </button>
            </>
          ) : (
            <>
              <button type="button" aria-label={`Rename ${group.title}`} className="rounded p-1 text-a-faint hover:bg-a-hover hover:text-a-text" onClick={() => setEditing(true)}>
                <Pencil className="size-3" />
              </button>
              <button type="button" aria-label={`Delete section ${group.title}…`} title="Its tasks stay, without a section" className="rounded p-1 text-a-faint hover:bg-a-hover hover:text-a-bad" onClick={() => setConfirm(true)}>
                <Trash2 className="size-3" />
              </button>
            </>
          )}
        </span>
      )}
    </h2>
  );
}

function AddSection({ onAdd, className }: { onAdd: (name: string) => void; className?: string }) {
  const [name, setName] = useState("");
  const [open, setOpen] = useState(false);
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className={cx("inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 text-[12.5px] text-a-muted hover:bg-a-hover hover:text-a-text", className)}>
        <Plus className="size-3.5" /> Add section
      </button>
    );
  return (
    <form
      className={cx("flex gap-2", className)}
      onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim()) return;
        onAdd(name.trim());
        setName("");
        setOpen(false);
      }}
    >
      <Input id="new-section" autoFocus aria-label="New section name" placeholder="Section name, like “Planning”" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} onBlur={() => !name.trim() && setOpen(false)} />
    </form>
  );
}

/** Drag-and-drop state for one layout: what's moving and where it would land. */
function useDrag(spec: ViewSpec, act: Actions, all: Task[]) {
  const [dragId, setDragId] = useState<string | null>(null);
  const [target, setTarget] = useState<{ group: string; index: number } | null>(null);
  const canDrop = (key: string) => groupPatch(spec.group_by, key) !== null;
  const manual = spec.sort_by === "manual";
  return {
    dragId,
    target,
    canDrop,
    manual,
    start: (id: string) => setDragId(id),
    end: () => {
      setDragId(null);
      setTarget(null);
    },
    leave: () => setTarget(null),
    over: (group: string, index: number) => {
      if (!dragId || !canDrop(group)) return false;
      if (target?.group !== group || target.index !== index) setTarget({ group, index });
      return true;
    },
    drop: (g: Group) => {
      const t = all.find((x) => x.id === dragId);
      const index = target?.group === g.key ? target.index : g.tasks.length;
      setDragId(null);
      setTarget(null);
      if (t) act.drop(t, g.key, index, g.tasks);
    },
  };
}

// ── List ─────────────────────────────────────────────────────────────────────

export function ListLayout(p: LayoutProps) {
  const { groups, spec, all, projects, deps, today, openId, act, sectionOps } = p;
  const d = useDrag(spec, act, all);
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const flip = (set: Set<string>, k: string) => {
    const next = new Set(set);
    if (!next.delete(k)) next.add(k);
    return next;
  };
  return (
    <div className="mt-4 space-y-6" data-layout="list">
      {groups.map((g) => (
        <section
          key={g.key}
          aria-label={g.title || "Tasks"}
          data-group={g.key}
          onDragOver={(e) => d.over(g.key, d.target?.group === g.key ? d.target.index : g.tasks.length) && e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            d.drop(g);
          }}
          className={cx("rounded-lg", d.dragId && d.target?.group === g.key && "bg-a-accent-soft/40")}
        >
          {g.title && (
            <GroupHeader
              key={g.title}
              group={g}
              count={g.tasks.length}
              collapsed={collapsed.has(g.key)}
              onCollapse={() => setCollapsed((s) => flip(s, g.key))}
              section={sectionOps && spec.group_by === "section" && g.key !== "none" ? { rename: (name) => sectionOps.rename(g.key, name), remove: () => sectionOps.remove(g.key) } : null}
            />
          )}
          {!collapsed.has(g.key) && (
            <ul className="min-h-2">
              {g.tasks.map((t, i) => {
                const subs = subtasksOf(t.id, all);
                const open = expanded.has(t.id);
                return (
                  <li
                    key={t.id}
                    data-task={t.title}
                    draggable={d.manual || spec.group_by !== "none"}
                    onDragStart={(e) => {
                      e.dataTransfer.setData("text/plain", t.id);
                      e.dataTransfer.effectAllowed = "move";
                      d.start(t.id);
                    }}
                    onDragEnd={d.end}
                    onDragOver={(e) => {
                      const r = e.currentTarget.getBoundingClientRect();
                      if (d.over(g.key, i + (e.clientY > r.top + r.height / 2 ? 1 : 0))) {
                        e.preventDefault();
                        e.stopPropagation();
                      }
                    }}
                    className={cx(
                      "relative rounded-md",
                      d.dragId === t.id && "opacity-40",
                      d.dragId && d.manual && d.target?.group === g.key && d.target.index === i && "before:absolute before:inset-x-2 before:-top-px before:h-0.5 before:rounded before:bg-a-accent",
                      d.dragId && d.manual && d.target?.group === g.key && d.target.index === i + 1 && i === g.tasks.length - 1 && "after:absolute after:inset-x-2 after:-bottom-px after:h-0.5 after:rounded after:bg-a-accent",
                    )}
                  >
                    <div className={cx("group flex items-start gap-2 rounded-md px-2 py-2 hover:bg-a-hover", t.id === openId && "bg-a-sunken hover:bg-a-sunken")}>
                      {d.manual && <GripVertical className="mt-0.5 -ml-1 size-4 shrink-0 cursor-grab text-a-faint opacity-0 group-hover:opacity-100 pointer-coarse:hidden" aria-hidden />}
                      <Tick task={t} onToggle={() => act.toggle(t)} />
                      <button
                        type="button"
                        onClick={() => act.open(t.id)}
                        aria-expanded={t.id === openId}
                        onKeyDown={(e) => {
                          // Alt+↑/↓ moves it, when the order is yours.
                          if (!d.manual || !e.altKey || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
                          e.preventDefault();
                          const to = e.key === "ArrowUp" ? i - 1 : i + 1;
                          if (to >= 0 && to < g.tasks.length) act.drop(t, g.key, to, g.tasks);
                        }}
                        className="ml-1 min-w-0 flex-1 text-left"
                      >
                        <span className={cx("block text-[13.5px] leading-snug", !isOpen(t) && "text-a-faint line-through")}>{t.title}</span>
                        <Meta task={t} today={today} project={projects.find((x) => x.id === t.project_id)} all={all} deps={deps} showProject={!p.project && spec.group_by !== "project"} fields={p.fields.filter((f) => `field:${f.id}` !== spec.group_by)} />
                      </button>
                      {subs.length > 0 && (
                        <button type="button" aria-expanded={open} aria-label={`${open ? "Hide" : "Show"} subtasks of “${t.title}”`} onClick={() => setExpanded((s) => flip(s, t.id))} className="rounded p-1 text-a-faint hover:bg-a-hover hover:text-a-text">
                          <ChevronDown className={cx("size-3.5 transition-transform", !open && "-rotate-90")} />
                        </button>
                      )}
                    </div>
                    {open && (
                      <ul className="mb-1 ml-9 border-l border-a-line pl-2" aria-label={`Subtasks of ${t.title}`}>
                        {subs.map((s) => (
                          <li key={s.id} className="flex items-center gap-2 rounded-md px-2 py-1 hover:bg-a-hover" data-subtask={s.title}>
                            <Tick task={s} small onToggle={() => act.toggle(s)} />
                            <button type="button" onClick={() => act.open(s.id)} className={cx("min-w-0 flex-1 truncate text-left text-[13px]", !isOpen(s) && "text-a-faint line-through")}>
                              {s.title}
                            </button>
                            {s.due_on && <span className="text-[11.5px] text-a-muted">{dueLabel(s.due_on, s.due_time, today)}</span>}
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      ))}
      {sectionOps && spec.group_by === "section" && <AddSection onAdd={sectionOps.add} />}
    </div>
  );
}

// ── Table ────────────────────────────────────────────────────────────────────

const STATUSES: TaskStatus[] = ["todo", "doing", "done", "cancelled"];

export function TableLayout(p: LayoutProps) {
  const { groups, spec, all, projects, sections, deps, today, openId, act } = p;
  const head = (label: string, by: SortBy | null, className?: string) => (
    <th scope="col" aria-sort={by && spec.sort_by === by ? "ascending" : undefined} className={cx("px-2 py-2 text-left font-medium whitespace-nowrap", className)}>
      {by ? (
        <button type="button" onClick={() => act.sort(spec.sort_by === by ? "manual" : by)} className={cx("rounded px-1 hover:bg-a-hover", spec.sort_by === by && "text-a-text")} title={spec.sort_by === by ? "Back to your order" : `Sort by ${label.toLowerCase()}`}>
          {label}
          {spec.sort_by === by && " ↑"}
        </button>
      ) : (
        <span className="px-1">{label}</span>
      )}
    </th>
  );
  const cols = (p.project ? 8 : 9) + p.fields.length;
  return (
    <div className="mt-4 overflow-x-auto a-card shadow-a" data-layout="table">
      <table className="w-full min-w-[880px] border-collapse text-[13px]" data-testid="task-table">
        <thead className="border-b border-a-line text-[12px] text-a-muted">
          <tr>
            <th scope="col" className="w-9">
              <span className="sr-only">Done</span>
            </th>
            {head("Title", "title", "min-w-56")}
            {head("Status", null)}
            {head("Priority", "priority")}
            {!p.project && head("Project", null)}
            {p.project && sections.some((s) => s.project_id === p.project) && head("Section", null)}
            {head("Start", "start")}
            {head("Due", "due")}
            {head("Tags", null)}
            {p.fields.map((f) => (
              <th key={f.id} scope="col" className="px-2 py-2 text-left font-medium whitespace-nowrap">
                <span className="px-1">{f.name}</span>
              </th>
            ))}
          </tr>
        </thead>
        {groups.map((g) => (
          <tbody key={g.key} data-group={g.key}>
            {g.title && (
              <tr>
                <th scope="colgroup" colSpan={cols} className={cx("bg-a-sunken px-3 py-1.5 text-left text-[12px] font-semibold", g.tone === "bad" && "text-a-bad")}>
                  {g.title} <span className="font-normal text-a-faint">{g.tasks.length}</span>
                </th>
              </tr>
            )}
            {g.tasks.map((t) => {
              const subs = subtaskProgress(t.id, all);
              const waiting = blockers(t.id, deps, all).length > 0;
              const projSections = sections.filter((s) => s.project_id === t.project_id);
              return (
                <tr key={t.id} data-task={t.title} className={cx("border-b border-a-line last:border-b-0 hover:bg-a-hover/50", t.id === openId && "bg-a-sunken")}>
                  <td className="py-1.5 pl-3">
                    <Tick task={t} small onToggle={() => act.toggle(t)} />
                  </td>
                  <td className="max-w-80 px-2 py-1.5">
                    <button type="button" aria-expanded={t.id === openId} onClick={() => act.open(t.id)} className="flex w-full min-w-0 items-center gap-2 text-left">
                      <span className={cx("truncate", !isOpen(t) && "text-a-faint line-through")}>{t.title}</span>
                      {waiting && <Lock className="size-3 shrink-0 text-a-warn" aria-label="Blocked" />}
                      {subs.total > 0 && <span className="shrink-0 text-[11.5px] text-a-faint tabular-nums">{`${subs.done}/${subs.total}`}</span>}
                    </button>
                  </td>
                  <td className="px-2 py-1">
                    <Select aria-label={`Status of “${t.title}”`} className="h-7 w-28 text-[12.5px]" value={t.status} onChange={(e) => (e.target.value === "done" && isOpen(t) ? act.toggle(t) : act.patch(t, { status: e.target.value as TaskStatus }))}>
                      {STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {STATUS_LABEL[s]}
                        </option>
                      ))}
                    </Select>
                  </td>
                  <td className="px-2 py-1">
                    <Select aria-label={`Priority of “${t.title}”`} className="h-7 w-24 text-[12.5px]" value={t.priority} onChange={(e) => act.patch(t, { priority: Number(e.target.value) as Priority })}>
                      {[1, 2, 3, 4].map((n) => (
                        <option key={n} value={n}>
                          {n === 4 ? "None" : `P${n}`}
                        </option>
                      ))}
                    </Select>
                  </td>
                  {!p.project && (
                    <td className="px-2 py-1">
                      <Select aria-label={`Project of “${t.title}”`} className="h-7 w-36 text-[12.5px]" value={t.project_id ?? ""} onChange={(e) => act.patch(t, { project_id: e.target.value || null, section_id: null })}>
                        <option value="">None</option>
                        {projects.map((x) => (
                          <option key={x.id} value={x.id}>
                            {x.name}
                          </option>
                        ))}
                      </Select>
                    </td>
                  )}
                  {p.project && sections.some((s) => s.project_id === p.project) && (
                    <td className="px-2 py-1">
                      <Select aria-label={`Section of “${t.title}”`} className="h-7 w-32 text-[12.5px]" value={t.section_id ?? ""} onChange={(e) => act.patch(t, { section_id: e.target.value || null })}>
                        <option value="">None</option>
                        {projSections.map((x) => (
                          <option key={x.id} value={x.id}>
                            {x.name}
                          </option>
                        ))}
                      </Select>
                    </td>
                  )}
                  <td className="px-2 py-1">
                    <Input aria-label={`Start of “${t.title}”`} type="date" className="h-7 w-36 text-[12.5px]" value={t.start_on ?? ""} onChange={(e) => act.patch(t, datePatch(t, "start_on", e.target.value || null))} />
                  </td>
                  <td className="px-2 py-1">
                    <Input
                      aria-label={`Due date of “${t.title}”`}
                      type="date"
                      className={cx("h-7 w-36 text-[12.5px]", isOpen(t) && t.due_on && t.due_on < today && "text-a-bad!")}
                      value={t.due_on ?? ""}
                      onChange={(e) => act.patch(t, datePatch(t, "due_on", e.target.value || null))}
                    />
                  </td>
                  <td className="max-w-40 truncate px-2 py-1.5 text-[12px] text-a-muted">{t.tags.map((x) => `#${x}`).join(" ")}</td>
                  {p.fields.map((f) => (
                    <td key={f.id} className="px-2 py-1" data-field-cell={f.name}>
                      <FieldInput field={f} compact value={fieldValue(t, f)} onChange={(v) => act.patch(t, { fields: mergeFields(t, { [f.id]: v }) })} />
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        ))}
      </table>
    </div>
  );
}

// ── Board ────────────────────────────────────────────────────────────────────

// Sticky-note colours by project; a note without one is the classic yellow.
const STICKY: Record<string, string> = {
  none: "bg-yellow-100 dark:bg-yellow-300/15",
  gray: "bg-stone-100 dark:bg-stone-300/15",
  red: "bg-red-100 dark:bg-red-400/15",
  orange: "bg-orange-100 dark:bg-orange-400/15",
  amber: "bg-amber-100 dark:bg-amber-300/15",
  green: "bg-green-100 dark:bg-green-400/15",
  teal: "bg-teal-100 dark:bg-teal-400/15",
  blue: "bg-sky-100 dark:bg-sky-400/15",
  violet: "bg-violet-100 dark:bg-violet-400/15",
  pink: "bg-pink-100 dark:bg-pink-400/15",
};

export function BoardLayout(p: LayoutProps) {
  const { groups, spec, all, projects, deps, today, openId, act, sectionOps } = p;
  const d = useDrag(spec, act, all);
  // The arrows step to the next column a task can be moved into.
  const targets = groups.filter((g) => d.canDrop(g.key));
  return (
    <div className="mt-4 overflow-x-auto pb-2">
      <div className="flex items-start gap-4" data-testid="board" data-layout="board">
        {groups.map((g) => {
          const at = targets.indexOf(g);
          return (
            <section
              key={g.key}
              aria-label={g.title || "Tasks"}
              data-column={g.key}
              onDragOver={(e) => {
                if (d.over(g.key, d.target?.group === g.key ? d.target.index : g.tasks.length)) {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = "move";
                }
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null) && d.target?.group === g.key) d.leave();
              }}
              onDrop={(e) => {
                e.preventDefault();
                d.drop(g);
              }}
              className={cx("max-w-96 min-w-60 flex-1 basis-0 rounded-xl border border-transparent bg-a-sunken p-3 transition-colors", d.dragId && d.target?.group === g.key && "border-a-accent bg-a-accent-soft")}
            >
              <h2 className={cx("mb-3 flex items-baseline gap-2 px-0.5 text-[12.5px] font-semibold", g.tone === "bad" && "text-a-bad")}>
                {g.color && <span className={cx("size-2 self-center rounded-full", COLOR_CLASS[g.color])} />}
                {g.title || "Tasks"} <span className="font-normal text-a-faint tabular-nums">{g.tasks.length}</span>
                {spec.group_by === "status" && g.key === "done" && <span className="ml-auto font-normal text-a-faint">last 7 days</span>}
              </h2>
              {g.tasks.length === 0 ? (
                <p className="px-2 py-8 text-center text-[12.5px] text-a-faint">{spec.group_by === "status" && g.key === "doing" ? "Drag a note here when you start it." : d.canDrop(g.key) ? "Drop a note here." : "Nothing here."}</p>
              ) : (
                <ul className="space-y-3">
                  {g.tasks.map((t, i) => {
                    const proj = projects.find((x) => x.id === t.project_id);
                    const done = !isOpen(t);
                    const overdue = !done && t.due_on !== null && t.due_on < today;
                    const subs = subtaskProgress(t.id, all);
                    const waiting = blockers(t.id, deps, all).length > 0;
                    const prev = targets[at - 1];
                    const next = targets[at + 1];
                    return (
                      <li
                        key={t.id}
                        data-sticky={t.title}
                        draggable
                        onDragStart={(e) => {
                          e.dataTransfer.setData("text/plain", t.id);
                          e.dataTransfer.effectAllowed = "move";
                          d.start(t.id);
                        }}
                        onDragEnd={d.end}
                        onDragOver={(e) => {
                          const r = e.currentTarget.getBoundingClientRect();
                          if (d.over(g.key, i + (e.clientY > r.top + r.height / 2 ? 1 : 0))) {
                            e.preventDefault();
                            e.stopPropagation();
                          }
                        }}
                        style={{ "--tilt": `${t.id === openId ? 0 : stickyTilt(t.id)}deg` } as React.CSSProperties}
                        className={cx(
                          "group relative cursor-grab rotate-(--tilt) rounded-[3px] px-3 pt-3 pb-2 text-zinc-900 shadow-[0_1px_1px_rgb(0_0_0/0.06),0_6px_12px_-4px_rgb(0_0_0/0.18)] transition-[rotate,box-shadow,opacity] hover:rotate-0 active:cursor-grabbing motion-reduce:rotate-0 dark:text-a-text",
                          STICKY[proj?.color ?? "none"],
                          d.dragId === t.id && "opacity-40",
                          t.id === openId && "ring-2 ring-a-accent",
                          d.dragId && d.manual && d.target?.group === g.key && d.target.index === i && "before:absolute before:inset-x-1 before:-top-2 before:h-0.5 before:rounded before:bg-a-accent",
                        )}
                      >
                        <button type="button" onClick={() => act.open(t.id)} aria-expanded={t.id === openId} className="block w-full text-left text-[13.5px] leading-snug font-medium [overflow-wrap:anywhere]">
                          <span className={cx(done && "line-through opacity-60")}>{t.title}</span>
                        </button>
                        <div className="mt-2 flex items-center gap-2 text-[11.5px] text-zinc-600 dark:text-a-muted">
                          {waiting && <Lock className="size-3 text-amber-700 dark:text-a-warn" aria-label="Blocked" />}
                          {t.priority < 4 && <Flag className={cx("size-3", PRIORITY[t.priority].text)} aria-label={PRIORITY[t.priority].label} />}
                          {t.due_on && !done && (
                            <span className={cx("inline-flex items-center gap-1", overdue && "font-medium text-red-700 dark:text-a-bad")}>
                              <CalendarDays className="size-3" />
                              {dueLabel(t.due_on, t.due_time, today)}
                            </span>
                          )}
                          {subs.total > 0 && <span className="tabular-nums" aria-label={`${subs.done} of ${subs.total} subtasks done`}>{`☑ ${subs.done}/${subs.total}`}</span>}
                          {proj && !p.project && spec.group_by !== "project" && <span className="truncate">{proj.name}</span>}
                          <FieldChips task={t} fields={p.fields.filter((f) => f.kind !== "text" && `field:${f.id}` !== spec.group_by)} />
                          <span className="ml-auto flex shrink-0 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100 pointer-coarse:opacity-100">
                            {at > 0 && prev && (
                              <button type="button" aria-label={`Move “${t.title}” to ${prev.title}`} title={`Move to ${prev.title}`} onClick={() => act.drop(t, prev.key, prev.tasks.length, prev.tasks)} className="rounded p-1 hover:bg-black/10 dark:hover:bg-white/10">
                                <ChevronLeft className="size-3.5" />
                              </button>
                            )}
                            {at >= 0 && next && (
                              <button type="button" aria-label={`Move “${t.title}” to ${next.title}`} title={`Move to ${next.title}`} onClick={() => act.drop(t, next.key, next.tasks.length, next.tasks)} className="rounded p-1 hover:bg-black/10 dark:hover:bg-white/10">
                                <ChevronRight className="size-3.5" />
                              </button>
                            )}
                          </span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          );
        })}
        {sectionOps && spec.group_by === "section" && <AddSection onAdd={sectionOps.add} className="w-64 shrink-0" />}
      </div>
    </div>
  );
}

// ── Timeline ─────────────────────────────────────────────────────────────────

const DAY = 28; // px per day

export function TimelineLayout(p: LayoutProps) {
  const { groups, projects, today, openId, act } = p;
  const shownTasks = groups.flatMap((g) => g.tasks);
  const tl = timeline(shownTasks, today);
  const days = Array.from({ length: tl.days }, (_, i) => addDaysIso(tl.from, i));
  const todayAt = daysBetween(tl.from, today);
  const width = tl.days * DAY;
  // Weekends shaded: Saturday and Sunday of every week, from the first day's weekday.
  const firstDow = (new Date(`${tl.from}T00:00`).getDay() + 6) % 7; // Monday 0
  const bg = `repeating-linear-gradient(to right, transparent 0 ${5 * DAY}px, color-mix(in oklch, var(--a-sunken) 55%, transparent) ${5 * DAY}px ${7 * DAY}px)`;
  const bgPos = `${-firstDow * DAY}px 0`;
  const scroller = useRef<HTMLDivElement>(null);
  const barsById = new Map(tl.bars.map((b) => [b.task.id, b]));

  return (
    <div className="mt-4 space-y-4" data-layout="timeline">
      <div
        ref={(el) => {
          // Open on today, once.
          if (el && !scroller.current) {
            scroller.current = el;
            el.scrollLeft = Math.max(0, todayAt * DAY - 3 * DAY);
          }
        }}
        className="overflow-x-auto a-card shadow-a"
        data-testid="timeline"
      >
        <div style={{ width: width + 224 }}>
          {/* Day header */}
          <div className="sticky top-0 z-10 flex border-b border-a-line bg-a-panel text-[11px] text-a-faint">
            <div className="sticky left-0 z-10 w-56 shrink-0 border-r border-a-line bg-a-panel px-3 py-1.5 font-medium text-a-muted">Task</div>
            <div className="relative flex" style={{ width }}>
              {days.map((d, i) => (
                <div key={d} style={{ width: DAY }} className={cx("shrink-0 py-1 text-center tabular-nums", i === todayAt && "font-semibold text-a-accent")}>
                  {d.endsWith("-01") || i === 0 ? <span className="block text-[10px] text-a-muted">{new Date(`${d}T00:00`).toLocaleDateString("en-GB", { month: "short" })}</span> : <span className="block text-[10px]">&nbsp;</span>}
                  {Number(d.slice(8))}
                </div>
              ))}
            </div>
          </div>
          {groups.map((g) => {
            const rows = g.tasks.filter((t) => barsById.has(t.id));
            if (!rows.length) return null;
            return (
              <div key={g.key} role="group" aria-label={g.title || "Tasks"}>
                {g.title && (
                  <div className="flex border-b border-a-line bg-a-sunken text-[12px] font-semibold">
                    <div className={cx("sticky left-0 w-56 shrink-0 bg-a-sunken px-3 py-1", g.tone === "bad" && "text-a-bad")}>{g.title}</div>
                  </div>
                )}
                {rows.map((t) => (
                  <div key={t.id} className={cx("flex border-b border-a-line last:border-b-0", t.id === openId && "bg-a-sunken")} data-task={t.title}>
                    <button type="button" onClick={() => act.open(t.id)} aria-expanded={t.id === openId} className={cx("sticky left-0 z-[1] w-56 shrink-0 truncate border-r border-a-line bg-a-panel px-3 py-2 text-left text-[13px] hover:bg-a-hover", !isOpen(t) && "text-a-faint line-through")}>
                      {t.title}
                    </button>
                    <div className="relative h-9" style={{ width, backgroundImage: bg, backgroundPosition: bgPos }}>
                      <span aria-hidden className="absolute inset-y-0 w-px bg-a-accent/60" style={{ left: todayAt * DAY + DAY / 2 }} />
                      <TimelineBar t={t} bar={barsById.get(t.id)!} color={projects.find((x) => x.id === t.project_id)?.color} onOpen={() => act.open(t.id)} onPatch={(c) => act.patch(t, c)} />
                    </div>
                  </div>
                ))}
              </div>
            );
          })}
          {tl.bars.length === 0 && <p className="px-3 py-6 text-[13px] text-a-muted">Nothing here has a start or due date yet.</p>}
        </div>
      </div>
      {tl.undated.length > 0 && (
        <section aria-label="Without dates" className="a-card p-3 shadow-a">
          <h2 className="mb-1.5 a-label">
            Without dates <span className="font-normal text-a-faint">{tl.undated.length}</span>
          </h2>
          <p className="mb-2 text-[12px] text-a-muted">Give one a start or due date to put it on the timeline.</p>
          <ul className="flex flex-wrap gap-1.5">
            {tl.undated.map((t) => (
              <li key={t.id}>
                <button type="button" onClick={() => act.open(t.id)} className="rounded-full border border-a-line px-2.5 py-1 text-[12.5px] hover:bg-a-hover">
                  {t.title}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

// Bar fill and the ink for the title on it: dark ink reads on every one of these fills (at least 4.5:1).
const BAR_COLOR: Record<string, string> = {
  none: "bg-a-accent text-a-on-accent",
  gray: "bg-zinc-400 text-zinc-950",
  red: "bg-red-500 text-zinc-950",
  orange: "bg-orange-500 text-zinc-950",
  amber: "bg-amber-500 text-zinc-950",
  green: "bg-green-500 text-zinc-950",
  teal: "bg-teal-500 text-zinc-950",
  blue: "bg-blue-500 text-zinc-950",
  violet: "bg-violet-400 text-zinc-950",
  pink: "bg-pink-500 text-zinc-950",
};

/**
 * One bar: drag it to move both dates, drag its right edge to change the due
 * date. From the keyboard, ←/→ move it a day and Shift+←/→ change the end.
 */
function TimelineBar({ t, bar, color, onOpen, onPatch }: { t: Task; bar: ReturnType<typeof timeline>["bars"][number]; color?: string; onOpen: () => void; onPatch: (c: Partial<Task>) => void }) {
  const [drag, setDrag] = useState<{ x: number; mode: "move" | "end"; days: number } | null>(null);
  const moved = drag?.days ?? 0;
  const offset = bar.offset + (drag?.mode === "move" ? moved : 0);
  const span = Math.max(1, bar.span + (drag?.mode === "end" ? moved : 0));
  const finish = () => {
    if (!drag) return;
    const n = drag.days;
    setDrag(null);
    if (n === 0) {
      if (drag.mode === "move") onOpen();
      return;
    }
    if (drag.mode === "move") onPatch(shiftDates(t, n));
    else onPatch({ due_on: addDaysIso(bar.to, Math.max(n, -(bar.span - 1))) });
  };
  const label = `${t.title}: ${bar.point ? fmt(bar.from) : `${fmt(bar.from)} to ${fmt(bar.to)}`}. Arrow keys move it${bar.point ? "" : ", Shift with arrows changes the end"}.`;
  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={label}
      title={label}
      data-bar={t.title}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        const end = !bar.point && e.clientX > e.currentTarget.getBoundingClientRect().right - 8;
        setDrag({ x: e.clientX, mode: end ? "end" : "move", days: 0 });
      }}
      onPointerMove={(e) => drag && setDrag({ ...drag, days: Math.round((e.clientX - drag.x) / DAY) })}
      onPointerUp={finish}
      onPointerCancel={() => setDrag(null)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpen();
        }
        if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
        e.preventDefault();
        const n = e.key === "ArrowLeft" ? -1 : 1;
        if (e.shiftKey && !bar.point) {
          if (bar.span + n >= 1) onPatch({ due_on: addDaysIso(bar.to, n) });
        } else onPatch(shiftDates(t, n));
      }}
      style={{ left: offset * DAY + (bar.point ? DAY / 2 - 7 : 2), width: bar.point ? 14 : span * DAY - 4 }}
      className={cx(
        "absolute top-1/2 -translate-y-1/2 cursor-grab touch-none text-[11px] font-medium shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-a-text active:cursor-grabbing",
        bar.point ? "size-3.5 rotate-45 rounded-[3px]" : "h-6 truncate rounded-md px-2 leading-6",
        BAR_COLOR[color ?? "none"],
        !isOpen(t) && "opacity-50",
        drag && "ring-2 ring-a-text/30",
      )}
    >
      {!bar.point && span >= 3 && t.title}
      {!bar.point && <span aria-hidden className="absolute inset-y-0 right-0 w-2 cursor-ew-resize" />}
    </div>
  );
}
