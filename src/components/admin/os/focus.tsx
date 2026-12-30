"use client";

import { Check, Coffee, Flame, Play, Plus, Square, Timer, Trash2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { isoDay, todayIso } from "@/lib/os/dates";
import { deleteRow, insertRow, listAll, listRows, updateRow, type Task } from "@/lib/os/db";
import { changeTask } from "@/lib/os/task-automation";
import { useRuleNotice } from "./rule-notice";
import { BREAK_MIN, byTask, clock, dayStreak, duration, focusedMin, GOALS, lastSevenDays, overdueEnd, plannedEnd, PRESETS, remaining, sessionWrap, type FocusSession } from "@/lib/os/focus";
import { isOpen } from "@/lib/os/tasks";
import { Shell } from "../admin-shell";
import { Button, cx, Field, IconButton, Input, PageHead, Select, Skeleton } from "../admin-ui";
import { GateNotice } from "../screens";
import { useToast } from "../toast";
import { useAdminGate } from "../use-admin-gate";
import { Burst, ProgressRing } from "./cheer";
import { OsProblem } from "./shared";

const hhmm = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

/** A short two-note chime; silent if the browser blocks audio. */
function chime() {
  try {
    const ctx = new AudioContext();
    [660, 880].forEach((f, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = f;
      gain.gain.setValueAtTime(0.0001, ctx.currentTime + i * 0.25);
      gain.gain.exponentialRampToValueAtTime(0.2, ctx.currentTime + i * 0.25 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.25 + 0.6);
      osc.connect(gain).connect(ctx.destination);
      osc.start(ctx.currentTime + i * 0.25);
      osc.stop(ctx.currentTime + i * 0.25 + 0.65);
    });
    setTimeout(() => ctx.close(), 1500);
  } catch {
    /* no audio: the screen still shows it */
  }
}

export function FocusScreen() {
  const { screen, error: gateError } = useAdminGate(["ready"]);
  const { toast } = useToast();
  const notice = useRuleNotice();
  const [sessions, setSessions] = useState<FocusSession[] | null>(null);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [error, setError] = useState<unknown>(null);
  const [now, setNow] = useState(() => Date.now());
  const [taskId, setTaskId] = useState("");
  const [minutes, setMinutes] = useState(25);
  const [note, setNote] = useState("");
  // The daily goal lives on this device: it's a preference, not a record.
  const [goal, setGoalState] = useState(() => (typeof localStorage === "undefined" ? 60 : Number(localStorage.getItem("focus-goal")) || 60));
  const setGoal = (m: number) => {
    localStorage.setItem("focus-goal", String(m));
    setGoalState(m);
  };
  const [finished, setFinished] = useState<{ session: FocusSession; away: boolean } | null>(null);
  const [breakUntil, setBreakUntil] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const ending = useRef<string | null>(null);

  const running = sessions?.find((s) => !s.ended_at) ?? null;

  /** Ends a session at `at` (ISO) and shows the summary. */
  const finish = useCallback(async (s: FocusSession, at: string, away: boolean, withNote?: string) => {
    if (ending.current === s.id) return;
    ending.current = s.id;
    try {
      const saved = (await updateRow("focus_sessions", s.id, { ended_at: at, ...(withNote !== undefined ? { note: withNote.trim() } : {}) })) as FocusSession;
      setSessions((xs) => xs?.map((x) => (x.id === s.id ? saved : x)) ?? null);
      setFinished({ session: saved, away });
      setNote(""); // the next session starts with a clean note
      if (!away) chime();
    } catch (e) {
      setError(e);
    } finally {
      ending.current = null;
    }
  }, []);

  useEffect(() => {
    if (screen !== "ready") return;
    Promise.all([listRows("focus_sessions"), listAll("tasks")]).then(([s, t]) => {
      setSessions(s.sort((a, b) => b.started_at.localeCompare(a.started_at)));
      setTasks(t);
      const live = s.find((x) => !x.ended_at);
      if (live) {
        setNote(live.note);
        setTaskId(live.task_id ?? "");
        // Closed the tab mid-session? It ended at its planned time.
        const end = overdueEnd(live);
        if (end) finish(live, end, true);
      }
    }, setError);
  }, [screen, finish]);

  // Read by the ticking interval, so it always sees the current session and note.
  const latest = useRef({ running, note, breakUntil });
  useEffect(() => {
    latest.current = { running, note, breakUntil };
  });

  // One clock tick a second: redraw, end a session whose time is up, end a break.
  useEffect(() => {
    const id = setInterval(() => {
      const t = Date.now();
      setNow(t);
      const cur = latest.current;
      if (cur.running && remaining(cur.running, t) === 0) finish(cur.running, new Date(plannedEnd(cur.running)).toISOString(), false, cur.note);
      if (cur.breakUntil && t >= cur.breakUntil) {
        setBreakUntil(null);
        chime();
      }
    }, 1000);
    return () => clearInterval(id);
  }, [finish]);

  const breakLeft = breakUntil ? Math.max(0, breakUntil - now) : 0;

  // The note is saved to the running session as you type, so a reload keeps it.
  const runningId = running?.id;
  const savedNote = running?.note;
  useEffect(() => {
    if (!runningId || note.trim() === (savedNote ?? "")) return;
    const t = setTimeout(async () => {
      try {
        const saved = (await updateRow("focus_sessions", runningId, { note: note.trim() })) as FocusSession;
        setSessions((xs) => xs?.map((x) => (x.id === saved.id && !x.ended_at ? saved : x)) ?? null);
      } catch (e) {
        setError(e);
      }
    }, 800);
    return () => clearTimeout(t);
  }, [note, runningId, savedNote]);

  // The tab title shows the clock, so it's visible from other tabs.
  useEffect(() => {
    const before = document.title;
    if (running) document.title = `${clock(remaining(running, now))} · Focus`;
    else if (breakUntil) document.title = `Break ${clock(breakLeft)}`;
    return () => {
      document.title = before;
    };
  }, [running, now, breakUntil, breakLeft]);

  const today = isoDay(new Date(now));
  const ended = useMemo(() => (sessions ?? []).filter((s) => s.ended_at), [sessions]);
  const week = useMemo(() => lastSevenDays(sessions ?? [], today, now), [sessions, today, now]);
  const weekSessions = useMemo(() => (sessions ?? []).filter((s) => isoDay(new Date(s.started_at)) >= week[0].day), [sessions, week]);
  const taskTitle = (id: string | null) => (id ? (tasks.find((t) => t.id === id)?.title ?? "A deleted task") : "No task");

  if (screen !== "ready") return <GateNotice screen={screen} error={gateError} />;

  const start = async () => {
    setBusy(true);
    setFinished(null);
    setBreakUntil(null);
    try {
      const preset = PRESETS.find((p) => p.minutes === minutes);
      // The start time comes from this device, so the countdown starts at exactly the planned length.
      const created = (await insertRow("focus_sessions", { task_id: taskId || null, kind: preset?.kind ?? (minutes <= 30 ? "pomodoro" : "deep"), planned_min: minutes, started_at: new Date().toISOString(), note: note.trim() })) as FocusSession;
      setSessions((xs) => [created, ...(xs ?? [])]);
    } catch (e) {
      setError(e);
    }
    setBusy(false);
  };

  const stop = async (s: FocusSession) => {
    // Under a minute isn't a session: cancel it.
    if (focusedMin(s) < 1) {
      try {
        await deleteRow("focus_sessions", s.id);
        setSessions((xs) => xs?.filter((x) => x.id !== s.id) ?? null);
        toast({ tone: "info", title: "Cancelled", body: "Sessions under a minute aren’t kept." });
      } catch (e) {
        setError(e);
      }
      return;
    }
    await finish(s, new Date().toISOString(), true, note);
  };

  const total = (sessions ?? []).find((s) => s.id === finished?.session.id);
  const todayMin = week.at(-1)!.minutes;
  const wrap = total ? sessionWrap(todayMin, focusedMin(total), goal, { before: dayStreak(ended.filter((s) => s.id !== total.id), today), after: dayStreak(ended, today) }) : null;
  const doneTask = total?.task_id ? tasks.find((t) => t.id === total.task_id && isOpen(t)) : undefined;
  const maxDay = Math.max(60, ...week.map((d) => d.minutes));
  const weekTotal = week.reduce((s, d) => s + d.minutes, 0);

  return (
    <Shell title="Focus" crumbs={[{ label: "Plan" }]} wide>
      <PageHead
        title="Focus"
        lede="One thing at a time, on a timer. It keeps running if you close the tab."
      />
      <OsProblem error={error} />

      {!sessions ? (
        <Skeleton className="h-72 rounded-xl" />
      ) : (
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
          <section aria-label="Timer" className="a-card grid gap-3 p-3 md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]" data-state={running ? "running" : breakUntil ? "break" : finished ? "finished" : "idle"}>
            <Dial
              label={running ? taskTitle(running.task_id) : breakUntil ? "Break" : "Ready when you are"}
              time={running ? clock(remaining(running, now)) : breakUntil ? clock(breakLeft) : `${minutes}:00`}
              progress={running ? Math.min(1, focusedMin(running, now) / running.planned_min) : 0}
              live={Boolean(running)}
            />
            <div className="flex min-w-0 flex-col justify-center p-3 md:p-5">
            {running ? (
              <div className="flex flex-col items-center gap-4 text-center">
                <p className="text-[12.5px] text-a-muted">
                  Started {hhmm(running.started_at)} · ends {hhmm(new Date(plannedEnd(running)).toISOString())}
                </p>
                <Input id="focus-note" aria-label="What are you working on?" placeholder="What are you working on?" className="max-w-sm" value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} />
                <div className="flex gap-2">
                  <Button variant="secondary" icon={<Plus className="size-3.5" />} disabled={running.planned_min >= 235} reason="A session tops out at 4 hours" onClick={async () => {
                    try {
                      const saved = (await updateRow("focus_sessions", running.id, { planned_min: running.planned_min + 5 })) as FocusSession;
                      setSessions((xs) => xs?.map((x) => (x.id === saved.id ? saved : x)) ?? null);
                    } catch (e) {
                      setError(e);
                    }
                  }}>
                    5 min
                  </Button>
                  <Button variant="danger" icon={<Square className="size-3.5" />} onClick={() => stop(running)}>
                    Stop
                  </Button>
                </div>
              </div>
            ) : breakUntil ? (
              <div className="flex flex-col items-center gap-4 text-center">
                <Coffee className="size-6 text-a-faint" />
                <p className="text-[13px] text-a-muted">Stand up, look away from the screen, drink some water.</p>
                <Button variant="secondary" onClick={() => setBreakUntil(null)}>
                  Skip the break
                </Button>
              </div>
            ) : (
              <div className="mx-auto max-w-md space-y-5">
                {finished && total && (
                  <div className="rounded-lg bg-a-ok-soft px-4 py-3 text-[13px]" role="status" data-testid="finished">
                    <p className="relative font-medium text-a-ok">
                      {duration(focusedMin(total))} of focus{total.task_id ? ` on ${taskTitle(total.task_id)}` : ""}.
                      {wrap?.goalHit && <Burst className="text-a-ok" />}
                    </p>
                    {wrap?.lines.map((l) => (
                      <p key={l} className="mt-0.5 text-a-muted" data-testid="focus-wrap">
                        {l}
                      </p>
                    ))}
                    {finished.away && overdueEnd({ ...total, ended_at: null }) && <p className="mt-0.5 text-a-muted">It ended at {hhmm(total.ended_at!)} while you were away.</p>}
                    <div className="mt-2 flex flex-wrap gap-2">
                      <Button size="sm" variant="secondary" icon={<Coffee className="size-3.5" />} onClick={() => setBreakUntil(Date.now() + BREAK_MIN * 60_000)}>
                        Take a {BREAK_MIN}-minute break
                      </Button>
                      {doneTask && (
                        <Button
                          size="sm"
                          variant="secondary"
                          icon={<Check className="size-3.5" />}
                          onClick={async () => {
                            try {
                              const { task: saved, ran } = await changeTask(doneTask, { status: "done" });
                              setTasks((ts) => [...(ran?.made ?? []), ...ts.map((t) => (t.id === saved.id ? saved : t))]);
                              notice(ran, (back, removed) => setTasks((ts) => ts.filter((t) => !removed.includes(t.id)).map((t) => (t.id === back.id ? back : t))));
                              setTaskId("");
                              toast({ tone: "ok", title: `Completed “${saved.title}”` });
                            } catch (e) {
                              setError(e);
                            }
                          }}
                        >
                          Mark the task done
                        </Button>
                      )}
                    </div>
                  </div>
                )}
                <Field id="focus-task" label="Work on">
                  <Select id="focus-task" value={taskId} onChange={(e) => setTaskId(e.target.value)}>
                    <option value="">No particular task</option>
                    {tasks.filter(isOpen).map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title}
                      </option>
                    ))}
                  </Select>
                </Field>
                <div role="radiogroup" aria-label="Length" className="grid grid-cols-3 gap-2">
                  {PRESETS.map((p) => (
                    <button
                      key={p.minutes}
                      type="button"
                      role="radio"
                      aria-checked={minutes === p.minutes}
                      onClick={() => setMinutes(p.minutes)}
                      className="rounded-2xl border border-a-line min-w-0 px-2.5 py-3 sm:px-3 text-left hover:bg-a-hover aria-checked:border-a-text aria-checked:bg-a-panel"
                    >
                      <span className="a-serif block text-[26px] leading-none whitespace-nowrap tabular-nums">
                        {p.minutes}<span className="ml-1 font-sans text-[13px] text-a-muted">min</span>
                      </span>
                      <span className="block text-[12px] text-a-muted">{p.label}</span>
                    </button>
                  ))}
                </div>
                <div className="flex items-end gap-3">
                  <Field id="focus-minutes" label="Or minutes">
                    <Input id="focus-minutes" type="number" min={1} max={240} className="w-24" value={minutes} onChange={(e) => setMinutes(Math.min(240, Math.max(1, Number(e.target.value) || 1)))} />
                  </Field>
                  <Button className="ml-auto" icon={<Play className="size-3.5" />} busy={busy} onClick={start}>
                    Start {minutes} min
                  </Button>
                </div>
              </div>
            )}
            </div>
          </section>

          <aside className="space-y-4">
            <section aria-label="Today" className="flex items-center gap-4 a-card p-4 shadow-a">
              <ProgressRing done={todayMin} total={goal} size={52} label={`${todayMin} of ${goal} minutes today`} text={`${Math.min(100, Math.round((todayMin / goal) * 100))}%`} />
              <div className="min-w-0 flex-1">
                <p className="text-[13.5px] font-semibold" data-testid="focus-today">
                  {todayMin >= goal ? "Today’s goal is done" : `${duration(todayMin)} of ${duration(goal)} today`}
                </p>
                <label className="mt-0.5 flex items-center gap-1.5 text-[12px] text-a-muted">
                  Daily goal
                  <select aria-label="Daily focus goal" value={goal} onChange={(e) => setGoal(Number(e.target.value))} className="rounded border border-a-line bg-a-panel px-1 py-0.5 text-[12px] text-a-text">
                    {GOALS.map((g) => (
                      <option key={g} value={g}>
                        {duration(g)}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </section>
            <section aria-label="This week" className="a-card p-4 shadow-a">
              <div className="flex items-baseline justify-between">
                <h2 className="a-title">Minutes of focus, last 7 days</h2>
                <span className="flex items-center gap-1 text-[12px] text-a-muted" title="Days in a row with a session">
                  <Flame className={cx("size-3.5", dayStreak(ended, today) > 0 && "text-orange-500")} />
                  {dayStreak(ended, today)} day{dayStreak(ended, today) === 1 ? "" : "s"}
                </span>
              </div>
              <p className="a-figure mt-1" data-testid="week-total">
                {duration(weekTotal)}
              </p>
              <ol className="mt-3 flex h-28 items-end gap-[2px] border-b border-a-line" aria-label="Minutes per day">
                {week.map((d) => {
                  const label = new Date(`${d.day}T00:00`).toLocaleDateString("en-GB", { weekday: "short" });
                  return (
                    <li key={d.day} className="group relative flex h-full flex-1 flex-col justify-end" aria-label={`${label}: ${duration(d.minutes)}`}>
                      <span className="pointer-events-none absolute -top-6 left-1/2 z-10 hidden -translate-x-1/2 rounded bg-a-text px-1.5 py-0.5 text-[11px] whitespace-nowrap text-a-panel group-hover:block">
                        {label} · {duration(d.minutes)}
                      </span>
                      <span className={cx("mx-auto w-full max-w-7 rounded-t-[4px]", d.day === today ? "bg-a-accent" : "bg-a-accent/45")} style={{ height: d.minutes ? `max(3px, ${(d.minutes / maxDay) * 100}%)` : 0 }} />
                    </li>
                  );
                })}
              </ol>
              <ol className="mt-1 flex gap-[2px]" aria-hidden>
                {week.map((d) => (
                  <li key={d.day} className={cx("flex-1 text-center text-[10.5px]", d.day === today ? "font-semibold text-a-text" : "text-a-faint")}>
                    {new Date(`${d.day}T00:00`).toLocaleDateString("en-GB", { weekday: "narrow" })}
                  </li>
                ))}
              </ol>
              {weekSessions.length > 0 && (
                <ul className="mt-4 space-y-1.5 border-t border-a-line pt-3" aria-label="By task">
                  {byTask(weekSessions, now)
                    .slice(0, 5)
                    .map((r) => (
                      <li key={r.task_id ?? "none"} className="flex justify-between gap-3 text-[12.5px]">
                        <span className={cx("truncate", !r.task_id && "text-a-muted")}>{taskTitle(r.task_id)}</span>
                        <span className="shrink-0 text-a-muted tabular-nums">{duration(r.minutes)}</span>
                      </li>
                    ))}
                </ul>
              )}
            </section>

            <section aria-label="Recent sessions" className="a-card shadow-a">
              <h2 className="border-b border-a-line px-4 py-2.5 a-title">Recent sessions</h2>
              {ended.length === 0 ? (
                <p className="flex items-center gap-2 px-4 py-6 text-[13px] text-a-muted">
                  <Timer className="size-4" /> Your finished sessions show here.
                </p>
              ) : (
                <ul className="divide-y divide-a-line">
                  {ended.slice(0, 8).map((s) => (
                    <RecentSession
                      key={s.id}
                      s={s}
                      title={taskTitle(s.task_id)}
                      onDelete={async () => {
                        try {
                          await deleteRow("focus_sessions", s.id);
                          setSessions((xs) => xs?.filter((x) => x.id !== s.id) ?? null);
                        } catch (e) {
                          setError(e);
                        }
                      }}
                    />
                  ))}
                </ul>
              )}
            </section>
          </aside>
        </div>
      )}
    </Shell>
  );
}

function RecentSession({ s, title, onDelete }: { s: FocusSession; title: string; onDelete: () => void }) {
  const [confirm, setConfirm] = useState(false);
  const day = isoDay(new Date(s.started_at));
  return (
    <li className="flex items-start gap-3 px-4 py-2" data-session={title}>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] font-medium">{title}</span>
        <span className="block text-[12px] text-a-muted tabular-nums">
          {day === todayIso() ? "Today" : new Date(`${day}T00:00`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })} · {hhmm(s.started_at)}–{hhmm(s.ended_at!)} · {duration(focusedMin(s))}
        </span>
        {s.note && <span className="mt-0.5 block text-[12px] text-a-faint">{s.note}</span>}
      </span>
      {confirm ? (
        <Button size="sm" variant="danger" onClick={onDelete}>
          Delete
        </Button>
      ) : (
        <IconButton label={`Delete session ${hhmm(s.started_at)}`} onClick={() => setConfirm(true)}>
          <Trash2 className="size-3.5" />
        </IconButton>
      )}
    </li>
  );
}

/** The timer: the time in large serif numerals inside a ring that fills as the session runs. */
function Dial({ label, time, progress, live }: { label: string; time: string; progress: number; live: boolean }) {
  const r = 120;
  const c = 2 * Math.PI * r;
  return (
    <div className="flex min-h-80 flex-col items-center justify-center rounded-[calc(var(--a-radius)-6px)] bg-a-sunken p-4 sm:p-6">
      <div className="relative aspect-square w-full max-w-64">
        <svg viewBox="0 0 280 280" className="size-full -rotate-90" aria-hidden>
          <circle cx="140" cy="140" r={r} fill="none" stroke="var(--a-line)" strokeWidth="6" />
          <circle cx="140" cy="140" r={r} fill="none" stroke="var(--a-accent)" strokeWidth="6" strokeLinecap="round" strokeDasharray={`${progress * c} ${c}`} className="transition-[stroke-dasharray] duration-1000 ease-linear" />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <p className="line-clamp-2 max-w-40 shrink-0 text-[12.5px] font-medium text-a-muted">{label}</p>
          <p className="a-serif mt-1 shrink-0 text-[68px] leading-none tabular-nums" role="timer" aria-live="off" data-testid={live ? "clock" : undefined}>
            {time}
          </p>
        </div>
      </div>
    </div>
  );
}
