"use client";
// Tasks: one engine, four layouts. Built-in views (Today, Upcoming, Inbox,
// All open, Board, Done), each project, and your saved views all run a
// filter, a grouping and a sort through src/lib/os/task-query.ts and show
// the result as a List, Table, Board of sticky notes, or Timeline.
import Link from "next/link";
import { CalendarDays, CalendarRange, CheckCircle2, Columns3, Filter, Flag, GanttChart, Hash, Inbox, Layers, List, Plus, Save, SlidersHorizontal, SquareKanban, Table2, Trash2, X } from "lucide-react";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { dayRun, streakCheer } from "@/lib/os/cheer";
import { addDaysIso, dueLabel, todayIso } from "@/lib/os/dates";
import { addTaskDep, COLORS, deleteRow, insertRow, listAll, listRows, listTaskDeps, OsSetupError, removeTaskDep, updateRow, type Color, type Project, type Task, type TaskDep, type TaskField, type TaskGroupBy, type TaskRule, type TaskSection, type TaskSortBy, type TaskView } from "@/lib/os/db";
import { parseQuickAdd } from "@/lib/os/quick-add";
import { groupableFields, groupLabel, groupPatch, hasToken, keyForDrop, mergeFields, pickedProject, PRESETS, PROJECT_SPEC, projectToken, runView, SORT_LABEL, toggleToken, type Ctx, type Layout, type SortBy, type ViewSpec } from "@/lib/os/task-query";
import { finishRun } from "@/lib/os/task-automation";
import { runRules, type RuleResult } from "@/lib/os/task-rules";
import { counts, dayTally, doneDays, findProject, isOpen } from "@/lib/os/tasks";
import { Shell } from "../admin-shell";
import { Button, cx, EmptyState, IconButton, Input, Kbd, Select, Skeleton } from "../admin-ui";
import { GateNotice } from "../screens";
import { useToast } from "../toast";
import { useAdminGate } from "../use-admin-gate";
import { ProgressRing } from "./cheer";
import { BoardLayout, ListLayout, TableLayout, TimelineLayout, type Actions, type LayoutProps, type SectionOps } from "./tasks-layouts";
import { useRuleNotice } from "./rule-notice";
import { TaskPanel } from "./tasks-panel";
import { COLOR_CLASS, OsProblem, PRIORITY } from "./shared";

type Where = { kind: "preset"; id: string } | { kind: "project"; id: string } | { kind: "view"; id: string };

const PRESET_ICON: Record<string, typeof Inbox> = { today: CalendarDays, upcoming: CalendarRange, inbox: Inbox, all: Layers, board: SquareKanban, done: CheckCircle2 };
const PRESET_COUNT: Record<string, "today" | "upcoming" | "inbox" | "all" | undefined> = { today: "today", upcoming: "upcoming", inbox: "inbox", all: "all" };
const LAYOUTS: { id: Layout; label: string; icon: typeof List }[] = [
  { id: "list", label: "List", icon: List },
  { id: "table", label: "Table", icon: Table2 },
  { id: "board", label: "Board", icon: Columns3 },
  { id: "timeline", label: "Timeline", icon: GanttChart },
];
const SAVED_SORTS: TaskSortBy[] = ["manual", "due", "start", "priority", "created", "title"];

/** Tables from schema v24 load on their own: null means "not in the database yet". */
const optional = <T,>(p: Promise<T>): Promise<T | null> => p.catch((e) => (e instanceof OsSetupError ? null : Promise.reject(e)));

const presetFromHash = () => {
  const id = typeof location === "undefined" ? "" : location.hash.slice(1);
  return PRESETS.find((p) => p.id === id) ?? PRESETS[0];
};

export function TasksScreen() {
  const { screen, error: gateError } = useAdminGate(["ready"]);
  const { toast } = useToast();
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [projects, setProjects] = useState<Project[] | null>(null);
  // The six tags used most on open tasks, offered as one-click filters.
  const topTags = useMemo(() => {
    const n = new Map<string, number>();
    for (const t of tasks ?? []) if (isOpen(t)) for (const g of t.tags) n.set(g, (n.get(g) ?? 0) + 1);
    return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 6).map(([g]) => g);
  }, [tasks]);
  const [sections, setSections] = useState<TaskSection[] | null>(null);
  const [deps, setDeps] = useState<TaskDep[] | null>(null);
  const [views, setViews] = useState<TaskView[] | null>(null);
  const [fields, setFields] = useState<TaskField[] | null>(null);
  const [rules, setRules] = useState<TaskRule[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  // #board, #upcoming… open that view, so it can be linked to.
  const [where, setWhere] = useState<Where>(() => ({ kind: "preset", id: presetFromHash().id }));
  const [spec, setSpec] = useState<ViewSpec>(() => presetFromHash().spec);
  const [openId, setOpenId] = useState<string | null>(null);
  const [today, setToday] = useState(todayIso);
  const quickRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (screen !== "ready") return;
    Promise.all([listAll("tasks"), listAll("projects"), optional(listRows("task_sections")), optional(listTaskDeps()), optional(listRows("task_views")), optional(listRows("task_fields")), optional(listRows("task_rules"))]).then(([t, p, s, d, v, f, r]) => {
      setTasks(t);
      setFields(f && f.sort((a, b) => a.sort_key - b.sort_key));
      setRules(r && r.sort((a, b) => a.sort_key - b.sort_key));
      setProjects(p.sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name)));
      setSections(s);
      setDeps(d);
      setViews(v && v.sort((a, b) => a.sort_key - b.sort_key));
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

  const core = sections !== null && deps !== null;
  const savedView = where.kind === "view" ? (views?.find((v) => v.id === where.id) ?? null) : null;
  const project = where.kind === "project" ? where.id : (savedView?.project_id ?? null);
  const preset = where.kind === "preset" ? PRESETS.find((p) => p.id === where.id)! : null;
  const baseSpec: ViewSpec = preset ? preset.spec : savedView ? { layout: savedView.layout, query: savedView.query, group_by: savedView.group_by, sort_by: savedView.sort_by } : PROJECT_SPEC;
  const dirty = JSON.stringify(spec) !== JSON.stringify(baseSpec);

  const go = (w: Where, next?: ViewSpec) => {
    setWhere(w);
    setOpenId(null);
    if (next) return setSpec(next);
    if (w.kind === "preset") setSpec(PRESETS.find((p) => p.id === w.id)!.spec);
    else if (w.kind === "project") setSpec(PROJECT_SPEC);
    else {
      const v = views?.find((x) => x.id === w.id);
      if (v) setSpec({ layout: v.layout, query: v.query, group_by: v.group_by, sort_by: v.sort_by });
    }
  };

  // Rules run right after a change, against the tasks as they are now.
  const runAuto = useCallback(
    (before: Task | null, after: Task): RuleResult | null => {
      if (!rules?.length) return null;
      const ctx: Ctx = { projects: projects ?? [], deps: deps ?? [], tasks: tasks ?? [], today: todayIso(), fields: fields ?? [] };
      const r = runRules(rules, { before, after }, ctx);
      return r.fired.length ? r : null;
    },
    [rules, projects, deps, tasks, fields],
  );
  // What a rule did beyond the task itself: tasks it added, its run count, a word about it.
  const notice = useRuleNotice();
  const afterRules = useCallback(
    async (r: RuleResult, before: Task, saved: Task) => {
      const ran = await finishRun(r, before, saved);
      if (ran.made.length) setTasks((ts) => [...ran.made, ...(ts ?? [])]);
      setRules((rs) => rs?.map((x) => ran.fired.find((b) => b.id === x.id) ?? x) ?? null);
      notice(ran, (task, removed) => setTasks((ts) => ts?.filter((t) => !removed.includes(t.id)).map((t) => (t.id === task.id ? task : t)) ?? null));
    },
    [notice],
  );

  const patch = useCallback(
    async (task: Task, changes: Partial<Task>) => {
      const ran = runAuto(task, { ...task, ...changes });
      const all = ran ? { ...changes, ...ran.patch } : changes;
      setTasks((ts) => ts?.map((t) => (t.id === task.id ? { ...t, ...all } : t)) ?? null);
      try {
        const saved = await updateRow("tasks", task.id, all);
        setTasks((ts) => ts?.map((t) => (t.id === task.id ? saved : t)) ?? null);
        if (ran) await afterRules(ran, { ...task, ...changes }, saved);
        return true;
      } catch (e) {
        setTasks((ts) => ts?.map((t) => (t.id === task.id ? task : t)) ?? null);
        setError(e);
        return false;
      }
    },
    [runAuto, afterRules],
  );

  const complete = useCallback(
    (task: Task, extra: Partial<Task> = {}) => {
      const reopen = !isOpen(task);
      patch(task, { ...extra, status: reopen ? "todo" : "done" });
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

  const project0 = project;
  const add = useCallback(
    async (text: string) => {
      const p = parseQuickAdd(text);
      const row: Partial<Task> = { title: p.title, priority: p.priority, tags: p.tags, due_on: p.due_on, due_time: p.due_time };
      // Defaults from where you are: Today adds for today, a project adds to it.
      if (!row.due_on && where.kind === "preset" && where.id === "today") row.due_on = today;
      if (!row.due_on && where.kind === "preset" && where.id === "upcoming") row.due_on = addDaysIso(today, 1);
      row.project_id = p.project ? await ensureProject(p.project) : project0;
      const fresh = await insertRow("tasks", row);
      const ran = runAuto(null, fresh);
      const created = ran && Object.keys(ran.patch).length ? await updateRow("tasks", fresh.id, ran.patch) : fresh;
      setTasks((ts) => [created, ...(ts ?? [])]);
      if (ran) await afterRules(ran, fresh, created).catch(setError);
      return created;
    },
    [where, today, ensureProject, project0, runAuto, afterRules],
  );

  if (screen !== "ready") return <GateNotice screen={screen} error={gateError} />;

  // Grouping by section only means something inside a project.
  const fieldGroup = spec.group_by.startsWith("field:") && !fields?.some((f) => `field:${f.id}` === spec.group_by);
  const effective: ViewSpec = (spec.group_by === "section" && (!project || !core)) || fieldGroup ? { ...spec, group_by: "none" } : spec;
  const ctx = { projects: projects ?? [], deps: deps ?? [], tasks: tasks ?? [], today, sections: sections ?? [], project, fields: fields ?? [] };
  const result = tasks && projects ? runView(effective, tasks, ctx) : null;
  const open = tasks?.find((t) => t.id === openId) ?? null;
  const c = tasks && projects ? counts(tasks, projects, today) : null;
  const projectRow = project ? projects?.find((p) => p.id === project) : undefined;
  const title = preset ? preset.label : savedView ? savedView.name : (projectRow?.name ?? "Project");

  const act: Actions = {
    toggle: (t) => complete(t),
    patch,
    open: (id) => setOpenId((o) => (o === id ? null : id)),
    sort: (by) => setSpec((s) => ({ ...s, sort_by: by })),
    drop: (t, key, index, list) => {
      const change = groupPatch(effective.group_by, key);
      if (!change) return;
      const next: Partial<Task> = { ...change };
      if (change.fields) next.fields = mergeFields(t, change.fields);
      if (effective.sort_by === "manual" && core) next.sort_key = keyForDrop(list, t.id, index);
      const real = Object.fromEntries(Object.entries(next).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(t[k as keyof Task]))) as Partial<Task>;
      if (!Object.keys(real).length) return;
      if (real.status === "done" && isOpen(t)) complete(t, Object.fromEntries(Object.entries(real).filter(([k]) => k !== "status")));
      else patch(t, real);
    },
  };

  const sectionOps: SectionOps | null =
    project && sections !== null
      ? {
          add: async (name) => {
            try {
              const mine = sections.filter((s) => s.project_id === project);
              const created = await insertRow("task_sections", { project_id: project, name, ...(mine.length ? { sort_key: Math.max(...mine.map((s) => s.sort_key)) + 1 } : {}) });
              setSections((xs) => [...(xs ?? []), created]);
            } catch (e) {
              setError(e);
            }
          },
          rename: async (id, name) => {
            try {
              const saved = await updateRow("task_sections", id, { name });
              setSections((xs) => xs?.map((x) => (x.id === id ? saved : x)) ?? null);
            } catch (e) {
              setError(e);
            }
          },
          remove: async (id) => {
            try {
              await deleteRow("task_sections", id);
              setSections((xs) => xs?.filter((x) => x.id !== id) ?? null);
              setTasks((ts) => ts?.map((t) => (t.section_id === id ? { ...t, section_id: null } : t)) ?? null);
              toast({ tone: "ok", title: "Section deleted", body: "Its tasks are kept, without a section." });
            } catch (e) {
              setError(e);
            }
          },
        }
      : null;

  const layoutProps: LayoutProps | null = result
    ? { groups: result.groups, spec: effective, all: tasks!, projects: projects!, sections: sections ?? [], deps: deps ?? [], today, openId, project, act, sectionOps: effective.group_by === "section" ? sectionOps : null, fields: fields ?? [] }
    : null;
  const shownCount = result?.groups.reduce((n, g) => n + g.tasks.length, 0) ?? 0;
  const groupChoices: TaskGroupBy[] = ["none", "status", "priority", ...(project ? [] : (["project"] as TaskGroupBy[])), ...(project && core ? (["section"] as TaskGroupBy[]) : []), "due", ...groupableFields(fields ?? []).map((f) => `field:${f.id}` as TaskGroupBy)];

  return (
    <Shell title="Tasks" crumbs={[{ label: "Plan" }]} wide>
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[200px_minmax(0,1fr)]">
        {/* Views and projects */}
        <nav aria-label="Task views" className="lg:sticky lg:top-16">
          <ul className="flex gap-1 overflow-x-auto pb-1 lg:block lg:space-y-px lg:overflow-visible">
            {PRESETS.map((v) => {
              const Icon = PRESET_ICON[v.id];
              const k = PRESET_COUNT[v.id];
              return (
                <li key={v.id} className="shrink-0">
                  <button
                    type="button"
                    aria-current={where.kind === "preset" && where.id === v.id ? "page" : undefined}
                    onClick={() => go({ kind: "preset", id: v.id })}
                    className="flex h-8 w-full items-center gap-2.5 rounded-md px-2 text-[13px] text-a-muted hover:bg-a-hover hover:text-a-text aria-[current=page]:bg-a-hover aria-[current=page]:font-medium aria-[current=page]:text-a-text"
                  >
                    <Icon className="size-4" />
                    <span className="flex-1 text-left">{v.label}</span>
                    {c && k && c[k] > 0 && <span className={cx("text-[12px] tabular-nums", k === "today" && c.overdue > 0 ? "font-medium text-a-bad" : "text-a-faint")}>{c[k]}</span>}
                  </button>
                </li>
              );
            })}
          </ul>
          <ProjectList projects={projects} counts={c?.project} current={where.kind === "project" ? where.id : null} onSelect={(id) => go({ kind: "project", id })} onCreated={(p) => setProjects((ps) => [...(ps ?? []), p])} onError={setError} />
          {views && views.length > 0 && (
            <div className="mt-5 hidden lg:block">
              <p className="px-2 pb-1 text-[11px] font-medium tracking-wide text-a-faint uppercase">Saved views</p>
              <ul className="space-y-px">
                {views.map((v) => {
                  const Icon = LAYOUTS.find((l) => l.id === v.layout)!.icon;
                  return (
                    <li key={v.id}>
                      <button
                        type="button"
                        aria-current={where.kind === "view" && where.id === v.id ? "page" : undefined}
                        onClick={() => go({ kind: "view", id: v.id })}
                        className="flex h-8 w-full items-center gap-2.5 rounded-md px-2 text-[13px] text-a-muted hover:bg-a-hover hover:text-a-text aria-[current=page]:bg-a-hover aria-[current=page]:font-medium aria-[current=page]:text-a-text"
                      >
                        <Icon className="size-4" />
                        <span className="flex-1 truncate text-left">{v.name}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </nav>

        <div className={"grid min-w-0 items-start gap-6"}>
          <div className="min-w-0">
            <header className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              {where.kind === "project" && projectRow ? (
                <ProjectHeader
                  key={projectRow.id}
                  project={projectRow}
                  onSaved={(saved) => setProjects((ps) => ps?.map((p) => (p.id === saved.id ? saved : p)) ?? null)}
                  onDeleted={(id) => {
                    setProjects((ps) => ps?.filter((p) => p.id !== id) ?? null);
                    setTasks((ts) => ts?.map((t) => (t.project_id === id ? { ...t, project_id: null, section_id: null } : t)) ?? null);
                    setSections((xs) => xs?.filter((x) => x.project_id !== id) ?? null);
                    setViews((vs) => vs?.filter((v) => v.project_id !== id) ?? null);
                    go({ kind: "preset", id: "all" });
                    toast({ tone: "ok", title: "Project deleted", body: "Its tasks are kept, without a project." });
                  }}
                  onError={setError}
                />
              ) : (
                <h1 className="a-h1">{title}</h1>
              )}
              {tasks && where.kind !== "project" && <DayTally tasks={tasks} today={today} />}
              <span className="flex-1" />
              {fields !== null && (
                <Link href="/admin/tasks/customize/" className="inline-flex shrink-0 items-center gap-1.5 self-center rounded-md px-2 py-1 text-[12.5px] text-a-muted hover:bg-a-hover hover:text-a-text" data-testid="tasks-customize">
                  <SlidersHorizontal className="size-3.5" aria-hidden />
                  Fields &amp; rules
                  {rules && rules.some((r) => r.enabled) && <span className="rounded-full bg-a-accent-soft px-1.5 text-[11px] font-medium text-a-accent tabular-nums">{rules.filter((r) => r.enabled).length} on</span>}
                </Link>
              )}
              <p className="hidden text-[12px] text-a-faint sm:block pointer-coarse:hidden">
                <Kbd>Q</Kbd> to add · click a task to edit
              </p>
            </header>
            <OsProblem error={error} />
            {!core && tasks && (
              <p className="mb-3 rounded-lg border border-a-warn/40 bg-a-warn-soft px-3 py-2 text-[12.5px]" data-testid="tasks-core-missing">
                Sections, subtasks, start dates, “blocked by” and saved views need the newest database update. Run <code>supabase/migrations/20261216000100_os_tasks_core.sql</code> in the Supabase SQL editor.
              </p>
            )}

            <Toolbar
              key={where.kind + ("id" in where ? where.id : "")}
              spec={spec}
              onSpec={setSpec}
              groupChoices={groupChoices}
              fields={fields ?? []}
              projects={where.kind === "project" ? [] : (projects ?? [])}
              tags={topTags}
              unknown={result?.query.unknown ?? []}
              dirty={dirty}
              canSave={views !== null}
              savedView={savedView}
              onSave={async (name) => {
                const row = { ...spec, sort_by: (SAVED_SORTS.includes(spec.sort_by as TaskSortBy) ? spec.sort_by : "created") as TaskSortBy };
                try {
                  if (name === null && savedView) {
                    const saved = await updateRow("task_views", savedView.id, row);
                    setViews((vs) => vs?.map((v) => (v.id === saved.id ? saved : v)) ?? null);
                    toast({ tone: "ok", title: `Saved “${saved.name}”` });
                  } else if (name) {
                    const created = await insertRow("task_views", { ...row, name, project_id: project });
                    setViews((vs) => [...(vs ?? []), created]);
                    go({ kind: "view", id: created.id }, { ...row });
                    toast({ tone: "ok", title: `Saved view “${name}”`, body: "It’s in the sidebar under Saved views." });
                  }
                } catch (e) {
                  setError(e);
                }
              }}
              onDelete={async () => {
                if (!savedView) return;
                try {
                  await deleteRow("task_views", savedView.id);
                  setViews((vs) => vs?.filter((v) => v.id !== savedView.id) ?? null);
                  go(savedView.project_id ? { kind: "project", id: savedView.project_id } : { kind: "preset", id: "all" });
                  toast({ tone: "ok", title: "View deleted", body: "Its tasks are untouched." });
                } catch (e) {
                  setError(e);
                }
              }}
            />

            {preset?.id !== "done" && <QuickAdd inputRef={quickRef} projects={projects ?? []} onAdd={add} onError={setError} />}

            {!layoutProps ? (
              <div className="mt-4 space-y-2">
                {Array.from({ length: 5 }, (_, i) => (
                  <Skeleton key={i} className="h-10" />
                ))}
              </div>
            ) : shownCount === 0 && (spec.layout === "list" || spec.layout === "table") && !layoutProps.sectionOps ? (
              <EmptyState
                icon={<CheckCircle2 className="size-5" />}
                title={spec.query !== baseSpec.query ? "Nothing matches this filter" : (preset?.empty ?? "Nothing here")}
                action={
                  spec.query !== baseSpec.query ? (
                    <Button size="sm" variant="secondary" onClick={() => setSpec({ ...spec, query: baseSpec.query })}>
                      Clear the filter
                    </Button>
                  ) : preset?.id !== "done" ? (
                    <Button size="sm" variant="secondary" onClick={() => quickRef.current?.focus()}>
                      Add a task
                    </Button>
                  ) : undefined
                }
              >
                {preset?.id === "done" ? "Completed tasks show up here." : "Add one above. Try “Renew passport fri p2 #admin”."}
              </EmptyState>
            ) : spec.layout === "table" ? (
              <TableLayout {...layoutProps} />
            ) : spec.layout === "board" ? (
              <BoardLayout {...layoutProps} />
            ) : spec.layout === "timeline" ? (
              <TimelineLayout {...layoutProps} />
            ) : (
              <ListLayout {...layoutProps} />
            )}
          </div>

          {open && (
            <TaskPanel
              key={open.id}
              task={open}
              all={tasks!}
              projects={projects ?? []}
              sections={sections}
              deps={deps}
              fields={fields ?? []}
              onPatch={(changes) => patch(open, changes)}
              onToggle={(t) => complete(t)}
              onOpen={(id) => setOpenId(id)}
              onClose={() => setOpenId(null)}
              onAddSubtask={async (text) => {
                try {
                  const fresh = await insertRow("tasks", { title: text, parent_id: open.id, project_id: open.project_id });
                  const ran = runAuto(null, fresh);
                  const created = ran && Object.keys(ran.patch).length ? await updateRow("tasks", fresh.id, ran.patch) : fresh;
                  setTasks((ts) => [...(ts ?? []), created]);
                  if (ran) await afterRules(ran, fresh, created).catch(setError);
                  return true;
                } catch (e) {
                  setError(e);
                  return false;
                }
              }}
              onAddDep={async (blockedBy) => {
                try {
                  const d = await addTaskDep(open.id, blockedBy);
                  setDeps((ds) => [...(ds ?? []), d]);
                } catch (e) {
                  setError(e);
                }
              }}
              onRemoveDep={async (blockedBy) => {
                try {
                  await removeTaskDep(open.id, blockedBy);
                  setDeps((ds) => ds?.filter((d) => !(d.task_id === open.id && d.blocked_by === blockedBy)) ?? null);
                } catch (e) {
                  setError(e);
                }
              }}
              onDelete={async () => {
                setOpenId(null);
                const gone = new Set([open.id, ...(tasks ?? []).filter((t) => t.parent_id === open.id).map((t) => t.id)]);
                const before = tasks;
                setTasks((ts) => ts?.filter((t) => !gone.has(t.id)) ?? null);
                setDeps((ds) => ds?.filter((d) => !gone.has(d.task_id) && !gone.has(d.blocked_by)) ?? null);
                try {
                  await deleteRow("tasks", open.id);
                  toast({ tone: "ok", title: "Task deleted" });
                } catch (e) {
                  setTasks(before);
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

// ── Filter chips: the common filters one click away; they edit the same query ─
const CHIPS: { token: string; label: string }[][] = [
  [
    { token: "is:overdue", label: "Overdue" },
    { token: "due:today", label: "Due today" },
    { token: "due:<7d", label: "Next 7 days" },
    { token: "no:due", label: "No date" },
  ],
  [
    { token: "p:1", label: "Priority 1" },
    { token: "is:doing", label: "Doing" },
    { token: "is:blocked", label: "Blocked" },
  ],
];

function FilterChip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className="inline-flex h-7 items-center gap-1 rounded-full border border-a-line bg-a-panel px-2.5 text-[12.5px] text-a-muted transition-colors hover:border-a-line-strong hover:text-a-text aria-pressed:border-transparent aria-pressed:bg-a-text aria-pressed:text-a-bg pointer-coarse:h-9"
    >
      {children}
      {on && <X className="size-3" aria-hidden />}
    </button>
  );
}

function FilterChips({ query, projects, tags, onQuery }: { query: string; projects: Project[]; tags: string[]; onQuery: (q: string) => void }) {
  const picked = pickedProject(query, projects);
  return (
    <div role="group" aria-label="Quick filters" className="flex flex-wrap items-center gap-1.5" data-testid="filter-chips">
      {CHIPS.map((row, i) => (
        <Fragment key={i}>
          {i > 0 && <span className="mx-1 h-4 w-px bg-a-line" aria-hidden />}
          {row.map((c) => (
            <FilterChip key={c.token} on={hasToken(query, c.token)} onClick={() => onQuery(toggleToken(query, c.token))}>
              {c.label}
            </FilterChip>
          ))}
        </Fragment>
      ))}
      {(projects.length > 0 || tags.length > 0) && <span className="mx-1 h-4 w-px bg-a-line" aria-hidden />}
      {projects.length > 0 && (
        <Select
          aria-label="Project"
          value={picked?.id ?? ""}
          onChange={(e) => {
            const next = projects.find((p) => p.id === e.target.value);
            const without = picked ? toggleToken(query, projectToken(picked.name)) : query;
            onQuery(next ? toggleToken(without, projectToken(next.name)) : without);
          }}
          // Select's own bg-a-panel/text-a-text are in the class list too and there's no
          // merging, so the picked colours need ! to win; the open list keeps normal colours.
          className={cx("h-7 w-auto rounded-full py-0 text-[12.5px] pointer-coarse:h-9 [&>option]:bg-a-panel [&>option]:text-a-text", picked && "border-transparent! bg-a-text! text-a-bg!")}
        >
          <option value="">Any project</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </Select>
      )}
      {tags.map((t) => (
        <FilterChip key={t} on={hasToken(query, `#${t}`)} onClick={() => onQuery(toggleToken(query, `#${t}`))}>
          #{t}
        </FilterChip>
      ))}
    </div>
  );
}

// ── Toolbar ──────────────────────────────────────────────────────────────────
function Toolbar({
  spec,
  onSpec,
  groupChoices,
  fields,
  projects,
  tags,
  unknown,
  dirty,
  canSave,
  savedView,
  onSave,
  onDelete,
}: {
  spec: ViewSpec;
  onSpec: (s: ViewSpec) => void;
  groupChoices: TaskGroupBy[];
  fields: TaskField[];
  /** For the project chip; empty on a project's own page. */
  projects: Project[];
  /** The most used tags, for one-click tag chips. */
  tags: string[];
  unknown: string[];
  dirty: boolean;
  canSave: boolean;
  savedView: TaskView | null;
  /** null: save changes to the open view; a name: save as a new view. */
  onSave: (name: string | null) => void;
  onDelete: () => void;
}) {
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  const [confirm, setConfirm] = useState(false);
  const sorts: SortBy[] = [...SAVED_SORTS, ...(spec.sort_by === "completed" ? (["completed"] as SortBy[]) : [])];
  return (
    <div className="mb-3 space-y-2">
      <div role="toolbar" aria-label="View options" className="flex flex-wrap items-center gap-2">
        <div role="radiogroup" aria-label="Layout" className="inline-flex rounded-lg border border-a-line bg-a-panel p-0.5">
          {LAYOUTS.map((l) => (
            <button
              key={l.id}
              type="button"
              role="radio"
              aria-checked={spec.layout === l.id}
              title={l.label}
              onClick={() => onSpec({ ...spec, layout: l.id })}
              className="inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-[12.5px] text-a-muted hover:text-a-text aria-checked:bg-a-hover aria-checked:font-medium aria-checked:text-a-text"
            >
              <l.icon className="size-3.5" aria-hidden />
              <span className="max-sm:sr-only">{l.label}</span>
            </button>
          ))}
        </div>
        <span className="flex-1" />
        <Select id="task-group" aria-label="Group by" className="h-8 w-auto text-[12.5px]" value={groupChoices.includes(spec.group_by) ? spec.group_by : "none"} onChange={(e) => onSpec({ ...spec, group_by: e.target.value as TaskGroupBy })}>
          {groupChoices.map((g) => (
            <option key={g} value={g}>
              {g === "none" ? "No grouping" : `Group: ${groupLabel(g, fields)}`}
            </option>
          ))}
        </Select>
        <Select id="task-sort" aria-label="Sort by" className="h-8 w-auto text-[12.5px]" value={spec.sort_by} onChange={(e) => onSpec({ ...spec, sort_by: e.target.value as SortBy })}>
          {sorts.map((s) => (
            <option key={s} value={s}>
              {s === "manual" ? "Sort: your order" : `Sort: ${SORT_LABEL[s]}`}
            </option>
          ))}
        </Select>
        {canSave &&
          (naming ? (
            <form
              className="flex items-center gap-1"
              onSubmit={(e) => {
                e.preventDefault();
                if (!name.trim()) return;
                onSave(name.trim());
                setName("");
                setNaming(false);
              }}
            >
              <Input id="view-name" autoFocus aria-label="View name" placeholder="View name" className="h-8 w-40 text-[13px]" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
              <Button type="submit" size="sm" disabled={!name.trim()} reason="Type a name first">
                Save
              </Button>
              <IconButton label="Cancel" onClick={() => setNaming(false)}>
                <X className="size-4" />
              </IconButton>
            </form>
          ) : (
            <span className="flex items-center gap-1">
              {savedView && dirty && (
                <Button size="sm" variant="secondary" icon={<Save className="size-3.5" />} onClick={() => onSave(null)}>
                  Save changes
                </Button>
              )}
              <Button size="sm" variant="ghost" icon={<Plus className="size-3.5" />} onClick={() => setNaming(true)}>
                Save as view
              </Button>
              {savedView &&
                (confirm ? (
                  <>
                    <Button size="sm" variant="danger" onClick={onDelete}>
                      Delete view
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setConfirm(false)}>
                      Keep
                    </Button>
                  </>
                ) : (
                  <IconButton label="Delete view…" onClick={() => setConfirm(true)}>
                    <Trash2 className="size-4" />
                  </IconButton>
                ))}
            </span>
          ))}
      </div>
        <div className="relative">
          <Filter className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-a-faint" aria-hidden />
          <Input id="task-filter" aria-label="Filter" placeholder="Filter: is:open p:1 #tag +project due:<7d" value={spec.query} onChange={(e) => onSpec({ ...spec, query: e.target.value })} className="h-8 pl-8 text-[13px]" spellCheck={false} />
        </div>
        <FilterChips query={spec.query} projects={projects} tags={tags} onQuery={(query) => onSpec({ ...spec, query })} />
      {unknown.length > 0 && (
        <p className="text-[12px] text-a-warn" role="status">
          Not understood: {unknown.join(" ")}. Filters are words or is:, p:, #tag, +project, due:, start:, no: and your own fields (name:value).
        </p>
      )}
      <details className="text-[12px] text-a-muted">
        <summary className="w-fit cursor-pointer select-none hover:text-a-text">Filter help</summary>
        <ul className="mt-1.5 grid gap-x-6 gap-y-0.5 sm:grid-cols-2">
          <li>
            <code>is:open</code> <code>is:doing</code> <code>is:done</code> <code>is:blocked</code> <code>is:overdue</code>
          </li>
          <li>
            <code>p:1</code> or <code>p:1,2</code>: priority
          </li>
          <li>
            <code>#tag</code> and <code>+project</code>
          </li>
          <li>
            <code>due:today</code> <code>due:&lt;7d</code> <code>due:&gt;=2027-01-01</code> <code>due:none</code>
          </li>
          <li>
            <code>start:any</code> <code>no:project</code> <code>no:section</code>
          </li>
          <li>
            Your fields: <code>{fields[0] ? `${fields[0].name.toLowerCase()}:${fields[0].kind === "number" ? ">2" : fields[0].kind === "checkbox" ? "yes" : fields[0].kind === "date" ? "<7d" : (fields[0].options[0]?.toLowerCase().replace(/\s+/g, "-") ?? "any")}` : "stage:review"}</code> <code>no:{fields[0]?.name.toLowerCase() ?? "stage"}</code>
          </li>
          <li>
            A <code>-</code> in front leaves those out; other words search titles and notes.
          </li>
        </ul>
      </details>
    </div>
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
      className="a-card shadow-a focus-within:border-a-accent focus-within:ring-3 focus-within:ring-a-accent/15"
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

// ── Projects ─────────────────────────────────────────────────────────────────
function ProjectList({
  projects,
  counts,
  current,
  onSelect,
  onCreated,
  onError,
}: {
  projects: Project[] | null;
  counts?: Record<string, number>;
  current: string | null;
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
          <Button type="submit" size="sm" className="w-full" disabled={!name.trim()} reason="Type a name first">
            Create project
          </Button>
        </form>
      )}
      <ul className="space-y-px">
        {(projects ?? []).map((p) => (
          <li key={p.id}>
            <button
              type="button"
              aria-current={current === p.id ? "page" : undefined}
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
        className="a-h1 min-w-0 flex-1 rounded-md bg-transparent px-1 outline-none hover:bg-a-hover focus:bg-a-hover"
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


