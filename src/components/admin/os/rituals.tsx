"use client";
// Today's two rituals. Morning: pick what you'll do and see whether it fits
// the time you really have. Evening: move what's left, write down three good
// things, and set up tomorrow's first thing.
import { CheckCircle2, Clock, Moon, Sunrise } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { expand, type CalEvent, type EventException } from "@/lib/os/calendar";
import { addDaysIso, dueLabel, todayIso } from "@/lib/os/dates";
import { insertRow, listAll, listRows, OsSetupError, updateRow, type Task } from "@/lib/os/db";
import { addTask } from "@/lib/os/task-automation";
import { useRuleNotice } from "./rule-notice";
import { duration } from "@/lib/os/focus";
import { parseQuickAdd } from "@/lib/os/quick-add";
import { DEFAULT_TIMES, estimateOf, fitLine, freeMinutes, moveTo, planCandidates, ritualPhase, wrapUp, type Move, type RitualTimes } from "@/lib/os/rituals";
import { Button, cx, Input } from "../admin-ui";
import { CAPTURED } from "./capture";
import { useCheer } from "./cheer";
import { OsProblem } from "./shared";

const TIMES_KEY = "ritual-times";
const DONE_KEY = "ritual-done";
const ESTIMATES = [15, 30, 45, 60, 90, 120, 180, 240];

type Done = { planned?: string; wrapped?: string };
function readJson<T>(key: string, fallback: T): T {
  try {
    return { ...fallback, ...JSON.parse(localStorage.getItem(key) ?? "{}") };
  } catch {
    return fallback;
  }
}
function writeJson(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

/** The wrap-up and day-end times the person set (or the defaults). */
export const readRitualTimes = (): RitualTimes => readJson(TIMES_KEY, DEFAULT_TIMES);

type Loaded = { tasks: Task[]; events: CalEvent[]; exceptions: EventException[] };

async function load(): Promise<Loaded | null> {
  try {
    const [tasks, events, exceptions] = await Promise.all([listAll("tasks"), listRows("events").catch(() => [] as CalEvent[]), listRows("event_exceptions").catch(() => [] as EventException[])]);
    return { tasks, events, exceptions };
  } catch (e) {
    if (e instanceof OsSetupError) return null; // Tasks isn't set up: no rituals.
    throw e;
  }
}

const changed = () => window.dispatchEvent(new Event(CAPTURED));

export function DayRitual() {
  const [now, setNow] = useState(() => new Date());
  const [data, setData] = useState<Loaded | null | undefined>(undefined);
  const [error, setError] = useState<unknown>(null);
  const [times, setTimes] = useState<RitualTimes>(() => readJson(TIMES_KEY, DEFAULT_TIMES));
  const [done, setDone] = useState<Done>(() => readJson<Done>(DONE_KEY, {}));

  const reload = useCallback(() => {
    load().then(setData, (e) => {
      setError(e);
      setData(null);
    });
  }, []);

  useEffect(() => {
    reload();
    const tick = setInterval(() => setNow(new Date()), 60_000);
    window.addEventListener(CAPTURED, reload);
    return () => {
      clearInterval(tick);
      window.removeEventListener(CAPTURED, reload);
    };
  }, [reload]);

  if (data === undefined) return null;
  if (data === null) return error ? <div className="mb-4"><OsProblem error={error} /></div> : null;

  const today = todayIso();
  // After midnight, the wrap-up is still for the day that just ended.
  const wrapDay = now.getHours() < 4 ? addDaysIso(today, -1) : today;
  const phase = ritualPhase(now, times, { planned: done.planned === today, wrapped: done.wrapped === wrapDay });
  const mark = (patch: Done) => {
    const next = { ...done, ...patch };
    setDone(next);
    writeJson(DONE_KEY, next);
  };
  const saveTimes = (t: RitualTimes) => {
    setTimes(t);
    writeJson(TIMES_KEY, t);
  };

  if (!phase) return null;
  return phase === "plan" ? (
    <PlanCard data={data} today={today} now={now} times={times} onTimes={saveTimes} onDone={() => mark({ planned: today })} onError={setError} error={error} />
  ) : (
    <WrapCard data={data} day={wrapDay} times={times} onTimes={saveTimes} onDone={() => mark({ wrapped: wrapDay })} onError={setError} error={error} />
  );
}

function Frame({ icon: Icon, title, aside, children, testid }: { icon: typeof Moon; title: string; aside?: React.ReactNode; children: React.ReactNode; testid: string }) {
  return (
    <section aria-label={title} data-testid={testid} className="a-fade @container mb-4 rounded-xl border border-a-accent/30 bg-a-panel p-4 shadow-a">
      <div className="mb-2 flex items-center gap-2">
        <Icon className="size-4 text-a-accent" aria-hidden />
        <h2 className="a-h2">{title}</h2>
        <span className="ml-auto flex items-center gap-1">{aside}</span>
      </div>
      {children}
    </section>
  );
}

function TimesEditor({ times, onTimes, show }: { times: RitualTimes; onTimes: (t: RitualTimes) => void; show: "wrap" | "end" | "both" }) {
  const [open, setOpen] = useState(false);
  const fmt = (t: string) => new Date(`2000-01-01T${t}`).toLocaleTimeString("en-CA", { hour: "numeric", minute: "2-digit" });
  return (
    <div className="mt-3 text-[12px] text-a-muted">
      {!open ? (
        <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-1 hover:text-a-text">
          <Clock className="size-3.5" aria-hidden /> Wrap-up at {fmt(times.wrap)} · day ends {fmt(times.dayEnd)} · change
        </button>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          {show !== "end" && (
            <label className="flex items-center gap-1.5">
              Wrap up at
              <Input type="time" className="w-28" value={times.wrap} onChange={(e) => e.target.value && onTimes({ ...times, wrap: e.target.value })} />
            </label>
          )}
          <label className="flex items-center gap-1.5">
            Day ends at
            <Input type="time" className="w-28" value={times.dayEnd} onChange={(e) => e.target.value && onTimes({ ...times, dayEnd: e.target.value })} />
          </label>
          <button type="button" onClick={() => setOpen(false)} className="hover:text-a-text">
            Done
          </button>
        </div>
      )}
    </div>
  );
}

// ── Morning: plan your day ──────────────────────────────────────────────────
function PlanCard({ data, today, now, times, onTimes, onDone, onError, error }: { data: Loaded; today: string; now: Date; times: RitualTimes; onTimes: (t: RitualTimes) => void; onDone: () => void; onError: (e: unknown) => void; error: unknown }) {
  const candidates = planCandidates(data.tasks, today);
  // Only your changes are kept, so tasks that arrive while this is open start out right.
  const [choice, setChoice] = useState<Record<string, boolean>>({});
  const picked = new Set(candidates.filter((c) => choice[c.task.id] ?? c.picked).map((c) => c.task.id));
  const [estimates, setEstimates] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const cheer = useCheer();

  const est = (t: Task) => estimates[t.id] ?? estimateOf(t);
  const events = expand(data.events, data.exceptions, today, today);
  const free = freeMinutes(events, now, today, times.dayEnd);
  const planned = candidates.filter((c) => picked.has(c.task.id)).reduce((sum, c) => sum + est(c.task), 0);
  const fit = fitLine(planned, free, duration);
  const share = free > 0 ? Math.min(1, planned / free) : planned ? 1 : 0;

  const toggle = (id: string) => setChoice((c) => ({ ...c, [id]: !picked.has(id) }));

  const setEstimate = async (t: Task, min: number) => {
    setEstimates((e) => ({ ...e, [t.id]: min }));
    try {
      await updateRow("tasks", t.id, { estimate_min: min });
    } catch (e) {
      onError(e);
    }
  };

  const start = async () => {
    setBusy(true);
    try {
      const tomorrow = addDaysIso(today, 1);
      const writes: Promise<unknown>[] = [];
      for (const { task } of candidates) {
        const isPicked = picked.has(task.id);
        const dueNow = task.due_on !== null && task.due_on <= today;
        // Picked: due today. Not picked but due: moved to tomorrow, so today's list is only what you chose.
        if (isPicked && !dueNow) writes.push(updateRow("tasks", task.id, { due_on: today }));
        else if (!isPicked && dueNow) writes.push(updateRow("tasks", task.id, { due_on: tomorrow }));
      }
      await Promise.all(writes);
      changed();
      cheer({ title: "Your day is set", body: picked.size ? `${picked.size} thing${picked.size === 1 ? "" : "s"} for today. One at a time.` : "A light day. Enjoy the space." });
      onDone();
    } catch (e) {
      onError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Frame
      icon={Sunrise}
      title="Plan your day"
      testid="plan-day"
      aside={
        <button type="button" onClick={onDone} className="rounded px-1.5 py-0.5 text-[12.5px] text-a-muted hover:bg-a-hover hover:text-a-text">
          Skip today
        </button>
      }
    >
      <OsProblem error={error} />
      <p className={cx("text-[13px]", fit.over ? "font-medium text-a-warn" : "text-a-muted")} data-testid="plan-fit" data-over={fit.over || undefined}>
        {fit.line}
      </p>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-a-line" aria-hidden>
        <div className={cx("h-full rounded-full motion-safe:transition-[width] motion-safe:duration-300", fit.over ? "bg-a-warn" : "bg-a-accent")} style={{ width: `${share * 100}%` }} />
      </div>

      {candidates.length === 0 ? (
        <p className="mt-3 text-[13px] text-a-muted">Nothing due or started. Add what matters with the box above, or keep today open.</p>
      ) : (
        <ul className="mt-3 divide-y divide-a-line" aria-label="Pick what you’ll do today">
          {candidates.map(({ task, overdue }) => {
            const on = picked.has(task.id);
            return (
              <li key={task.id} className="flex items-center gap-2.5 py-1.5 text-[13px]" data-plan-task={task.title}>
                <input type="checkbox" checked={on} onChange={() => toggle(task.id)} aria-label={`Do “${task.title}” today`} className="size-4 shrink-0 accent-[var(--a-accent)]" />
                <span className={cx("min-w-0 flex-1 truncate", !on && "text-a-muted")}>{task.title}</span>
                {task.due_on && <span className={cx("shrink-0 text-[12px] tabular-nums", overdue ? "text-a-bad" : "text-a-faint")}>{dueLabel(task.due_on, task.due_time, today)}</span>}
                <select
                  value={est(task)}
                  onChange={(e) => setEstimate(task, Number(e.target.value))}
                  aria-label={`How long “${task.title}” takes`}
                  className="h-7 shrink-0 rounded border border-a-line bg-a-panel px-1 text-[12px] text-a-muted tabular-nums pointer-coarse:h-9"
                >
                  {[...new Set([...ESTIMATES, est(task)])].sort((a, b) => a - b).map((m) => (
                    <option key={m} value={m}>
                      {duration(m)}
                    </option>
                  ))}
                </select>
              </li>
            );
          })}
        </ul>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Button onClick={start} busy={busy}>
          Start my day
        </Button>
        {candidates.some((c) => !picked.has(c.task.id) && c.task.due_on !== null && c.task.due_on <= today) && <span className="text-[12px] text-a-muted">What you leave unticked moves to tomorrow.</span>}
      </div>
      <TimesEditor times={times} onTimes={onTimes} show="both" />
    </Frame>
  );
}

// ── Evening: wrap up ─────────────────────────────────────────────────────────
function WrapCard({ data, day, times, onTimes, onDone, onError, error }: { data: Loaded; day: string; times: RitualTimes; onTimes: (t: RitualTimes) => void; onDone: () => void; onError: (e: unknown) => void; error: unknown }) {
  const { done, left } = wrapUp(data.tasks, day);
  const [moved, setMoved] = useState<Record<string, Move>>({});
  const [good, setGood] = useState(["", "", ""]);
  const [first, setFirst] = useState("");
  const [busy, setBusy] = useState(false);
  const cheer = useCheer();
  const notice = useRuleNotice();
  const still = left.filter((t) => !moved[t.id]);

  const move = async (tasks: Task[], m: Move) => {
    setMoved((x) => ({ ...x, ...Object.fromEntries(tasks.map((t) => [t.id, m])) }));
    try {
      await Promise.all(tasks.map((t) => updateRow("tasks", t.id, { due_on: moveTo(m, day) })));
      changed();
    } catch (e) {
      setMoved((x) => Object.fromEntries(Object.entries(x).filter(([id]) => !tasks.some((t) => t.id === id))));
      onError(e);
    }
  };

  const finish = async () => {
    setBusy(true);
    try {
      const things = good.map((g) => g.trim()).filter(Boolean);
      await Promise.all(things.map((text) => insertRow("good_things", { kind: "good", day, text: text.slice(0, 1000) })));
      if (first.trim()) {
        const p = parseQuickAdd(first, new Date());
        const { ran } = await addTask({ title: p.title.slice(0, 200), due_on: p.due_on ?? addDaysIso(day, 1), due_time: p.due_time, priority: p.priority === 4 ? 2 : p.priority, tags: p.tags });
        notice(ran);
      }
      changed();
      cheer({ title: "Day wrapped", body: first.trim() ? "Tomorrow’s first thing is ready. Rest well." : "Rest well. Tomorrow is a fresh page." });
      onDone();
    } catch (e) {
      onError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Frame
      icon={Moon}
      title="Wrap up your day"
      testid="wrap-day"
      aside={
        <button type="button" onClick={onDone} className="rounded px-1.5 py-0.5 text-[12.5px] text-a-muted hover:bg-a-hover hover:text-a-text">
          Not tonight
        </button>
      }
    >
      <OsProblem error={error} />
      {/* Two columns only when the card itself is wide: in Today's side column it stacks. */}
      <div className="grid gap-4 @xl:grid-cols-2 @xl:gap-5">
        <div className="min-w-0 space-y-3">
          <div>
            <p className="flex items-center gap-1.5 text-[13px] font-medium" data-testid="wrap-done">
              <CheckCircle2 className="size-3.5 text-a-ok" aria-hidden />
              {done.length ? `You finished ${done.length} thing${done.length === 1 ? "" : "s"} today` : "Nothing ticked off today, and that’s okay"}
            </p>
            {done.length > 0 && (
              <ul className="mt-1 space-y-0.5 pl-5 text-[12.5px] text-a-muted">
                {done.slice(0, 6).map((t) => (
                  <li key={t.id} className="truncate line-through decoration-a-faint">
                    {t.title}
                  </li>
                ))}
                {done.length > 6 && <li>and {done.length - 6} more</li>}
              </ul>
            )}
          </div>

          {left.length > 0 && (
            <div>
              <div className="flex items-center gap-2">
                <p className="text-[13px] font-medium">{still.length ? `Still due (${still.length})` : "Everything’s moved on"}</p>
                {still.length > 1 && (
                  <button type="button" onClick={() => move(still, "tomorrow")} className="ml-auto text-[12px] text-a-accent hover:underline">
                    Move all to tomorrow
                  </button>
                )}
              </div>
              <ul className="mt-1 space-y-1" aria-label="Still due">
                {left.map((t) => (
                  <li key={t.id} className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px]" data-wrap-task={t.title}>
                    <span className={cx("min-w-0 flex-1 truncate", moved[t.id] && "text-a-faint")}>{t.title}</span>
                    {moved[t.id] ? (
                      <span className="text-[12px] text-a-muted">{moved[t.id] === "tomorrow" ? "Tomorrow" : moved[t.id] === "next-week" ? "Next week" : "No date"}</span>
                    ) : (
                      <span className="flex gap-1">
                        {(["tomorrow", "next-week", "no-date"] as const).map((m) => (
                          <button key={m} type="button" onClick={() => move([t], m)} className="rounded-full border border-a-line px-2 py-0.5 text-[11.5px] text-a-muted hover:border-a-line-strong hover:text-a-text pointer-coarse:px-3 pointer-coarse:py-1.5">
                            {m === "tomorrow" ? "Tomorrow" : m === "next-week" ? "Next week" : "No date"}
                          </button>
                        ))}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <div className="min-w-0 space-y-3">
          <fieldset>
            <legend className="text-[13px] font-medium">Three good things</legend>
            <div className="mt-1 space-y-1.5">
              {good.map((g, i) => (
                <Input key={i} value={g} onChange={(e) => setGood((xs) => xs.map((x, j) => (j === i ? e.target.value : x)))} placeholder={["Something that went well", "Something you enjoyed", "Something you’re grateful for"][i]} aria-label={`Good thing ${i + 1}`} maxLength={1000} />
              ))}
            </div>
          </fieldset>
          <label className="block">
            <span className="text-[13px] font-medium">First thing tomorrow</span>
            <Input value={first} onChange={(e) => setFirst(e.target.value)} placeholder="One thing to start with" className="mt-1" maxLength={200} />
          </label>
        </div>
      </div>

      <div className="mt-3 flex items-center gap-3">
        <Button onClick={finish} busy={busy}>
          Finish the day
        </Button>
      </div>
      <TimesEditor times={times} onTimes={onTimes} show="wrap" />
    </Frame>
  );
}
