// Habit streaks and history. Days are "YYYY-MM-DD" in the owner's time zone;
// weeks start on Monday.
import { addDaysIso, daysBetween } from "./dates";

export type Habit = {
  id: string;
  name: string;
  color: string;
  cadence: "daily" | "weekly";
  times_per_week: number;
  target: number;
  unit: string;
  sort_order: number;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
};
export type HabitLog = { id: string; habit_id: string; day: string; value: number; created_at: string; updated_at: string };

/** Day → logged value, for one habit. */
export type Days = Map<string, number>;

export function daysOf(habitId: string, logs: HabitLog[]): Days {
  return new Map(logs.filter((l) => l.habit_id === habitId).map((l) => [l.day, l.value]));
}

export const isDone = (h: Habit, days: Days, day: string) => (days.get(day) ?? 0) >= h.target;

/** Monday of the week containing `day`. */
export function weekStart(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  const dow = (new Date(y, m - 1, d).getDay() + 6) % 7; // Monday = 0
  return addDaysIso(day, -dow);
}

/** Days done in the week starting `monday`, counting only up to `upTo`. */
function doneInWeek(h: Habit, days: Days, monday: string, upTo: string): number {
  let n = 0;
  for (let i = 0; i < 7; i++) {
    const day = addDaysIso(monday, i);
    if (day > upTo) break;
    if (isDone(h, days, day)) n++;
  }
  return n;
}

const weekMet = (h: Habit, days: Days, monday: string, upTo: string) => doneInWeek(h, days, monday, upTo) >= h.times_per_week;

export type Streak = { current: number; best: number; unit: "day" | "week" };

/**
 * Current streak stays alive while today (or this week) is still open: if
 * you haven't done it yet today, yesterday's run still counts.
 */
export function streak(h: Habit, days: Days, today: string): Streak {
  const first = [...days.keys()].sort()[0];
  if (h.cadence === "daily") {
    let current = 0;
    for (let day = isDone(h, days, today) ? today : addDaysIso(today, -1); isDone(h, days, day); day = addDaysIso(day, -1)) current++;
    let best = 0;
    let run = 0;
    if (first) for (let day = first; day <= today; day = addDaysIso(day, 1)) best = Math.max(best, (run = isDone(h, days, day) ? run + 1 : 0));
    return { current, best, unit: "day" };
  }
  const thisWeek = weekStart(today);
  let current = 0;
  for (let w = weekMet(h, days, thisWeek, today) ? thisWeek : addDaysIso(thisWeek, -7); weekMet(h, days, w, today); w = addDaysIso(w, -7)) current++;
  let best = 0;
  let run = 0;
  if (first) for (let w = weekStart(first); w <= thisWeek; w = addDaysIso(w, 7)) best = Math.max(best, (run = weekMet(h, days, w, today) ? run + 1 : 0));
  return { current, best, unit: "week" };
}

/** Share of recent days (daily: last 30) or finished weeks (weekly: last 8) that were met, since the habit began. */
export function successRate(h: Habit, days: Days, today: string): number {
  const created = h.created_at.slice(0, 10);
  const firstLog = [...days.keys()].sort()[0];
  const start = firstLog && firstLog < created ? firstLog : created;
  if (h.cadence === "daily") {
    const span = Math.min(30, daysBetween(start, today) + 1);
    let n = 0;
    for (let i = 0; i < span; i++) if (isDone(h, days, addDaysIso(today, -i))) n++;
    return span > 0 ? n / span : 0;
  }
  const thisWeek = weekStart(today);
  let weeks = 0;
  let met = 0;
  for (let w = addDaysIso(thisWeek, -7); weeks < 8 && w >= weekStart(start); w = addDaysIso(w, -7)) {
    weeks++;
    if (weekMet(h, days, w, today)) met++;
  }
  return weeks ? met / weeks : 0;
}

/** For weekly habits: days done this week so far. */
export const thisWeekCount = (h: Habit, days: Days, today: string) => doneInWeek(h, days, weekStart(today), today);

/** Still to do today? Daily: not done today. Weekly: this week's target not met yet. */
export function dueToday(h: Habit, days: Days, today: string): boolean {
  return h.cadence === "daily" ? !isDone(h, days, today) : !weekMet(h, days, weekStart(today), today) && !isDone(h, days, today);
}

export type Cell = { day: string; level: 0 | 1 | 2 | 3 | 4; value: number; future: boolean };

/** Columns of weeks (Monday first), oldest left, ending with this week. */
export function heatmap(h: Habit, days: Days, today: string, weeks = 26): Cell[][] {
  const thisWeek = weekStart(today);
  const cols: Cell[][] = [];
  for (let c = weeks - 1; c >= 0; c--) {
    const monday = addDaysIso(thisWeek, -7 * c);
    cols.push(
      Array.from({ length: 7 }, (_, i) => {
        const day = addDaysIso(monday, i);
        const value = days.get(day) ?? 0;
        const ratio = Math.min(1, value / h.target);
        const level = (value === 0 ? 0 : ratio >= 1 ? 4 : ratio >= 0.66 ? 3 : ratio >= 0.33 ? 2 : 1) as Cell["level"];
        return { day, level, value, future: day > today };
      }),
    );
  }
  return cols;
}

export const streakLabel = (s: Streak) => `${s.current} ${s.unit}${s.current === 1 ? "" : "s"}`;
