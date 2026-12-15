// Focus timer logic. A session's clock is derived from started_at, so it's
// the same in every tab and after a reload.
import { addDaysIso, isoDay } from "./dates";

export type FocusSession = {
  id: string;
  task_id: string | null;
  kind: "pomodoro" | "deep";
  planned_min: number;
  started_at: string;
  ended_at: string | null;
  note: string;
  created_at: string;
  updated_at: string;
};

export const PRESETS = [
  { kind: "pomodoro" as const, minutes: 25, label: "Pomodoro" },
  { kind: "deep" as const, minutes: 50, label: "Deep work" },
  { kind: "deep" as const, minutes: 90, label: "Long block" },
];
export const BREAK_MIN = 5;

const start = (s: FocusSession) => Date.parse(s.started_at);
export const plannedEnd = (s: FocusSession) => start(s) + s.planned_min * 60_000;

/** Milliseconds left (0 when time is up). */
export const remaining = (s: FocusSession, now = Date.now()) => Math.min(s.planned_min * 60_000, Math.max(0, plannedEnd(s) - now)); // never more than planned, even with a stale "now"

/** Minutes of actual focus: until it ended, or until now while it runs (never past the plan). */
export function focusedMin(s: FocusSession, now = Date.now()): number {
  const end = s.ended_at ? Date.parse(s.ended_at) : Math.min(now, plannedEnd(s));
  return Math.max(0, (end - start(s)) / 60_000);
}

/**
 * A running session whose planned time has passed (say the tab was closed)
 * is finished at its planned end, not "now": time away isn't focus.
 */
export const overdueEnd = (s: FocusSession, now = Date.now()): string | null => (!s.ended_at && now >= plannedEnd(s) ? new Date(plannedEnd(s)).toISOString() : null);

/** "24:59", or "1:05:00" past an hour. */
export function clock(ms: number): string {
  const total = Math.ceil(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const sec = total % 60;
  const mm = h ? String(m).padStart(2, "0") : String(m);
  return `${h ? `${h}:` : ""}${mm}:${String(sec).padStart(2, "0")}`;
}

/** "1 h 25 min", "40 min". */
export function duration(min: number): string {
  const m = Math.round(min);
  if (m < 60) return `${m} min`;
  return m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m / 60} h`;
}

/** Minutes per day for the 7 days ending `today`, oldest first; a session counts on the day it started. */
export function lastSevenDays(sessions: FocusSession[], today: string, now = Date.now()): { day: string; minutes: number }[] {
  const days = Array.from({ length: 7 }, (_, i) => addDaysIso(today, i - 6));
  const by = new Map(days.map((d) => [d, 0]));
  for (const s of sessions) {
    const day = isoDay(new Date(s.started_at));
    if (by.has(day)) by.set(day, by.get(day)! + focusedMin(s, now));
  }
  return days.map((day) => ({ day, minutes: by.get(day)! }));
}

/** Minutes per task (null = no task) over the given sessions, largest first. */
export function byTask(sessions: FocusSession[], now = Date.now()): { task_id: string | null; minutes: number; count: number }[] {
  const by = new Map<string | null, { minutes: number; count: number }>();
  for (const s of sessions) {
    const cur = by.get(s.task_id) ?? { minutes: 0, count: 0 };
    by.set(s.task_id, { minutes: cur.minutes + focusedMin(s, now), count: cur.count + 1 });
  }
  return [...by].map(([task_id, v]) => ({ task_id, ...v })).sort((a, b) => b.minutes - a.minutes);
}

/** Consecutive days, ending today or yesterday, with at least one session. */
export function dayStreak(sessions: FocusSession[], today: string): number {
  const days = new Set(sessions.map((s) => isoDay(new Date(s.started_at))));
  let day = days.has(today) ? today : addDaysIso(today, -1);
  let n = 0;
  while (days.has(day)) {
    n++;
    day = addDaysIso(day, -1);
  }
  return n;
}

/** Daily focus goals to choose from, in minutes. */
export const GOALS = [30, 60, 90, 120, 180, 240];

/**
 * What a finished session adds up to: how today stands against the goal,
 * whether this one reached it, and the run of focus days when it's grown.
 * `todayMin` includes the session just finished (`justMin`).
 */
export function sessionWrap(todayMin: number, justMin: number, goal: number, streak: { before: number; after: number }): { lines: string[]; goalHit: boolean } {
  const goalHit = todayMin >= goal && todayMin - justMin < goal;
  const lines = [goalHit ? `That’s your ${duration(goal)} for today. Well done.` : todayMin < goal ? `${duration(todayMin)} today, ${duration(goal - todayMin)} to your goal.` : `${duration(todayMin)} today, past your goal.`];
  if (streak.after > streak.before && streak.after >= 2) lines.push(`${streak.after} days of focus in a row.`);
  return { lines, goalHit };
}
