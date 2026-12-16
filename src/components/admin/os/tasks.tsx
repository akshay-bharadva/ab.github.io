"use client";

import { CalendarDays, CalendarRange, Check, CheckCircle2, ChevronLeft, ChevronRight, Flag, Hash, Inbox, Layers, NotebookText, Plus, SquareKanban, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { addDaysIso, dueLabel, todayIso } from "@/lib/os/dates";
import { COLORS, deleteRow, insertRow, listAll, updateRow, type Color, type Priority, type Project, type Task, type TaskStatus } from "@/lib/os/db";
import { parseQuickAdd } from "@/lib/os/quick-add";
import { boardColumns, COLUMNS, counts, dayTally, doneDays, findProject, groupTasks, isOpen, stickyTilt, type Column, type View } from "@/lib/os/tasks";
import { Shell } from "../admin-shell";
import { Button, cx, EmptyState, IconButton, Input, Kbd, Select, Skeleton, Textarea } from "../admin-ui";
import { GateNotice } from "../screens";
import { useToast } from "../toast";
import { useAdminGate } from "../use-admin-gate";
import { Burst, ProgressRing } from "./cheer";
import { dayRun, streakCheer } from "@/lib/os/cheer";
import { COLOR_CLASS, OsProblem, PRIORITY } from "./shared";

const VIEWS: { view: View; label: string; icon: typeof Inbox; count: "today" | "upcoming" | "inbox" | "all" | null }[] = [
  { view: { kind: "today" }, label: "Today", icon: CalendarDays, count: "today" },
  { view: { kind: "upcoming" }, label: "Upcoming", icon: CalendarRange, count: "upcoming" },
  { view: { kind: "inbox" }, label: "Inbox", icon: Inbox, count: "inbox" },
  { view: { kind: "all" }, label: "All open", icon: Layers, count: "all" },
  { view: { kind: "done" }, label: "Done", icon: CheckCircle2, count: null },
  { view: { kind: "board" }, label: "Board", icon: SquareKanban, count: null },
];
const same = (a: View, b: View) => a.kind === b.kind && (a.kind !== "project" || (b.kind === "project" && a.id === b.id));

export function TasksScreen() {
  const { screen, error: gateError } = useAdminGate(["ready"]);
  const { toast } = useToast();
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  // #board opens the board, so it can be linked to.
  const [view, setView] = useState<View>(() => (typeof location !== "undefined" && location.hash === "#board" ? { kind: "board" } : { kind: "today" }));
  const [openId, setOpenId] = useState<string | null>(null);
  // The board's project filter: null for all, "none" for tasks without one.
  const [boardProject, setBoardProject] = useState<string | null>(null);
  const [today, setToday] = useState(todayIso);
  const quickRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (screen !== "ready") return;
    Promise.all([listAll("tasks"), listAll("projects")]).then(([t, p]) => {
      setTasks(t);
      setProjects(p.sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name)));
    }, setError);
  }, [screen]);

  // Past midnight, "today" moves on without a reload.
  useEffect(() => {
    const id = setInterval(() => setToday(todayIso()), 60_000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && e.target.closest("input, textarea, select, [contenteditable]")) return;
      if (e.key === "q" || e.key === "n") {
        e.preventDefault();
        quickRef.current?.focus();
      } else if (e.key === "Escape") setOpenId(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const patch = useCallback(
    async (task: Task, changes: Partial<Task>) => {
      setTasks((ts) => ts?.map((t) => (t.id === task.id ? { ...t, ...changes } : t)) ?? null);
      try {
        const saved = await updateRow("tasks", task.id, changes);
        setTasks((ts) => ts?.map((t) => (t.id === task.id ? saved : t)) ?? null);
      } catch (e) {
        setTasks((ts) => ts?.map((t) => (t.id === task.id ? task : t)) ?? null);
        setError(e);
      }
    },
    [],
  );

  const complete = useCallback(
    (task: Task) => {
      const reopen = !isOpen(task);
      patch(task, { status: reopen ? "todo" : "done" });
      // Was this the last thing due today (or overdue)? Then say so.
      const due = (tasks ?? []).filter((t) => isOpen(t) && t.due_on !== null && t.due_on <= today);
      const cleared = !reopen && due.length > 0 && due.every((t) => t.id === task.id);
      if (!reopen) {
        const name = `Completed “${task.title.length > 40 ? task.title.slice(0, 40) + "…" : task.title}”`;
        // The first task finished today may extend the run of days.
        const days = doneDays(tasks ?? [], today);
        const run = cleared ? null : streakCheer("finishing tasks", dayRun(days, today), dayRun([...days, today], today));
        const undo = (
          <button type="button" className="font-medium text-a-text underline underline-offset-2" onClick={() => patch({ ...task, status: "done" }, { status: task.status })}>
            Undo
          </button>
        );
        toast({
          tone: "ok",
          title: cleared ? "Today’s list is clear" : run ? run.title : name,
          body: cleared ? (
            <>
              {name}. {undo}
            </>
          ) : run ? (
            <>
              {name}. {run.body} {undo}
            </>
          ) : (
            undo
          ),
        });
      }
    },
    [patch, toast, tasks, today],
  );

  const ensureProject = useCallback(
    async (name: string): Promise<string> => {
      const found = findProject(projects ?? [], name);
      if (found) return found.id;
      const created = await insertRow("projects", { name: name.replace(/[-_]+/g, " ").replace(/^./, (c) => c.toUpperCase()), color: COLORS[(projects?.length ?? 0) % COLORS.length] });
      setProjects((ps) => [...(ps ?? []), created]);
      return created.id;
    },
    [projects],
  );

  const add = useCallback(
    async (text: string) => {
      const p = parseQuickAdd(text);
      const row: Partial<Task> = { title: p.title, priority: p.priority, tags: p.tags, due_on: p.due_on, due_time: p.due_time };
      // Defaults from where you are: Today adds for today, a project adds to it.
      if (!row.due_on && view.kind === "today") row.due_on = today;
      if (!row.due_on && view.kind === "upcoming") row.due_on = addDaysIso(today, 1);
      row.project_id = p.project ? await ensureProject(p.project) : view.kind === "project" ? view.id : view.kind === "board" && boardProject && boardProject !== "none" ? boardProject : null;
      const created = await insertRow("tasks", row);
      setTasks((ts) => [created, ...(ts ?? [])]);
      return created;
    },
    [view, today, ensureProject, boardProject],
  );

  if (screen !== "ready") return <GateNotice screen={screen} error={gateError} />;

  const c = tasks && projects ? counts(tasks, projects, today) : null;
  const groups = tasks && projects ? groupTasks(view, tasks, projects, today) : null;
  const open = tasks?.find((t) => t.id === openId) ?? null;
  const viewTitle = view.kind === "project" ? (projects?.find((p) => p.id === view.id)?.name ?? "Project") : VIEWS.find((v) => same(v.view, view))!.label;

  return (
    <Shell title="Tasks" crumbs={[{ label: "Plan" }]} wide>
      <div className="grid items-start gap-6 lg:grid-cols-[200px_minmax(0,1fr)]">
        {/* Views and projects */}
        <nav aria-label="Task views" className="lg:sticky lg:top-16">
          <ul className="flex gap-1 overflow-x-auto pb-1 lg:block lg:space-y-px lg:overflow-visible">
            {VIEWS.map((v) => (
              <li key={v.label} className="shrink-0">
                <button
                  type="button"
                  aria-current={same(v.view, view) ? "page" : undefined}
                  onClick={() => {
                    setView(v.view);
                    setOpenId(null);
                  }}
                  className="flex h-8 w-full items-center gap-2.5 rounded-md px-2 text-[13px] text-a-muted hover:bg-a-hover hover:text-a-text aria-[current=page]:bg-a-hover aria-[current=page]:font-medium aria-[current=page]:text-a-text"
                >
                  <v.icon className="size-4" />
                  <span className="flex-1 text-left">{v.label}</span>
                  {c && v.count && c[v.count] > 0 && (
                    <span className={cx("text-[12px] tabular-nums", v.count === "today" && c.overdue > 0 ? "font-medium text-a-bad" : "text-a-faint")}>{c[v.count]}</span>
                  )}
                </button>
              </li>
            ))}
          </ul>
          <ProjectList projects={projects} counts={c?.project} view={view} onSelect={(id) => (setView({ kind: "project", id }), setOpenId(null))} onCreated={(p) => setProjects((ps) => [...(ps ?? []), p])} onError={setError} />
        </nav>

        <div className={cx("grid min-w-0 items-start gap-6", open && "xl:grid-cols-[minmax(0,1fr)_360px]")}>
          <div className="min-w-0">
            <header className="mb-4 flex items-baseline justify-between gap-3">
              {view.kind === "project" && projects?.some((p) => p.id === view.id) ? (
                <ProjectHeader
                  key={view.id}
                  project={projects.find((p) => p.id === view.id)!}
                  onSaved={(saved) => setProjects((ps) => ps?.map((p) => (p.id === saved.id ? saved : p)) ?? null)}
                  onDeleted={(id) => {
                    setProjects((ps) => ps?.filter((p) => p.id !== id) ?? null);
                    setTasks((ts) => ts?.map((t) => (t.project_id === id ? { ...t, project_id: null } : t)) ?? null);
                    setView({ kind: "all" });
                    toast({ tone: "ok", title: "Project deleted", body: "Its tasks are kept, without a project." });
                  }}
                  onError={setError}
                />
              ) : (
                <h1 className="text-[22px] font-semibold tracking-[-0.02em]">{viewTitle}</h1>
              )}
              {tasks && view.kind !== "project" && <DayTally tasks={tasks} today={today} />}
              <p className="hidden text-[12px] text-a-faint sm:block pointer-coarse:hidden">
                <Kbd>Q</Kbd> to add · click a task to edit
              </p>
            </header>
            <OsProblem error={error} />
            {view.kind !== "done" && <QuickAdd inputRef={quickRef} projects={projects ?? []} onAdd={add} onError={setError} />}

            {view.kind === "board" && tasks && projects ? (
              <Board
                tasks={tasks}
                projects={projects}
                today={today}
                project={boardProject}
                onProject={setBoardProject}
                openId={openId}
                onOpen={(id) => setOpenId(id === openId ? null : id)}
                onMove={(t, to) => (to === "done" ? complete(t) : patch(t, { status: to }))}
              />
            ) : !groups ? (
              <div className="mt-4 space-y-2">
                {Array.from({ length: 5 }, (_, i) => (
                  <Skeleton key={i} className="h-10" />
                ))}
              </div>
            ) : groups.length === 0 ? (
              <EmptyState icon={<CheckCircle2 className="size-5" />} title={view.kind === "today" ? "Nothing due today" : view.kind === "done" ? "Nothing finished yet" : "Nothing here"}>
                {view.kind === "done" ? "Completed tasks show up here." : "Add one above. Try “Renew passport fri p2 #admin”."}
              </EmptyState>
            ) : (
              <div className="mt-4 space-y-6">
                {groups.map((g) => (
                  <section key={g.key} aria-label={g.title}>
                    <h2 className={cx("mb-1.5 flex items-baseline gap-2 border-b border-a-line pb-1.5 text-[12.5px] font-semibold", g.tone === "bad" && "text-a-bad")}>
                      {g.title} <span className="font-normal text-a-faint tabular-nums">{g.tasks.length}</span>
                    </h2>
                    <ul>
                      {g.tasks.map((t) => (
                        <TaskRow
                          key={t.id}
                          task={t}
                          today={today}
                          project={view.kind === "project" ? undefined : projects?.find((p) => p.id === t.project_id)}
                          selected={t.id === openId}
                          onToggle={() => complete(t)}
                          onOpen={() => setOpenId(t.id === openId ? null : t.id)}
                        />
                      ))}
                    </ul>
                  </section>
                ))}
              </div>
            )}
          </div>

          {open && (
            <TaskPanel
              key={open.id}
              task={open}
              projects={projects ?? []}
              onPatch={(changes) => patch(open, changes)}
              onClose={() => setOpenId(null)}
              onDelete={async () => {
                setOpenId(null);
                setTasks((ts) => ts?.filter((t) => t.id !== open.id) ?? null);
                try {
                  await deleteRow("tasks", open.id);
                  toast({ tone: "ok", title: "Task deleted" });
                } catch (e) {
                  setTasks((ts) => [open, ...(ts ?? [])]);
                  setError(e);
                }
              }}
            />
          )}
        </div>
      </div>
    </Shell>
  );
}

// ── Quick add ────────────────────────────────────────────────────────────────
function QuickAdd({ inputRef, projects, onAdd, onError }: { inputRef: React.RefObject<HTMLInputElement | null>; projects: Project[]; onAdd: (text: string) => Promise<Task>; onError: (e: unknown) => void }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const parsed = useMemo(() => (text.trim() ? parseQuickAdd(text) : null), [text]);

  const submit = async () => {
    if (!text.trim() || busy) return;
    setBusy(true);
    try {
      await onAdd(text);
      setText("");
    } catch (e) {
      onError(e);
    } finally {
      setBusy(false);
      inputRef.current?.focus();
    }
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      className="rounded-xl border border-a-line bg-a-panel shadow-a focus-within:border-a-accent focus-within:ring-3 focus-within:ring-a-accent/15"
    >
      <div className="flex items-center gap-2 px-3">
        <Plus className="size-4 shrink-0 text-a-faint" aria-hidden />
        <label htmlFor="quick-add" className="sr-only">
          Add a task
        </label>
        <input
          ref={inputRef}
          id="quick-add"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Add a task: “Call mom tmrw 5pm p1 #family +home”"
          autoComplete="off"
          className="h-11 min-w-0 flex-1 bg-transparent text-[14px] outline-none placeholder:text-a-faint"
        />
        <Button type="submit" size="sm" busy={busy} disabled={!text.trim()}>
          Add
        </Button>
      </div>
      {parsed && parsed.found.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 border-t border-a-line px-3 py-2 text-[12px]" aria-live="polite" data-testid="quick-add-preview">
          <span className="text-a-faint">Adds</span>
          <span className="font-medium">{parsed.title}</span>
          {parsed.due_on && <Chip icon={<CalendarDays className="size-3" />}>{dueLabel(parsed.due_on, parsed.due_time)}</Chip>}
          {parsed.priority < 4 && <Chip icon={<Flag className={cx("size-3", PRIORITY[parsed.priority].text)} />}>P{parsed.priority}</Chip>}
          {parsed.tags.map((t) => (
            <Chip key={t} icon={<Hash className="size-3" />}>
              {t}
            </Chip>
          ))}
          {parsed.project && <Chip>{findProject(projects, parsed.project)?.name ?? `New project “${parsed.project}”`}</Chip>}
        </div>
      )}
    </form>
  );
}

function Chip({ icon, children }: { icon?: React.ReactNode; children: React.ReactNode }) {
  return (
    <span className="inline-flex h-5 items-center gap-1 rounded-full border border-a-line bg-a-sunken px-2 text-a-muted">
      {icon}
      {children}
    </span>
  );
}

// ── Rows ─────────────────────────────────────────────────────────────────────
function TaskRow({ task, today, project, selected, onToggle, onOpen }: { task: Task; today: string; project?: Project; selected: boolean; onToggle: () => void; onOpen: () => void }) {
  const done = !isOpen(task);
  const overdue = !done && task.due_on !== null && task.due_on < today;
  // Bumped when it's ticked here, to play the pop once.
  const [pop, setPop] = useState(0);
  return (
    <li className={cx("group flex items-start gap-3 rounded-md px-2 py-2 hover:bg-a-hover", selected && "bg-a-accent-soft hover:bg-a-accent-soft")} data-task={task.title}>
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
          "mt-0.5 flex size-[18px] shrink-0 items-center justify-center rounded-full border-[1.5px] transition-colors relative pointer-coarse:after:absolute pointer-coarse:after:-inset-3 pointer-coarse:after:content-['']",
          done ? "border-a-faint bg-a-faint text-a-bg" : PRIORITY[task.priority].ring,
          !done && "hover:bg-a-hover",
        )}
      >
        {done ? <Check key={pop} className={cx("size-3", pop > 0 && "a-tick")} strokeWidth={3} /> : <Check className="size-3 opacity-0 group-hover:opacity-40" strokeWidth={3} />}
        {done && pop > 0 && <Burst key={`b${pop}`} className="text-a-accent" dots={6} />}
      </button>
      <button type="button" onClick={onOpen} aria-expanded={selected} className="min-w-0 flex-1 text-left">
        <span className={cx("block text-[13.5px] leading-snug", done && "text-a-faint line-through")}>{task.title}</span>
        {(task.due_on || project || task.tags.length > 0 || task.notes_md) && (
          <span className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[12px] text-a-muted">
            {task.due_on && (
              <span className={cx("inline-flex items-center gap-1", overdue && "text-a-bad", task.due_on === today && !done && "text-a-ok")}>
                <CalendarDays className="size-3" />
                {dueLabel(task.due_on, task.due_time, today)}
              </span>
            )}
            {task.notes_md && <NotebookText className="size-3" aria-label="Has notes" />}
            {task.tags.map((t) => (
              <span key={t}>#{t}</span>
            ))}
            {project && (
              <span className="ml-auto inline-flex items-center gap-1.5">
                <span className={cx("size-2 rounded-full", COLOR_CLASS[project.color])} />
                {project.name}
              </span>
            )}
          </span>
        )}
      </button>
    </li>
  );
}

// ── Detail panel ─────────────────────────────────────────────────────────────
function TaskPanel({ task, projects, onPatch, onClose, onDelete }: { task: Task; projects: Project[]; onPatch: (c: Partial<Task>) => void; onClose: () => void; onDelete: () => void }) {
  const [title, setTitle] = useState(task.title);
  const [notes, setNotes] = useState(task.notes_md);
  const [tags, setTags] = useState(task.tags.join(", "));
  const [confirm, setConfirm] = useState(false);
  const commit = (changes: Partial<Task>) => {
    const real = Object.fromEntries(Object.entries(changes).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(task[k as keyof Task]))) as Partial<Task>;
    if (Object.keys(real).length) onPatch(real);
  };

  return (
    <aside aria-label="Task details" className="a-pop rounded-xl border border-a-line bg-a-panel shadow-a xl:sticky xl:top-16 xl:max-h-[calc(100dvh-5rem)] xl:overflow-y-auto">
      <div className="flex items-center justify-between border-b border-a-line px-4 py-2">
        <p className="text-[12px] text-a-faint">Edits save as you go</p>
        <IconButton label="Close details" onClick={onClose}>
          <X className="size-4" />
        </IconButton>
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
            className="block w-full resize-none bg-transparent text-[17px] leading-snug font-semibold outline-none [field-sizing:content]"
          />
        </div>

        <dl className="grid grid-cols-[88px_1fr] items-center gap-x-3 gap-y-2.5 text-[13px]">
          <dt className="text-a-muted">
            <label htmlFor="task-status">Status</label>
          </dt>
          <dd>
            <Select id="task-status" value={task.status} onChange={(e) => onPatch({ status: e.target.value as TaskStatus })}>
              <option value="todo">To do</option>
              <option value="doing">Doing</option>
              <option value="done">Done</option>
              <option value="cancelled">Cancelled</option>
            </Select>
          </dd>
          <dt className="text-a-muted">
            <label htmlFor="task-project">Project</label>
          </dt>
          <dd>
            <Select id="task-project" value={task.project_id ?? ""} onChange={(e) => onPatch({ project_id: e.target.value || null })}>
              <option value="">No project</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </dd>
          <dt className="text-a-muted">Priority</dt>
          <dd role="radiogroup" aria-label="Priority" className="flex gap-1">
            {([1, 2, 3, 4] as Priority[]).map((p) => (
              <button
                key={p}
                type="button"
                role="radio"
                aria-checked={task.priority === p}
                aria-label={PRIORITY[p].label}
                title={PRIORITY[p].label}
                onClick={() => onPatch({ priority: p })}
                className="flex h-8 flex-1 items-center justify-center rounded-md border border-a-line hover:bg-a-hover aria-checked:border-a-accent aria-checked:bg-a-accent-soft"
              >
                <Flag className={cx("size-3.5", PRIORITY[p].text)} />
              </button>
            ))}
          </dd>
          <dt className="text-a-muted">
            <label htmlFor="task-due">Due</label>
          </dt>
          <dd className="flex gap-1.5">
            <Input id="task-due" type="date" value={task.due_on ?? ""} onChange={(e) => onPatch(e.target.value ? { due_on: e.target.value } : { due_on: null, due_time: null })} />
            <Input
              aria-label="Due time"
              type="time"
              value={task.due_time?.slice(0, 5) ?? ""}
              disabled={!task.due_on}
              onChange={(e) => onPatch({ due_time: e.target.value || null })}
              className="w-28"
            />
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
        </dl>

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
                Delete task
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
    </aside>
  );
}

// ── Projects ─────────────────────────────────────────────────────────────────
function ProjectList({
  projects,
  counts,
  view,
  onSelect,
  onCreated,
  onError,
}: {
  projects: Project[] | null;
  counts?: Record<string, number>;
  view: View;
  onSelect: (id: string) => void;
  onCreated: (p: Project) => void;
  onError: (e: unknown) => void;
}) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [color, setColor] = useState<Color>("blue");

  return (
    <div className="mt-5 hidden lg:block">
      <div className="flex items-center justify-between px-2 pb-1">
        <p className="text-[11px] font-medium tracking-wide text-a-faint uppercase">Projects</p>
        <IconButton label="New project" className="size-6" onClick={() => setAdding((a) => !a)}>
          <Plus className="size-3.5" />
        </IconButton>
      </div>
      {adding && (
        <form
          className="mb-2 space-y-2 rounded-lg border border-a-line bg-a-panel p-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!name.trim()) return;
            try {
              onCreated(await insertRow("projects", { name: name.trim(), color }));
              setName("");
              setAdding(false);
            } catch (err) {
              onError(err);
            }
          }}
        >
          <Input autoFocus aria-label="Project name" placeholder="Project name" value={name} onChange={(e) => setName(e.target.value)} />
          <div role="radiogroup" aria-label="Colour" className="flex flex-wrap gap-1">
            {COLORS.map((c) => (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={color === c}
                aria-label={c}
                onClick={() => setColor(c)}
                className={cx("size-5 rounded-full ring-offset-2 ring-offset-a-panel aria-checked:ring-2 aria-checked:ring-a-text", COLOR_CLASS[c])}
              />
            ))}
          </div>
          <Button type="submit" size="sm" className="w-full" disabled={!name.trim()}>
            Create project
          </Button>
        </form>
      )}
      <ul className="space-y-px">
        {(projects ?? []).map((p) => (
          <li key={p.id}>
            <button
              type="button"
              aria-current={view.kind === "project" && view.id === p.id ? "page" : undefined}
              onClick={() => onSelect(p.id)}
              className="flex h-8 w-full items-center gap-2.5 rounded-md px-2 text-[13px] text-a-muted hover:bg-a-hover hover:text-a-text aria-[current=page]:bg-a-hover aria-[current=page]:font-medium aria-[current=page]:text-a-text"
            >
              <span className={cx("size-2.5 rounded-full", COLOR_CLASS[p.color])} />
              <span className="flex-1 truncate text-left">{p.name}</span>
              {(counts?.[p.id] ?? 0) > 0 && <span className="text-[12px] text-a-faint tabular-nums">{counts![p.id]}</span>}
            </button>
          </li>
        ))}
        {projects?.length === 0 && !adding && <li className="px-2 text-[12px] text-a-faint">None yet. Add one with + or type +name in a task.</li>}
      </ul>
    </div>
  );
}

function ProjectHeader({ project, onSaved, onDeleted, onError }: { project: Project; onSaved: (p: Project) => void; onDeleted: (id: string) => void; onError: (e: unknown) => void }) {
  const [name, setName] = useState(project.name);
  const [confirm, setConfirm] = useState(false);
  const save = async (changes: Partial<Project>) => {
    try {
      onSaved(await updateRow("projects", project.id, changes));
    } catch (e) {
      onError(e);
    }
  };
  return (
    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
      <span className={cx("size-3 shrink-0 rounded-full", COLOR_CLASS[project.color])} />
      <label htmlFor="project-name" className="sr-only">
        Project name
      </label>
      <input
        id="project-name"
        value={name}
        onChange={(e) => setName(e.target.value)}
        onBlur={() => (name.trim() && name.trim() !== project.name ? save({ name: name.trim() }) : setName(project.name))}
        onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        className="min-w-0 flex-1 rounded-md bg-transparent px-1 text-[22px] font-semibold tracking-[-0.02em] outline-none hover:bg-a-hover focus:bg-a-hover"
      />
      <Select aria-label="Project colour" value={project.color} onChange={(e) => save({ color: e.target.value as Color })} className="w-28">
        {COLORS.map((c) => (
          <option key={c} value={c}>
            {c[0].toUpperCase() + c.slice(1)}
          </option>
        ))}
      </Select>
      {confirm ? (
        <span className="flex items-center gap-1">
          <Button
            variant="danger"
            size="sm"
            onClick={async () => {
              try {
                await deleteRow("projects", project.id);
                onDeleted(project.id);
              } catch (e) {
                onError(e);
              }
            }}
          >
            Delete project
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setConfirm(false)}>
            Keep
          </Button>
        </span>
      ) : (
        <IconButton label="Delete project…" onClick={() => setConfirm(true)}>
          <Trash2 className="size-4" />
        </IconButton>
      )}
    </div>
  );
}

/** Today in one glance: a ring of done against still due, and the run of days. */
function DayTally({ tasks, today }: { tasks: Task[]; today: string }) {
  const { done, left } = dayTally(tasks, today);
  const run = dayRun(doneDays(tasks, today), today).current;
  if (!done && !left && !run) return null;
  return (
    <p className="mr-auto ml-3 flex items-center gap-2 self-center text-[12.5px] text-a-muted" data-testid="task-tally">
      {done + left > 0 && <ProgressRing done={done} total={done + left} size={28} text={String(done)} />}
      <span>
        {done} done today
        {left > 0 && ` · ${left} to go`}
        {run >= 2 && ` · ${run} days in a row`}
      </span>
    </p>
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
const EMPTY_COLUMN: Record<Column, string> = {
  todo: "Nothing to do. Add one above.",
  doing: "Drag a note here when you start it.",
  done: "Finished notes land here.",
};

function Board({
  tasks,
  projects,
  today,
  project,
  onProject,
  openId,
  onOpen,
  onMove,
}: {
  tasks: Task[];
  projects: Project[];
  today: string;
  project: string | null;
  onProject: (p: string | null) => void;
  openId: string | null;
  onOpen: (id: string) => void;
  onMove: (t: Task, to: Column) => void;
}) {
  const cols = boardColumns(tasks, today, project);
  const [dragId, setDragId] = useState<string | null>(null);
  const [over, setOver] = useState<Column | null>(null);
  const drop = (to: Column) => {
    const t = tasks.find((x) => x.id === dragId);
    setDragId(null);
    setOver(null);
    if (t && t.status !== to) onMove(t, to);
  };
  return (
    <div className="mt-4">
      <div className="mb-3 flex flex-wrap items-center gap-3 text-[12.5px]">
        <label className="inline-flex items-center gap-2 text-a-muted">
          Project
          <Select id="board-project" className="w-auto" value={project ?? ""} onChange={(e) => onProject(e.target.value || null)}>
            <option value="">All projects</option>
            <option value="none">No project</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        </label>
        <span className="text-a-faint pointer-coarse:hidden">Drag a note to move it, or use its arrows.</span>
      </div>
      <div className="grid items-start gap-4 md:grid-cols-3" data-testid="board">
        {COLUMNS.map((c, i) => (
          <section
            key={c.id}
            aria-label={c.label}
            data-column={c.id}
            onDragOver={(e) => {
              if (!dragId) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = "move";
              if (over !== c.id) setOver(c.id);
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver((o) => (o === c.id ? null : o));
            }}
            onDrop={(e) => {
              e.preventDefault();
              drop(c.id);
            }}
            className={cx("min-h-48 rounded-xl border border-transparent bg-a-sunken p-3 transition-colors", over === c.id && "border-a-accent bg-a-accent-soft")}
          >
            <h2 className="mb-3 flex items-baseline gap-2 px-0.5 text-[12.5px] font-semibold">
              {c.label} <span className="font-normal text-a-faint tabular-nums">{cols[c.id].length}</span>
              {c.id === "done" && <span className="ml-auto font-normal text-a-faint">last 7 days</span>}
            </h2>
            {cols[c.id].length === 0 ? (
              <p className="px-2 py-8 text-center text-[12.5px] text-a-faint">{EMPTY_COLUMN[c.id]}</p>
            ) : (
              <ul className="space-y-3">
                {cols[c.id].map((t) => {
                  const proj = projects.find((p) => p.id === t.project_id);
                  const done = t.status === "done";
                  const overdue = !done && t.due_on !== null && t.due_on < today;
                  return (
                    <li
                      key={t.id}
                      data-sticky={t.title}
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData("text/plain", t.id);
                        e.dataTransfer.effectAllowed = "move";
                        setDragId(t.id);
                      }}
                      onDragEnd={() => {
                        setDragId(null);
                        setOver(null);
                      }}
                      style={{ "--tilt": `${t.id === openId ? 0 : stickyTilt(t.id)}deg` } as React.CSSProperties}
                      className={cx(
                        "group relative cursor-grab rotate-(--tilt) rounded-[3px] px-3 pt-3 pb-2 text-zinc-900 shadow-[0_1px_1px_rgb(0_0_0/0.06),0_6px_12px_-4px_rgb(0_0_0/0.18)] transition-[rotate,box-shadow,opacity] hover:rotate-0 active:cursor-grabbing motion-reduce:rotate-0 dark:text-a-text",
                        STICKY[proj?.color ?? "none"],
                        dragId === t.id && "opacity-40",
                        t.id === openId && "ring-2 ring-a-accent",
                      )}
                    >
                      <button type="button" onClick={() => onOpen(t.id)} aria-expanded={t.id === openId} className="block w-full text-left text-[13.5px] leading-snug font-medium [overflow-wrap:anywhere]">
                        <span className={cx(done && "line-through opacity-60")}>{t.title}</span>
                      </button>
                      <div className="mt-2 flex items-center gap-2 text-[11.5px] text-zinc-600 dark:text-a-muted">
                        {t.priority < 4 && <Flag className={cx("size-3", PRIORITY[t.priority].text)} aria-label={PRIORITY[t.priority].label} />}
                        {t.due_on && !done && (
                          <span className={cx("inline-flex items-center gap-1", overdue && "font-medium text-red-700 dark:text-a-bad")}>
                            <CalendarDays className="size-3" />
                            {dueLabel(t.due_on, t.due_time, today)}
                          </span>
                        )}
                        {proj && project === null && <span className="truncate">{proj.name}</span>}
                        <span className="ml-auto flex shrink-0 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100 pointer-coarse:opacity-100">
                          {i > 0 && (
                            <button type="button" aria-label={`Move “${t.title}” to ${COLUMNS[i - 1].label}`} title={`Move to ${COLUMNS[i - 1].label}`} onClick={() => onMove(t, COLUMNS[i - 1].id)} className="rounded p-1 hover:bg-black/10 dark:hover:bg-white/10">
                              <ChevronLeft className="size-3.5" />
                            </button>
                          )}
                          {i < COLUMNS.length - 1 && (
                            <button type="button" aria-label={`Move “${t.title}” to ${COLUMNS[i + 1].label}`} title={`Move to ${COLUMNS[i + 1].label}`} onClick={() => onMove(t, COLUMNS[i + 1].id)} className="rounded p-1 hover:bg-black/10 dark:hover:bg-white/10">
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
        ))}
      </div>
    </div>
  );
}
