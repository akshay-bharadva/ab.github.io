"use client";

import { Brain, CalendarDays, Check, CheckCircle2, Flame, ListTodo, ShieldAlert, ShoppingCart, Timer } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { hhmm, nextUp, type Occurrence } from "@/lib/os/calendar";
import { addDaysIso, dueLabel, todayIso } from "@/lib/os/dates";
import { listAll, listHabitLogs, listRows, OsSetupError, setHabitLog, updateRow, type Task } from "@/lib/os/db";
import { duration } from "@/lib/os/focus";
import type { HabitLog } from "@/lib/os/habits";
import { allDoneCheer } from "@/lib/os/cheer";
import { dayProgress, todayPlan, type TodayInput } from "@/lib/os/today";
import { cx, Skeleton } from "../admin-ui";
import { useCheer } from "./cheer";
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

function Section({ icon: Icon, title, href, aside, children }: { icon: typeof ListTodo; title: string; href: string; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="mb-1.5 flex items-center gap-1.5 text-[12px] font-medium text-a-muted">
        <Icon className="size-3.5" aria-hidden />
        <Link href={href} className="hover:text-a-text">
          {title}
        </Link>
        {aside && <span className="ml-auto font-normal tabular-nums">{aside}</span>}
      </div>
      {children}
    </div>
  );
}

export function TodayPanel({ version = 0 }: { version?: number }) {
  const [today] = useState(todayIso);
  const [input, setInput] = useState<TodayInput | null>(null);
  const [error, setError] = useState<unknown>(null);
  const cheer = useCheer();

  useEffect(() => {
    load(today).then(setInput, (e) => {
      setError(e);
      setInput({});
    });
  }, [today, version]);

  if (!input) return <Skeleton className="mb-4 h-40 rounded-xl" />;
  const plan = todayPlan(input, today);
  const progress = dayProgress(input, plan, today);
  const none = !plan.tasks && !plan.events && !plan.habits && plan.reviews === undefined && plan.focusMin === undefined;
  if (none && !error) return null; // PersonalOS isn't set up: leave it out.

  const finish = async (task: Task) => {
    if (plan.tasks && plan.tasks.total === 1) cheer({ title: "Today’s list is clear", body: "Everything due is done. Nice." });
    setInput((i) => i && { ...i, tasks: i.tasks?.map((t) => (t.id === task.id ? { ...t, status: "done" } : t)) });
    try {
      await updateRow("tasks", task.id, { status: "done" });
    } catch (e) {
      setInput((i) => i && { ...i, tasks: i.tasks?.map((t) => (t.id === task.id ? task : t)) });
      setError(e);
    }
  };
  const logged = (habitId: string) => input.habits?.logs.find((l: HabitLog) => l.habit_id === habitId && l.day === today)?.value ?? 0;
  const tick = async (habitId: string, target: number) => {
    // Counted habits (8 glasses) go up one at a time; yes/no habits are done in one tap.
    const value = target > 1 ? Math.min(target, logged(habitId) + 1) : target;
    // This panel only loads a week of history, so it cheers the day, not streaks.
    if (value >= target && plan.habits && plan.habits.left.length === 1 && plan.habits.left[0].id === habitId) cheer(allDoneCheer(plan.habits.total));
    try {
      const saved = await setHabitLog(habitId, today, value);
      if (saved) setInput((i) => (i?.habits ? { ...i, habits: { ...i.habits, logs: [...i.habits.logs.filter((l: HabitLog) => !(l.habit_id === habitId && l.day === today)), saved] } } : i));
    } catch (e) {
      setError(e);
    }
  };
  const now = new Date();

  return (
    <section aria-label="Today" className="mb-4 rounded-xl border border-a-line bg-a-panel p-4 shadow-a" data-testid="today">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[15px] font-semibold">
          Your plan
        </h2>
        <span className="flex items-center gap-3">
          {plan.clear && <span className="flex items-center gap-1 text-[12.5px] text-a-ok"><CheckCircle2 className="size-3.5" /> All clear</span>}
          {progress && <Ring done={progress.done} total={progress.total} />}
        </span>
      </div>
      <OsProblem error={error} />
      <div className="grid gap-5 md:grid-cols-[3fr_2fr]">
        {plan.tasks && (
          <Section icon={ListTodo} title="Tasks" href="/admin/tasks/" aside={plan.tasks.total ? `${plan.tasks.total} due${plan.tasks.overdue ? ` · ${plan.tasks.overdue} overdue` : ""}` : undefined}>
            {plan.tasks.list.length === 0 ? (
              <p className="text-[13px] text-a-muted">Nothing due.</p>
            ) : (
              <ul className="space-y-0.5">
                {plan.tasks.list.map((t) => (
                  <li key={t.id} className="flex items-center gap-2 text-[13px]" data-today-task={t.title}>
                    <button type="button" aria-label={`Complete ${t.title}`} onClick={() => finish(t)} className="relative pointer-coarse:after:absolute pointer-coarse:after:-inset-3 pointer-coarse:after:content-[''] flex size-4 shrink-0 items-center justify-center rounded-full border border-a-line-strong text-transparent hover:border-a-accent hover:text-a-accent">
                      <Check className="size-3" />
                    </button>
                    <span className="min-w-0 flex-1 truncate">{t.title}</span>
                    <span className={cx("shrink-0 text-[12px] tabular-nums", t.due_on! < today ? "text-a-bad" : "text-a-muted")}>{dueLabel(t.due_on!, t.due_time, today)}</span>
                  </li>
                ))}
                {plan.tasks.total > plan.tasks.list.length && (
                  <li className="pl-6 text-[12px]">
                    <Link href="/admin/tasks/" className="text-a-muted hover:text-a-text">
                      and {plan.tasks.total - plan.tasks.list.length} more
                    </Link>
                  </li>
                )}
              </ul>
            )}
          </Section>
        )}

        <div className="space-y-4">
          {plan.events && (
            <Section icon={CalendarDays} title="Schedule" href="/admin/calendar/">
              <NextUp events={plan.events} />
              {plan.events.length === 0 ? (
                <p className="text-[13px] text-a-muted">No events.</p>
              ) : (
                <ul className="space-y-0.5 text-[13px]">
                  {plan.events.slice(0, 5).map((o) => (
                    <li key={o.key} className={cx("flex gap-2", o.end && o.end < now && "text-a-faint")}>
                      <span className="w-12 shrink-0 text-a-muted tabular-nums">{o.allDay || !o.start ? "All day" : hhmm(o.start)}</span>
                      <span className="min-w-0 truncate">{o.event.title}</span>
                    </li>
                  ))}
                  {plan.events.length > 5 && <li className="pl-14 text-[12px] text-a-muted">and {plan.events.length - 5} more</li>}
                </ul>
              )}
            </Section>
          )}

          {plan.habits && plan.habits.total > 0 && (
            <Section icon={Flame} title="Habits" href="/admin/habits/" aside={`${plan.habits.done} of ${plan.habits.total} done`}>
              {plan.habits.left.length === 0 ? (
                <p className="text-[13px] text-a-muted">All done for today.</p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {plan.habits.left.map((h) => (
                    <button key={h.id} type="button" onClick={() => tick(h.id, h.target)} aria-label={h.target > 1 ? `Add one to ${h.name}` : `Mark ${h.name} done`} className="inline-flex items-center gap-1.5 rounded-full border border-a-line px-2.5 py-1 text-[12.5px] hover:border-a-line-strong hover:bg-a-hover">
                      <span className={cx("size-2 rounded-full", COLOR_CLASS[h.color])} />
                      {h.name}
                      {h.target > 1 && <span className="text-a-faint tabular-nums">{`${logged(h.id)}/${h.target}${h.unit ? ` ${h.unit}` : ""}`}</span>}
                    </button>
                  ))}
                </div>
              )}
            </Section>
          )}

          {(plan.reviews !== undefined || plan.focusMin !== undefined || plan.home?.warranties || plan.home?.low) && (
            <div className="flex flex-wrap gap-x-5 gap-y-1 text-[13px]">
              {plan.reviews !== undefined && (
                <Link href="/admin/learning/" className="flex items-center gap-1.5 hover:text-a-accent" data-testid="today-reviews">
                  <Brain className="size-3.5 text-a-muted" />
                  {plan.reviews ? `${plan.reviews} review${plan.reviews === 1 ? "" : "s"} due` : "No reviews due"}
                </Link>
              )}
              {plan.focusMin !== undefined && (
                <Link href="/admin/focus/" className="flex items-center gap-1.5 hover:text-a-accent" data-testid="today-focus">
                  <Timer className="size-3.5 text-a-muted" />
                  {plan.focusMin ? `${duration(plan.focusMin)} focused` : "No focus time yet"}
                </Link>
              )}
              {!!plan.home?.warranties && (
                <Link href="/admin/inventory/#soon" className="flex items-center gap-1.5 hover:text-a-accent" data-testid="today-warranties">
                  <ShieldAlert className="size-3.5 text-a-muted" />
                  {plan.home.warranties === 1 ? "A warranty ends soon" : `${plan.home.warranties} warranties end soon`}
                </Link>
              )}
              {!!plan.home?.low && (
                <Link href="/admin/inventory/#shopping" className="flex items-center gap-1.5 hover:text-a-accent" data-testid="today-low">
                  <ShoppingCart className="size-3.5 text-a-muted" />
                  {plan.home.low} low on stock
                </Link>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

/** A heads-up for the rest of the day, kept current minute by minute. */
function NextUp({ events }: { events: Occurrence[] }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(id);
  }, []);
  const n = nextUp(events, now);
  if (!n) return null;
  return (
    <p data-testid="next-up" data-state={n.state} className={cx("mb-1.5 text-[13px] font-medium", n.state === "now" || n.state === "soon" ? "text-a-accent" : "text-a-muted")}>
      {n.line}
    </p>
  );
}

/** How much of today is done: fills as tasks and habits get ticked off. */
function Ring({ done, total }: { done: number; total: number }) {
  const r = 15;
  const c = 2 * Math.PI * r;
  const part = Math.min(1, done / total);
  return (
    <span className="flex items-center gap-2 text-[12.5px] text-a-muted" data-testid="day-ring" role="img" aria-label={`${done} of ${total} done today`}>
      <svg viewBox="0 0 36 36" className="size-9 -rotate-90" aria-hidden>
        <circle cx="18" cy="18" r={r} fill="none" strokeWidth="3.5" className="stroke-a-line" />
        <circle cx="18" cy="18" r={r} fill="none" strokeWidth="3.5" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - part)} className={cx("motion-safe:transition-[stroke-dashoffset] motion-safe:duration-500", part >= 1 ? "stroke-a-ok" : "stroke-a-accent")} />
      </svg>
      <span className="tabular-nums">
        <span className="font-semibold text-a-text">{done}</span>/{total}
      </span>
    </span>
  );
}
