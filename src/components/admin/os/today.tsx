"use client";

import { ArrowRight, Check, CheckCircle2, ShieldAlert, ShoppingCart } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { nextUp, type Occurrence } from "@/lib/os/calendar";
import { addDaysIso, dueLabel, todayIso } from "@/lib/os/dates";
import { buildAxis, clockOf, freeGaps, minuteOf, pct, shortDuration, toMinutes, type Axis, type Mark, type Span } from "@/lib/os/day-axis";
import { listAll, listHabitLogs, listRows, OsSetupError, setHabitLog, type Task } from "@/lib/os/db";
import { changeTask } from "@/lib/os/task-automation";
import { useRuleNotice } from "./rule-notice";
import { duration } from "@/lib/os/focus";
import { daysOf, isDone, type Habit, type HabitLog } from "@/lib/os/habits";
import { allDoneCheer } from "@/lib/os/cheer";
import { DEFAULT_TIMES, type RitualTimes } from "@/lib/os/rituals";
import { dayProgress, todayPlan, type TodayInput, type TodayPlan } from "@/lib/os/today";
import { cx, Skeleton } from "../admin-ui";
import { ProgressRing, useCheer } from "./cheer";
import { readRitualTimes } from "./rituals";
import { COLOR_CLASS, OsProblem } from "./shared";

// Each module loads on its own: one whose migration hasn't run is left out.
const optional = <T,>(p: Promise<T>): Promise<T | undefined> => p.catch((e) => (e instanceof OsSetupError ? undefined : Promise.reject(e)));

async function load(today: string): Promise<TodayInput> {
  const [tasks, events, exceptions, habits, logs, topics, focus, items] = await Promise.all([
    optional(listAll("tasks")),
    optional(listRows("events")),
    optional(listRows("event_exceptions")),
    optional(listAll("habits")),
    optional(listHabitLogs(addDaysIso(today, -7))),
    optional(listAll("topics")),
    optional(listRows("focus_sessions")),
    optional(listAll("items")),
  ]);
  return {
    tasks,
    calendar: events && exceptions ? { events, exceptions } : undefined,
    habits: habits && logs ? { habits, logs } : undefined,
    topics,
    focus,
    items,
  };
}

/** The current time, ticking every `ms`. */
function useNow(ms = 30_000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

const ampm = (min: number) => {
  const h = Math.floor(min / 60) % 24;
  return `${h % 12 || 12}${min % 60 ? `:${String(min % 60).padStart(2, "0")}` : ""} ${h < 12 ? "a.m." : "p.m."}`;
};

/**
 * Today, with the day as its axis: one line of hours with everything that
 * has a time placed on it, split at now. What's behind you is a log of what
 * happened; what's ahead is what to do next. `aside` sits beside the header
 * (the morning plan, the week's goals) and `children` follow.
 */
export function TodayBoard({ version = 0, greeting, capture, aside, children }: { version?: number; greeting: string; capture: React.ReactNode; aside?: React.ReactNode; children?: React.ReactNode }) {
  const [today] = useState(todayIso);
  const [input, setInput] = useState<TodayInput | null>(null);
  const [times, setTimes] = useState<RitualTimes>(DEFAULT_TIMES);
  const [error, setError] = useState<unknown>(null);
  const cheer = useCheer();
  const notice = useRuleNotice();
  const now = useNow();

  useEffect(() => {
    load(today).then(
      (i) => {
        setTimes(readRitualTimes());
        setInput(i);
      },
      (e) => {
        setError(e);
        setInput({});
      },
    );
  }, [today, version]);

  const plan = input ? todayPlan(input, today) : null;
  const none = !plan || (!plan.tasks && !plan.events && !plan.habits && plan.reviews === undefined && plan.focusMin === undefined);

  const finish = async (task: Task) => {
    if (plan?.tasks && plan.tasks.total === 1) cheer({ title: "Today’s list is clear", body: "Everything due is done. Nice." });
    setInput((i) => i && { ...i, tasks: i.tasks?.map((t) => (t.id === task.id ? { ...t, status: "done", completed_at: new Date().toISOString() } : t)) });
    try {
      const { ran } = await changeTask(task, { status: "done" });
      notice(ran);
    } catch (e) {
      setInput((i) => i && { ...i, tasks: i.tasks?.map((t) => (t.id === task.id ? task : t)) });
      setError(e);
    }
  };
  const logged = (habitId: string) => input?.habits?.logs.find((l: HabitLog) => l.habit_id === habitId && l.day === today)?.value ?? 0;
  const tick = async (habit: Habit) => {
    // Counted habits (8 glasses) go up one at a time; yes/no habits are done in one tap.
    const value = habit.target > 1 ? Math.min(habit.target, logged(habit.id) + 1) : habit.target;
    if (value >= habit.target && plan?.habits && plan.habits.left.length === 1 && plan.habits.left[0].id === habit.id) cheer(allDoneCheer(plan.habits.total));
    try {
      const saved = await setHabitLog(habit.id, today, value);
      if (saved) setInput((i) => (i?.habits ? { ...i, habits: { ...i.habits, logs: [...i.habits.logs.filter((l: HabitLog) => !(l.habit_id === habit.id && l.day === today)), saved] } } : i));
    } catch (e) {
      setError(e);
    }
  };

  const axis = input ? buildAxis({ events: plan?.events, focus: input.focus, tasks: input.tasks, habits: input.habits }, today, now, times.dayEnd) : null;
  const progress = input && plan ? dayProgress(input, plan, today) : undefined;
  const nowMin = minuteOf(now);
  const endMin = toMinutes(times.dayEnd);
  const free = axis ? freeGaps(axis.events, nowMin, endMin, 1).reduce((n, g) => n + g.to - g.from, 0) : 0;

  return (
    <div className="grid gap-x-8 gap-y-6 xl:grid-cols-12">
      <Header className={aside ? "xl:col-span-8" : "xl:col-span-12"} greeting={greeting} capture={capture} now={now} plan={plan} progress={progress} free={free} endMin={endMin} />
      {aside && <div className="flex min-w-0 flex-col gap-4 xl:col-span-4 [&>*]:m-0">{aside}</div>}

      {!input || !axis ? (
        <div className="grid gap-4 xl:col-span-12">
          <Skeleton className="h-64 rounded-[var(--a-radius)]" />
          <Skeleton className="h-72 rounded-[var(--a-radius)]" />
        </div>
      ) : (
        !(none && !error) && (
          <section aria-label="Today" data-testid="today" className="grid min-w-0 gap-6 xl:col-span-12">
            <OsProblem error={error} />
            <DayAxis axis={axis} allDay={(plan?.events ?? []).filter((o) => o.allDay)} now={now} endMin={endMin} />
            <div className="grid gap-6 lg:grid-cols-12">
              <Ahead className="lg:col-span-7" plan={plan!} axis={axis} habits={input.habits} today={today} nowMin={nowMin} logged={logged} finish={finish} tick={tick} />
              <Behind className="lg:col-span-5" axis={axis} habits={input.habits} today={today} nowMin={nowMin} />
            </div>
            {plan?.home && (plan.home.warranties > 0 || plan.home.low > 0) && (
              <div className="flex flex-wrap gap-2 text-[13px]">
                {!!plan.home.warranties && (
                  <Link href="/admin/inventory/#soon" className="flex items-center gap-1.5 rounded-full border border-a-line bg-a-panel px-3 py-1.5" data-testid="today-warranties">
                    <ShieldAlert className="size-3.5 text-a-warn" />
                    {plan.home.warranties === 1 ? "A warranty ends soon" : `${plan.home.warranties} warranties end soon`}
                  </Link>
                )}
                {!!plan.home.low && (
                  <Link href="/admin/inventory/#shopping" className="flex items-center gap-1.5 rounded-full border border-a-line bg-a-panel px-3 py-1.5" data-testid="today-low">
                    <ShoppingCart className="size-3.5 text-a-muted" />
                    {plan.home.low} low on stock
                  </Link>
                )}
              </div>
            )}
          </section>
        )
      )}
      {children && <div className="flex min-w-0 flex-col gap-4 xl:col-span-12 [&>*]:m-0">{children}</div>}
    </div>
  );
}

// ── Header ───────────────────────────────────────────────────────────────────

function Header({ className, greeting, capture, now, plan, progress, free, endMin }: { className: string; greeting: string; capture: React.ReactNode; now: Date; plan: TodayPlan | null; progress?: { done: number; total: number }; free: number; endMin: number }) {
  const left = progress ? progress.total - progress.done : 0;
  return (
    <header className={cx("flex min-w-0 flex-col", className)} data-testid="today-head">
      <p className="a-label">{now.toLocaleDateString("en-CA", { weekday: "long", month: "long", day: "numeric" })}</p>
      <h1 className="a-display mt-2">{greeting}.</h1>
      <p className="mt-3 max-w-2xl text-[15.5px] text-a-muted">
        {!plan ? "\u00a0" : progress?.total ? (left ? `${left} of ${progress.total} things left today, ` : "Everything for today is done, ") : "A clear day, "}
        {/* The time already ends in "p.m.", so no second full stop. */}
        {plan && (free > 0 ? `${shortDuration(free)} free before the day ends at ${ampm(endMin)}` : "and the day is full until it ends.")}
      </p>
      {plan?.events && <NextUp events={plan.events} now={now} />}
      {plan && <Figures plan={plan} progress={progress} />}
      <div className="mt-6 [&>*]:m-0">{capture}</div>
    </header>
  );
}

/** A heads-up for the rest of the day, kept current minute by minute. */
function NextUp({ events, now }: { events: Occurrence[]; now: Date }) {
  const n = nextUp(events, now);
  if (!n) return null;
  return (
    <p data-testid="next-up" data-state={n.state} className="mt-3 inline-flex w-fit items-center gap-2 text-[14px] font-medium">
      <span className={cx("size-2 rounded-full", n.state === "now" ? "bg-a-accent" : "bg-a-accent/50")} aria-hidden />
      {n.line}
    </p>
  );
}

/** The day in numbers: plain figures in a row, divided by hairlines. */
function Figures({ plan, progress }: { plan: TodayPlan; progress?: { done: number; total: number } }) {
  const items: { key: string; value: React.ReactNode; label: string; href: string; testid?: string }[] = [];
  if (progress) items.push({ key: "done", value: <ProgressRing done={progress.done} total={progress.total} size={34} className="mr-1" />, label: `${progress.done} of ${progress.total} done`, href: "/admin/tasks/" });
  if (plan.tasks) items.push({ key: "tasks", value: plan.tasks.total, label: plan.tasks.overdue ? `to do · ${plan.tasks.overdue} carried over` : "to do", href: "/admin/tasks/" });
  if (plan.habits && plan.habits.total > 0) items.push({ key: "habits", value: `${plan.habits.done}/${plan.habits.total}`, label: "habits", href: "/admin/habits/" });
  if (plan.focusMin !== undefined) items.push({ key: "focus", value: plan.focusMin ? duration(plan.focusMin) : "0m", label: "focused", href: "/admin/focus/", testid: "today-focus" });
  if (plan.reviews !== undefined) items.push({ key: "reviews", value: plan.reviews, label: plan.reviews === 1 ? "review due" : "reviews due", href: "/admin/learning/", testid: "today-reviews" });
  if (!items.length) return null;
  return (
    <dl className="mt-6 grid grid-cols-2 gap-x-4 gap-y-3 border-y border-a-line py-3 sm:flex sm:flex-wrap">
      {items.map((i) => (
        <Link key={i.key} href={i.href} data-testid={i.testid} className="flex items-center gap-2 hover:text-a-accent sm:border-l sm:border-a-line sm:px-5 sm:first:border-l-0 sm:first:pl-0">
          <dd className="a-serif text-[30px] leading-none tabular-nums">{i.value}</dd>
          <dt className="text-[12.5px] text-a-muted">{i.label}</dt>
        </Link>
      ))}
    </dl>
  );
}

// ── The axis ─────────────────────────────────────────────────────────────────

const LANES = [
  { key: "events", label: "Calendar" },
  { key: "focus", label: "Focus" },
  { key: "tasks", label: "Tasks" },
  { key: "habits", label: "Habits" },
] as const;

/**
 * The day's hours left to right. Everything with a time sits on its lane;
 * a line marks now, the part behind it is shaded, and free stretches ahead
 * are marked on the calendar lane.
 */
function DayAxis({ axis, allDay, now, endMin }: { axis: Axis; allDay: Occurrence[]; now: Date; endMin: number }) {
  const nowMin = minuteOf(now);
  const nowAt = pct(nowMin, axis);
  const hours = Array.from({ length: (axis.end - axis.start) / 60 + 1 }, (_, i) => axis.start + i * 60);
  const gaps = freeGaps(axis.events, nowMin, Math.min(endMin, axis.end), 30);
  const lanes = LANES.filter((l) => l.key === "events" || axis[l.key].length > 0);
  // On a narrow screen the axis scrolls: open it with now in view, a third of the way in.
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = scroller.current;
    if (el && el.scrollWidth > el.clientWidth) el.scrollLeft = 76 + ((el.scrollWidth - 76) * nowAt) / 100 - el.clientWidth / 3;
  }, [nowAt]);
  const doneCount = axis.tasks.filter((t) => t.done).length;
  const counts = [`${axis.events.length} event${axis.events.length === 1 ? "" : "s"}`, axis.focus.length && `${axis.focus.length} focus session${axis.focus.length === 1 ? "" : "s"}`, doneCount && `${doneCount} task${doneCount === 1 ? "" : "s"} done`, axis.habits.length && `${axis.habits.length} habit${axis.habits.length === 1 ? "" : "s"} ticked`].filter(Boolean).join(" · ");
  return (
    <section aria-label="Your day" className="a-card min-w-0 px-6 pt-5 pb-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 className="a-h2">Your day</h2>
        <p className="text-[12.5px] text-a-muted">{counts}</p>
      </div>
      {allDay.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-2 text-[12.5px]" aria-label="All day">
          {allDay.map((o) => (
            <li key={o.key} className="rounded-md border border-a-line px-2 py-0.5">
              <span className="text-a-muted">All day · </span>
              {o.event.title}
            </li>
          ))}
        </ul>
      )}
      <div ref={scroller} className="mt-4 overflow-x-auto">
        <div className="grid min-w-[720px] grid-cols-[76px_minmax(0,1fr)]">
          <span className="sticky left-0 z-20 bg-a-panel" />
          {/* Hours */}
          <div className="relative h-6 text-[11px] text-a-faint tabular-nums" aria-hidden>
            {hours.map((h) => (
              <span key={h} className={cx("absolute -translate-x-1/2", h === axis.start && "translate-x-0", h === axis.end && "-translate-x-full")} style={{ left: `${pct(h, axis)}%` }}>
                {clockOf(h)}
              </span>
            ))}
          </div>
          {lanes.map((lane) => (
            <Lane key={lane.key} label={lane.label} axis={axis} hours={hours} nowAt={nowAt}>
              {lane.key === "events" && (
                <>
                  {gaps.map((g) => (
                    <Free key={g.key} span={g} axis={axis} />
                  ))}
                  {axis.events.map((e) => (
                    <Block key={e.key} span={e} axis={axis} past={e.to <= nowMin} kind="event" />
                  ))}
                </>
              )}
              {lane.key === "focus" && axis.focus.map((f) => <Block key={f.key} span={f} axis={axis} past={!f.live} kind="focus" />)}
              {lane.key === "tasks" && axis.tasks.map((t) => <Pin key={t.key} mark={t} axis={axis} />)}
              {lane.key === "habits" && axis.habits.map((h) => <Pin key={h.key} mark={h} axis={axis} round />)}
            </Lane>
          ))}
          <span />
          {/* Now, labelled under the lanes. */}
          <div className="relative h-6" aria-hidden>
            <span className="absolute top-1 -translate-x-1/2 rounded bg-a-accent px-1.5 text-[11px] font-semibold text-a-on-accent tabular-nums" style={{ left: `${nowAt}%` }}>
              {clockOf(nowMin)}
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}

function Lane({ label, axis, hours, nowAt, children }: { label: string; axis: Axis; hours: number[]; nowAt: number; children: React.ReactNode }) {
  return (
    <>
      <span className="sticky left-0 z-20 flex items-center border-t border-a-line bg-a-panel text-[12px] font-medium text-a-muted">{label}</span>
      <div className="relative h-12 border-t border-a-line">
        {/* Behind you: shaded up to now. */}
        <span className="absolute inset-y-0 left-0 bg-a-sunken" style={{ width: `${nowAt}%` }} aria-hidden />
        {hours.slice(1, -1).map((h) => (
          <span key={h} className="absolute inset-y-0 border-l border-dashed border-a-line" style={{ left: `${pct(h, axis)}%` }} aria-hidden />
        ))}
        <span className="absolute inset-y-0 z-10 w-px bg-a-accent" style={{ left: `${nowAt}%` }} aria-hidden />
        {children}
      </div>
    </>
  );
}

function Block({ span, axis, past, kind }: { span: Span; axis: Axis; past: boolean; kind: "event" | "focus" }) {
  const left = pct(span.from, axis);
  const width = Math.max(0.8, pct(span.to, axis) - left);
  return (
    <div
      className={cx(
        "absolute top-2 bottom-2 overflow-hidden rounded-md px-2 py-1 text-[11.5px] leading-tight",
        kind === "event" ? (past ? "border border-a-line bg-a-panel text-a-muted" : "border border-a-accent/40 bg-a-accent-soft text-a-text") : "bg-[repeating-linear-gradient(135deg,var(--a-line-strong)_0_2px,transparent_2px_6px)] text-a-text",
        span.live && "ring-2 ring-a-accent",
      )}
      style={{ left: `${left}%`, width: `${width}%` }}
      title={`${span.title} · ${clockOf(span.from)}–${clockOf(Math.min(span.to, 1439))}`}
    >
      <p className="truncate font-medium">{span.title}</p>
    </div>
  );
}

function Free({ span, axis }: { span: Span; axis: Axis }) {
  const left = pct(span.from, axis);
  const width = pct(span.to, axis) - left;
  return (
    <div className="absolute top-2 bottom-2 flex items-center justify-center rounded-md border border-dashed border-a-line-strong text-[11px] text-a-faint" style={{ left: `${left}%`, width: `${width}%` }} aria-hidden>
      {width > 6 && <span className="truncate px-1">{shortDuration(span.to - span.from)} free</span>}
    </div>
  );
}

function Pin({ mark, axis, round }: { mark: Mark; axis: Axis; round?: boolean }) {
  return (
    <span
      className={cx("absolute top-1/2 z-[5] size-3 -translate-x-1/2 -translate-y-1/2 border-2", round ? "rounded-full" : "rotate-45 rounded-[2px]", mark.done ? "border-a-text bg-a-text" : mark.overdue ? "border-a-bad bg-a-panel" : "border-a-text bg-a-panel")}
      style={{ left: `${pct(mark.at, axis)}%` }}
      title={`${mark.title} · ${clockOf(mark.at)}${mark.done ? " · done" : ""}`}
    />
  );
}

// ── Ahead ────────────────────────────────────────────────────────────────────

/** What's next, in time order, then everything without a time: the tasks due and habits still to do. */
function Ahead({ className, plan, axis, habits, today, nowMin, logged, finish, tick }: { className: string; plan: TodayPlan; axis: Axis; habits?: { habits: Habit[]; logs: HabitLog[] }; today: string; nowMin: number; logged: (id: string) => number; finish: (t: Task) => void; tick: (h: Habit) => void }) {
  const timedIds = new Set(axis.tasks.map((t) => t.key));
  const upcoming = [
    ...axis.events.filter((e) => e.to > nowMin).map((e) => ({ key: e.key, at: e.from, title: e.title, note: e.from <= nowMin ? `on now · until ${clockOf(e.to)}` : `${clockOf(e.from)}–${clockOf(Math.min(e.to, 1439))}`, kind: "Event" })),
    ...axis.focus.filter((f) => f.live).map((f) => ({ key: f.key, at: f.from, title: f.title, note: "focusing now", kind: "Focus" })),
  ].sort((a, b) => a.at - b.at);
  const tasks = plan.tasks?.list ?? [];
  const left = (habits?.habits ?? []).filter((h) => !isDone(h, daysOf(h.id, habits!.logs), today));
  return (
    <section aria-label="Ahead" className={cx("min-w-0", className)}>
      <h2 className="a-label flex items-center gap-2">
        Ahead <span className="h-px flex-1 bg-a-line" />
      </h2>
      {upcoming.length > 0 && (
        <ol className="mt-3 space-y-1">
          {upcoming.map((u) => (
            <li key={u.key} className="grid grid-cols-[64px_minmax(0,1fr)] items-baseline gap-3 py-1">
              <span className="text-[13px] font-semibold tabular-nums">{u.at <= nowMin ? "Now" : clockOf(u.at)}</span>
              <span className="min-w-0">
                <span className="block truncate text-[14.5px] font-medium">{u.title}</span>
                <span className="block text-[12px] text-a-muted">
                  {u.kind} · {u.note}
                </span>
              </span>
            </li>
          ))}
        </ol>
      )}

      {plan.tasks && (
        <div className="mt-5">
          <p className="flex items-baseline justify-between text-[12.5px] text-a-muted">
            <span>
              <span className="font-semibold text-a-text">Tasks due</span> · {plan.tasks.total} left{plan.tasks.overdue ? `, ${plan.tasks.overdue} carried over` : ""}
            </span>
            <Link href="/admin/tasks/" className="inline-flex items-center gap-1 hover:text-a-text">
              {plan.tasks.total > tasks.length ? `All ${plan.tasks.total}` : "Tasks"} <ArrowRight className="size-3.5" aria-hidden />
            </Link>
          </p>
          {tasks.length === 0 ? (
            <p className="mt-3 flex items-center gap-2 text-[14px] text-a-ok">
              <CheckCircle2 className="size-4" /> Nothing due. Enjoy it.
            </p>
          ) : (
            <ul className="mt-2 divide-y divide-a-line border-y border-a-line">
              {tasks.map((t) => (
                <li key={t.id} className="grid grid-cols-[64px_auto_minmax(0,1fr)_auto] items-center gap-3 py-2.5" data-today-task={t.title}>
                  <span className={cx("text-[12.5px] tabular-nums", t.due_on! < today ? "text-a-bad" : "text-a-muted")}>{timedIds.has(t.id) && t.due_time ? clockOf(toMinutes(t.due_time)) : t.due_on! < today ? "Late" : "Any time"}</span>
                  <button type="button" aria-label={`Complete ${t.title}`} onClick={() => finish(t)} className="relative flex size-[18px] items-center justify-center rounded-[5px] border-[1.5px] border-a-line-strong text-transparent transition-colors hover:border-a-text hover:text-a-text pointer-coarse:after:absolute pointer-coarse:after:-inset-3 pointer-coarse:after:content-['']">
                    <Check className="size-3" strokeWidth={3} />
                  </button>
                  <span className="min-w-0 truncate text-[14.5px]">{t.title}</span>
                  {t.due_on! < today && <span className="text-[12px] text-a-bad">{dueLabel(t.due_on!, t.due_time, today)}</span>}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {left.length > 0 && (
        <div className="mt-5">
          <p className="text-[12.5px] text-a-muted">
            <span className="font-semibold text-a-text">Habits</span> · {left.length} still to do
          </p>
          <ul className="mt-2 flex flex-wrap gap-2">
            {left.map((h) => (
              <li key={h.id}>
                <button type="button" onClick={() => tick(h)} aria-label={h.target > 1 ? `Add one to ${h.name}` : `Mark ${h.name} done`} className="flex items-center gap-2 rounded-full border border-a-line bg-a-panel py-1.5 pr-3.5 pl-2 text-[13.5px] hover:border-a-line-strong">
                  <span className={cx("size-3 rounded-full", COLOR_CLASS[h.color])} aria-hidden />
                  {h.name}
                  {h.target > 1 && (
                    <span className="text-a-muted tabular-nums">
                      {logged(h.id)}/{h.target}
                      {h.unit ? ` ${h.unit}` : ""}
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

// ── Behind ───────────────────────────────────────────────────────────────────

/** What already happened today, newest first: events passed, focus, tasks done, habits ticked. */
function Behind({ className, axis, habits, today, nowMin }: { className: string; axis: Axis; habits?: { habits: Habit[]; logs: HabitLog[] }; today: string; nowMin: number }) {
  const done = (habits?.habits ?? []).filter((h) => isDone(h, daysOf(h.id, habits!.logs), today));
  const habitAt = new Map(axis.habits.map((m) => [m.title, m.at]));
  const log = [
    ...axis.events.filter((e) => e.to <= nowMin).map((e) => ({ key: e.key, at: e.to, title: e.title, kind: "Event", note: `${clockOf(e.from)}–${clockOf(e.to)}` })),
    ...axis.focus.filter((f) => !f.live).map((f) => ({ key: f.key, at: f.to, title: f.title, kind: "Focus", note: duration(f.to - f.from) })),
    ...axis.tasks.filter((t) => t.done).map((t) => ({ key: t.key, at: t.at, title: t.title, kind: "Done", note: "" })),
  ].sort((a, b) => b.at - a.at);
  return (
    <section aria-label="Behind" className={cx("min-w-0", className)}>
      <h2 className="a-label flex items-center gap-2">
        Behind you <span className="h-px flex-1 bg-a-line" />
      </h2>
      {done.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-2" aria-label="Habits done today">
          {done.map((h) => (
            <li key={h.id} role="img" aria-label={`${h.name}: done today`} className="flex items-center gap-2 rounded-full bg-a-sunken py-1.5 pr-3.5 pl-2 text-[13.5px] text-a-muted">
              <span className={cx("flex size-4 items-center justify-center rounded-full text-white", COLOR_CLASS[h.color])} aria-hidden>
                <Check className="size-2.5" strokeWidth={3.5} />
              </span>
              <span className="text-a-text">{h.name}</span>
              {habitAt.has(h.name) && <span className="tabular-nums">{clockOf(habitAt.get(h.name)!)}</span>}
            </li>
          ))}
        </ul>
      )}
      {log.length === 0 && done.length === 0 ? (
        <p className="mt-3 text-[13.5px] text-a-muted">Nothing yet. What you finish today collects here.</p>
      ) : (
        <ol className="mt-3 border-l border-a-line">
          {log.map((l) => (
            <li key={l.key} className="relative grid grid-cols-[52px_minmax(0,1fr)] items-baseline gap-3 py-1.5 pl-4">
              <span className="absolute top-3 -left-[3.5px] size-1.5 rounded-full bg-a-line-strong" aria-hidden />
              <span className="text-[12.5px] text-a-muted tabular-nums">{clockOf(l.at)}</span>
              <span className="min-w-0 truncate text-[13.5px]">
                <span className="text-a-muted">{l.kind} · </span>
                {l.title}
                {l.note && <span className="text-a-muted"> · {l.note}</span>}
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
