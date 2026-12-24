// "Your year in days": one square per day of the calendar year, coloured by
// that day's check-in mood or by how much got done. Weeks run Monday to
// Sunday, as columns. Pure and deterministic, so it's easy to test.
import { addDaysIso, isoDay } from "./dates";
import type { Task } from "./db";
import type { FocusSession } from "./focus";
import type { Habit, HabitLog } from "./habits";
import type { Checkin } from "./mind";
import type { GoodThing } from "./self";

export type YearInput = { checkins?: Checkin[]; tasks?: Task[]; habits?: Habit[]; logs?: HabitLog[]; focus?: FocusSession[]; good?: GoodThing[] };
export type YearCell = { day: string; future: boolean; mood: number | null; done: number; level: 0 | 1 | 2 | 3 | 4 };
export type YearGrid = {
  year: number;
  /** Monday-first columns of 7; days outside the year are null. */
  weeks: (YearCell | null)[][];
  /** The column each month starts in, for labels. */
  months: { label: string; week: number }[];
  daysSoFar: number;
  moodDays: number;
  activeDays: number;
  /** The longest run of days with something done, this year. */
  bestRun: number;
};

const localDay = (ts: string) => isoDay(new Date(ts));
const bump = (m: Map<string, number>, day: string, by = 1) => m.set(day, (m.get(day) ?? 0) + by);

/** 0 nothing, then 1–2, 3–4, 5–7, 8 or more things done. */
export const doneLevel = (n: number): YearCell["level"] => (n <= 0 ? 0 : n <= 2 ? 1 : n <= 4 ? 2 : n <= 7 ? 3 : 4);

export function yearGrid(year: number, today: string, input: YearInput): YearGrid {
  const first = `${year}-01-01`;
  const last = `${year}-12-31`;
  const inYear = (d: string) => d >= first && d <= last;

  const mood = new Map<string, number>();
  for (const c of input.checkins ?? []) if (inYear(c.day)) mood.set(c.day, c.mood);

  const done = new Map<string, number>();
  for (const day of mood.keys()) bump(done, day);
  for (const t of input.tasks ?? []) if (t.status === "done" && t.completed_at) bump(done, localDay(t.completed_at));
  const target = new Map((input.habits ?? []).map((h) => [h.id, h.target]));
  for (const l of input.logs ?? []) if (l.value >= (target.get(l.habit_id) ?? 1)) bump(done, l.day);
  for (const f of input.focus ?? []) if (f.ended_at) bump(done, localDay(f.started_at));
  for (const g of input.good ?? []) bump(done, g.day);

  // Pad the first week back to its Monday.
  const [y, m, d] = first.split("-").map(Number);
  const lead = (new Date(y, m - 1, d).getDay() + 6) % 7;
  const weeks: (YearCell | null)[][] = [];
  const months: YearGrid["months"] = [];
  let week: (YearCell | null)[] = Array.from({ length: lead }, () => null);
  let daysSoFar = 0;
  let moodDays = 0;
  let activeDays = 0;
  let run = 0;
  let bestRun = 0;
  for (let day = first; day <= last; day = addDaysIso(day, 1)) {
    if (day.endsWith("-01")) months.push({ label: new Date(`${day}T00:00`).toLocaleDateString("en-GB", { month: "short" }), week: weeks.length });
    const future = day > today;
    const n = future ? 0 : (done.get(day) ?? 0);
    const md = future ? null : (mood.get(day) ?? null);
    if (!future) {
      daysSoFar++;
      if (md !== null) moodDays++;
      if (n > 0) activeDays++;
      run = n > 0 ? run + 1 : 0;
      bestRun = Math.max(bestRun, run);
    }
    week.push({ day, future, mood: md, done: n, level: doneLevel(n) });
    if (week.length === 7) {
      weeks.push(week);
      week = [];
    }
  }
  if (week.length) weeks.push([...week, ...Array.from({ length: 7 - week.length }, () => null)]);
  return { year, weeks, months, daysSoFar, moodDays, activeDays, bestRun };
}
