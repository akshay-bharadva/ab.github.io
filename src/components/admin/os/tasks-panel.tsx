"use client";
// A task's details: everything about it, saved as you go, with its
// subtasks and what it's waiting on.
import { ArrowUpRight, Flag, Lock, Plus, Trash2, X } from "lucide-react";
import { useState } from "react";
import type { Priority, Project, Task, TaskDep, TaskField, TaskSection, TaskStatus } from "@/lib/os/db";
import { blocking, canBlock, datePatch, fieldValue, mergeFields, STATUS_LABEL, subtaskProgress, subtasksOf } from "@/lib/os/task-query";
import { isOpen } from "@/lib/os/tasks";
import { Button, cx, Drawer, IconButton, Input, SaveState, Select, Textarea, useSaveStatus } from "../admin-ui";
import { PRIORITY } from "./shared";
import { FieldInput } from "./tasks-fields";

export type PanelProps = {
  task: Task;
  all: Task[];
  projects: Project[];
  /** Null when the tasks core (schema v24) isn't in the database yet. */
  sections: TaskSection[] | null;
  deps: TaskDep[] | null;
  /** Your own fields (schema v26). */
  fields: TaskField[];
  onPatch: (c: Partial<Task>) => Promise<boolean>;
  onToggle: (t: Task) => void;
  onOpen: (id: string) => void;
  onClose: () => void;
  onDelete: () => void;
  onAddSubtask: (title: string) => Promise<boolean>;
  onAddDep: (blockedBy: string) => void;
  onRemoveDep: (blockedBy: string) => void;
};

export function TaskPanel({ task, all, projects, sections, deps, fields, onPatch, onToggle, onOpen, onClose, onDelete, onAddSubtask, onAddDep, onRemoveDep }: PanelProps) {
  const [title, setTitle] = useState(task.title);
  const [notes, setNotes] = useState(task.notes_md);
  const [tags, setTags] = useState(task.tags.join(", "));
  const [confirm, setConfirm] = useState(false);
  const [sub, setSub] = useState("");
  const { status, track } = useSaveStatus(task.id);
  // Every change in the panel goes through here, so the header can say how saving went.
  const save = (c: Partial<Task>) => track(onPatch(c));
  const commit = (changes: Partial<Task>) => {
    const real = Object.fromEntries(Object.entries(changes).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(task[k as keyof Task]))) as Partial<Task>;
    if (Object.keys(real).length) save(real);
  };
  const core = sections !== null && deps !== null;
  const projectSections = (sections ?? []).filter((s) => s.project_id === task.project_id).sort((a, b) => a.sort_key - b.sort_key);
  const parent = task.parent_id ? all.find((t) => t.id === task.parent_id) : undefined;
  const subs = subtasksOf(task.id, all);
  const progress = subtaskProgress(task.id, all);
  const waitingOn = deps ? all.filter((t) => deps.some((d) => d.task_id === task.id && d.blocked_by === t.id)) : [];
  const waitedBy = deps ? blocking(task.id, deps, all) : [];
  const candidates = deps ? canBlock(task.id, deps, all).sort((a, b) => Number(isOpen(b)) - Number(isOpen(a)) || a.title.localeCompare(b.title)) : [];

  return (
    <Drawer label="Task details" onClose={onClose} status={status}>
      <div className="flex items-center justify-between border-b border-a-line px-4 py-2">
        {parent ? (
          <button type="button" onClick={() => onOpen(parent.id)} className="inline-flex min-w-0 items-center gap-1 text-[12px] text-a-muted hover:text-a-text">
            <ArrowUpRight className="size-3.5 shrink-0" />
            <span className="truncate">Subtask of {parent.title}</span>
          </button>
        ) : (
          <span />
        )}
        <div className="flex shrink-0 items-center gap-1">
          <SaveState />
          <IconButton label="Close details" onClick={onClose}>
            <X className="size-4" />
          </IconButton>
        </div>
      </div>
      <div className="space-y-4 p-4">
        <div>
          <label htmlFor="task-title" className="sr-only">
            Title
          </label>
          <textarea
            id="task-title"
            value={title}
            rows={1}
            onChange={(e) => setTitle(e.target.value)}
            onBlur={() => (title.trim() ? commit({ title: title.trim() }) : setTitle(task.title))}
            onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), e.currentTarget.blur())}
            className="block w-full resize-none bg-transparent text-[17px] leading-snug font-semibold outline-none a-bare [field-sizing:content]"
          />
        </div>

        <dl className="grid grid-cols-[88px_1fr] items-center gap-x-3 gap-y-2.5 text-[13px]">
          <dt className="text-a-muted">
            <label htmlFor="task-status">Status</label>
          </dt>
          <dd>
            <Select id="task-status" value={task.status} onChange={(e) => (e.target.value === "done" && isOpen(task) ? onToggle(task) : save({ status: e.target.value as TaskStatus }))}>
              {(["todo", "doing", "done", "cancelled"] as TaskStatus[]).map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABEL[s]}
                </option>
              ))}
            </Select>
          </dd>
          {!parent && (
            <>
              <dt className="text-a-muted">
                <label htmlFor="task-project">Project</label>
              </dt>
              <dd>
                <Select id="task-project" value={task.project_id ?? ""} onChange={(e) => save({ project_id: e.target.value || null, ...(core ? { section_id: null } : {}) })}>
                  <option value="">No project</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </Select>
              </dd>
            </>
          )}
          {core && !parent && projectSections.length > 0 && (
            <>
              <dt className="text-a-muted">
                <label htmlFor="task-section">Section</label>
              </dt>
              <dd>
                <Select id="task-section" value={task.section_id ?? ""} onChange={(e) => save({ section_id: e.target.value || null })}>
                  <option value="">No section</option>
                  {projectSections.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </Select>
              </dd>
            </>
          )}
          <dt className="text-a-muted">Priority</dt>
          <dd>
            <div role="radiogroup" aria-label="Priority" className="flex gap-1">
            {([1, 2, 3, 4] as Priority[]).map((p) => (
              <button
                key={p}
                type="button"
                role="radio"
                aria-checked={task.priority === p}
                aria-label={PRIORITY[p].label}
                title={PRIORITY[p].label}
                onClick={() => save({ priority: p })}
                className="flex h-8 flex-1 items-center justify-center rounded-md border border-a-line hover:bg-a-hover aria-checked:border-a-text aria-checked:bg-a-sunken"
              >
                <Flag className={cx("size-3.5", PRIORITY[p].text)} />
              </button>
            ))}
            </div>
          </dd>
          {core && (
            <>
              <dt className="text-a-muted">
                <label htmlFor="task-start">Start</label>
              </dt>
              <dd>
                <Input id="task-start" type="date" value={task.start_on ?? ""} onChange={(e) => save(datePatch(task, "start_on", e.target.value || null))} />
              </dd>
            </>
          )}
          <dt className="text-a-muted">
            <label htmlFor="task-due">Due</label>
          </dt>
          <dd className="flex gap-1.5">
            <Input id="task-due" type="date" value={task.due_on ?? ""} onChange={(e) => save(core ? datePatch(task, "due_on", e.target.value || null) : e.target.value ? { due_on: e.target.value } : { due_on: null, due_time: null })} />
            <Input aria-label="Due time" type="time" value={task.due_time?.slice(0, 5) ?? ""} disabled={!task.due_on} title={task.due_on ? undefined : "Set a due date first"} onChange={(e) => save({ due_time: e.target.value || null })} className="w-28" />
          </dd>
          <dt className="text-a-muted">
            <label htmlFor="task-tags">Tags</label>
          </dt>
          <dd>
            <Input
              id="task-tags"
              value={tags}
              placeholder="work, errands"
              onChange={(e) => setTags(e.target.value)}
              onBlur={() =>
                commit({
                  tags: [
                    ...new Set(
                      tags
                        .split(",")
                        .map((t) => t.trim().replace(/^#/, "").toLowerCase())
                        .filter(Boolean),
                    ),
                  ],
                })
              }
            />
          </dd>
          <dt className="text-a-muted">
            <label htmlFor="task-estimate">Estimate</label>
          </dt>
          <dd className="flex items-center gap-2">
            <Input
              id="task-estimate"
              type="number"
              min={1}
              className="w-24"
              defaultValue={task.estimate_min ?? ""}
              onBlur={(e) => commit({ estimate_min: e.target.value ? Math.max(1, Math.round(Number(e.target.value))) : null })}
            />
            <span className="text-a-faint">minutes</span>
          </dd>
          {fields.map((f) => (
            <FieldRow key={f.id} field={f} task={task} onPatch={save} />
          ))}
        </dl>

        {core && !parent && (
          <section aria-label="Subtasks" className="space-y-1.5">
            <h3 className="flex items-center gap-2 text-[12.5px] text-a-muted">
              Subtasks
              {progress.total > 0 && (
                <span className="flex flex-1 items-center gap-2" aria-label={`${progress.done} of ${progress.total} done`}>
                  <span className="h-1 flex-1 overflow-hidden rounded-full bg-a-line">
                    <span className="block h-full rounded-full bg-a-ok transition-[width]" style={{ width: `${(100 * progress.done) / progress.total}%` }} />
                  </span>
                  <span className="tabular-nums">
                    {progress.done}/{progress.total}
                  </span>
                </span>
              )}
            </h3>
            <ul className="space-y-0.5">
              {subs.map((s) => (
                <li key={s.id} className="flex items-center gap-2 rounded-md px-1 py-1 hover:bg-a-hover" data-subtask={s.title}>
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={!isOpen(s)}
                    aria-label={isOpen(s) ? `Complete “${s.title}”` : `Mark “${s.title}” as not done`}
                    onClick={() => onToggle(s)}
                    className={cx("flex size-4 shrink-0 items-center justify-center rounded-full border-[1.5px] text-[10px]", isOpen(s) ? PRIORITY[s.priority].ring : "border-a-faint bg-a-faint text-a-bg")}
                  >
                    {!isOpen(s) && "✓"}
                  </button>
                  <button type="button" onClick={() => onOpen(s.id)} className={cx("min-w-0 flex-1 truncate text-left text-[13px]", !isOpen(s) && "text-a-faint line-through")}>
                    {s.title}
                  </button>
                </li>
              ))}
            </ul>
            <form
              className="flex items-center gap-2"
              onSubmit={async (e) => {
                e.preventDefault();
                if (!sub.trim()) return;
                const text = sub.trim();
                setSub("");
                if (!(await onAddSubtask(text))) setSub(text);
              }}
            >
              <Plus className="size-3.5 shrink-0 text-a-faint" aria-hidden />
              <input id="subtask-add" aria-label="Add a subtask" placeholder="Add a subtask" value={sub} maxLength={300} onChange={(e) => setSub(e.target.value)} className="h-8 min-w-0 flex-1 bg-transparent text-[13px] outline-none a-bare placeholder:text-a-faint" />
            </form>
          </section>
        )}

        {core && (
          <section aria-label="Dependencies" className="space-y-1.5">
            <h3 className="text-[12.5px] text-a-muted">Blocked by</h3>
            {waitingOn.length > 0 && (
              <ul className="space-y-0.5">
                {waitingOn.map((b) => (
                  <li key={b.id} className="group flex items-center gap-2 rounded-md px-1 py-1 text-[13px] hover:bg-a-hover" data-blocker={b.title}>
                    <Lock className={cx("size-3.5 shrink-0", isOpen(b) ? "text-a-warn" : "text-a-ok")} aria-label={isOpen(b) ? "Still open" : "Done"} />
                    <button type="button" onClick={() => onOpen(b.id)} className={cx("min-w-0 flex-1 truncate text-left", !isOpen(b) && "text-a-faint line-through")}>
                      {b.title}
                    </button>
                    <button type="button" aria-label={`Not blocked by “${b.title}”`} onClick={() => onRemoveDep(b.id)} className="rounded p-0.5 text-a-faint opacity-0 group-hover:opacity-100 hover:text-a-bad focus-visible:opacity-100 pointer-coarse:opacity-100">
                      <X className="size-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <Select id="task-blocked-by" aria-label="Add a task this is blocked by" value="" onChange={(e) => e.target.value && onAddDep(e.target.value)}>
              <option value="">{candidates.length ? "Add a task it’s waiting on…" : "No other tasks to pick"}</option>
              {candidates.map((t) => (
                <option key={t.id} value={t.id}>
                  {isOpen(t) ? t.title : `${t.title} (done)`}
                </option>
              ))}
            </Select>
            {waitedBy.length > 0 && (
              <p className="text-[12px] text-a-muted">
                Blocking:{" "}
                {waitedBy.map((t, i) => (
                  <span key={t.id}>
                    {i > 0 && ", "}
                    <button type="button" className="underline-offset-2 hover:text-a-text hover:underline" onClick={() => onOpen(t.id)}>
                      {t.title}
                    </button>
                  </span>
                ))}
              </p>
            )}
          </section>
        )}

        <div>
          <label htmlFor="task-notes" className="mb-1 block text-[12.5px] text-a-muted">
            Notes
          </label>
          <Textarea id="task-notes" rows={6} value={notes} placeholder="Links, steps, context… (Markdown)" onChange={(e) => setNotes(e.target.value)} onBlur={() => commit({ notes_md: notes })} />
        </div>

        <div className="flex items-center justify-between border-t border-a-line pt-3 text-[12px] text-a-faint">
          <span>{task.completed_at ? `Finished ${new Date(task.completed_at).toLocaleDateString()}` : `Added ${new Date(task.created_at).toLocaleDateString()}`}</span>
          {confirm ? (
            <span className="flex items-center gap-1.5">
              <Button variant="danger" size="sm" onClick={onDelete}>
                {subs.length ? `Delete with ${subs.length} subtask${subs.length === 1 ? "" : "s"}` : "Delete task"}
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setConfirm(false)}>
                Keep
              </Button>
            </span>
          ) : (
            <Button variant="ghost" size="sm" icon={<Trash2 className="size-3.5" />} onClick={() => setConfirm(true)}>
              Delete…
            </Button>
          )}
        </div>
      </div>
    </Drawer>
  );
}

function FieldRow({ field, task, onPatch }: { field: TaskField; task: Task; onPatch: (c: Partial<Task>) => void }) {
  const id = `task-field-${field.id}`;
  return (
    <>
      <dt className="text-a-muted">
        <label htmlFor={id} className="break-words">
          {field.name}
        </label>
      </dt>
      <dd className="flex min-w-0 items-center gap-2">
        <FieldInput id={id} field={field} value={fieldValue(task, field)} onChange={(v) => onPatch({ fields: mergeFields(task, { [field.id]: v }) })} />
      </dd>
    </>
  );
}
