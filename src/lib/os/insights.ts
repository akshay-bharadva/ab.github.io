// Life insights (docs/ARCHITECTURE.md §11, Analytics): trends and gentle
// comparisons across modules, worked out in the browser from data that's
// already there. Every comparison is "days with X vs days without", on days
// you checked in. Nothing is shown until there's enough to compare, and the
// screen says plainly that a pattern isn't proof of cause.
import { addDaysIso } from "./dates";
import type { FocusSession } from "./focus";
import type { Habit, HabitLog } from "./habits";
import type { Checkin } from "./mind";
import { dayKey } from "./mind";
import type { Urge, UrgeLog } from "./urges";

/** Check-ins needed before any trend or comparison is shown. */
export const MIN_DAYS = 14;
/** Days needed on each side of a comparison. */
export const MIN_SIDE = 5;
/** Urge logs needed before showing when urges come. */
export const MIN_URGES = 10;

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const round1 = (x: number) => Math.round(x * 10) / 10;

export const localDay = (iso: string) => dayKey(new Date(iso));

// ── Mood over time ──────────────────────────────────────────────────────────

export type TrendPoint = { day: string; mood: number | null; avg: number | null };

/** Mood each day over `days` days to `today`, with a 7-day average where 4+ of the 7 days have a check-in. */
export function moodTrend(checkins: Checkin[], today: string, days: number): TrendPoint[] {
  const byDay = new Map(checkins.map((c) => [c.day, c.mood]));
  const from = addDaysIso(today, -(days - 1));
  return Array.from({ length: days }, (_, i) => {
    const day = addDaysIso(from, i);
    const week = Array.from({ length: 7 }, (_, k) => byDay.get(addDaysIso(day, -k))).filter((m): m is number => m !== undefined);
    return { day, mood: byDay.get(day) ?? null, avg: week.length >= 4 ? round1(mean(week)) : null };
  });
}

export type Summary = { days: number; mood: number | null; previousDays: number; previous: number | null };

/** Average mood over the range and over the same number of days before it. */
export function moodSummary(checkins: Checkin[], today: string, days: number): Summary {
  const from = addDaysIso(today, -(days - 1));
  const before = addDaysIso(from, -days);
  const now = checkins.filter((c) => c.day >= from && c.day <= today).map((c) => c.mood);
  const prev = checkins.filter((c) => c.day >= before && c.day < from).map((c) => c.mood);
  return { days: now.length, mood: now.length ? round1(mean(now)) : null, previousDays: prev.length, previous: prev.length >= MIN_SIDE ? round1(mean(prev)) : null };
}

export const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

/** Average mood per weekday, Monday first. */
export function moodByWeekday(checkins: Checkin[]): { day: (typeof WEEKDAYS)[number]; mood: number | null; n: number }[] {
  const buckets: number[][] = WEEKDAYS.map(() => []);
  for (const c of checkins) {
    const wd = (new Date(`${c.day}T12:00:00Z`).getUTCDay() + 6) % 7;
    buckets[wd].push(c.mood);
  }
  return WEEKDAYS.map((day, i) => ({ day, mood: buckets[i].length ? round1(mean(buckets[i])) : null, n: buckets[i].length }));
}

// ── Days with X vs days without ─────────────────────────────────────────────

export type Side = { mood: number; n: number };
export type Comparison = {
  id: string;
  /** "you did Running" */
  label: string;
  source: "habit" | "focus" | "urge";
  with: Side;
  without: Side;
  /** with − without, in mood points. */
  diff: number;
  /** Whether the difference is big enough, against how spread out your moods are, to mention. */
  notable: boolean;
};

function compare(id: string, label: string, source: Comparison["source"], days: Checkin[], has: (day: string) => boolean): Comparison | null {
  const yes = days.filter((c) => has(c.day)).map((c) => c.mood);
  const no = days.filter((c) => !has(c.day)).map((c) => c.mood);
  if (yes.length < MIN_SIDE || no.length < MIN_SIDE) return null;
  const a = mean(yes);
  const b = mean(no);
  const all = [...yes, ...no];
  const m = mean(all);
  const sd = Math.sqrt(all.reduce((s, x) => s + (x - m) ** 2, 0) / (all.length - 1));
  const diff = round1(a - b);
  // A gap of at least 0.3 points and a third of your usual spread: smaller ones are as likely noise.
  const notable = Math.abs(diff) >= 0.3 && sd > 0 && Math.abs(a - b) / sd >= 0.33;
  return { id, label, source, with: { mood: round1(a), n: yes.length }, without: { mood: round1(b), n: no.length }, diff, notable };
}

export type Inputs = {
  checkins: Checkin[];
  habits: Habit[];
  habitLogs: HabitLog[];
  focus: FocusSession[];
  urges: Urge[];
  urgeLogs: UrgeLog[];
};

/** Focus minutes per local day (finished sessions only). */
export function focusMinutes(sessions: FocusSession[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const s of sessions) {
    if (!s.ended_at) continue;
    const min = (Date.parse(s.ended_at) - Date.parse(s.started_at)) / 60000;
    if (!(min > 0)) continue;
    const d = localDay(s.started_at);
    m.set(d, (m.get(d) ?? 0) + min);
  }
  return m;
}

/**
 * Mood on days with each habit, focus and urges vs days without, over the
 * check-ins from `from` on. Each comparison only uses days after that thing
 * existed (a habit from the day it was made), so early days don't count as "skipped".
 */
export function comparisons(input: Inputs, from: string): Comparison[] {
  const days = input.checkins.filter((c) => c.day >= from);
  const out: Comparison[] = [];

  for (const h of input.habits) {
    if (h.archived_at) continue;
    const since = localDay(h.created_at);
    const done = new Set(input.habitLogs.filter((l) => l.habit_id === h.id && l.value >= h.target).map((l) => l.day));
    const c = compare(`habit:${h.id}`, h.name, "habit", days.filter((d) => d.day >= since), (d) => done.has(d));
    if (c) out.push(c);
  }

  const mins = focusMinutes(input.focus);
  if (mins.size) {
    const first = [...mins.keys()].sort()[0];
    const c = compare("focus", "Focused 25+ minutes", "focus", days.filter((d) => d.day >= first), (d) => (mins.get(d) ?? 0) >= 25);
    if (c) out.push(c);
  }

  const live = new Set(input.urges.filter((u) => !u.archived_at).map((u) => u.id));
  const urgeDays = new Set(input.urgeLogs.filter((l) => live.has(l.urge_id)).map((l) => localDay(l.at)));
  if (urgeDays.size) {
    const first = [...urgeDays].sort()[0];
    const c = compare("urge", "Logged an urge", "urge", days.filter((d) => d.day >= first), (d) => urgeDays.has(d));
    if (c) out.push(c);
  }

  return out.sort((a, b) => Number(b.notable) - Number(a.notable) || Math.abs(b.diff) - Math.abs(a.diff) || a.label.localeCompare(b.label));
}

/** One plain sentence for a comparison. */
export function sentence(c: Comparison): string {
  const what =
    c.source === "habit" ? `you did “${c.label}”` : c.source === "focus" ? "you focused for 25 minutes or more" : "you logged an urge";
  if (!c.notable) return `Days ${what}: no clear difference in mood (${c.with.mood} vs ${c.without.mood}).`;
  return `On days ${what}, your mood averaged ${c.with.mood}, against ${c.without.mood} on other days (${c.diff > 0 ? "+" : "−"}${Math.abs(c.diff)}).`;
}

// ── When urges come ─────────────────────────────────────────────────────────

export const BANDS = [
  { id: "night", label: "Night", hours: "0–6" },
  { id: "morning", label: "Morning", hours: "6–12" },
  { id: "afternoon", label: "Afternoon", hours: "12–18" },
  { id: "evening", label: "Evening", hours: "18–24" },
] as const;

export type UrgeTimes = {
  total: number;
  bands: { id: (typeof BANDS)[number]["id"]; label: string; hours: string; count: number; acted: number }[];
  weekdays: { day: (typeof WEEKDAYS)[number]; count: number }[];
  /** The band with the most urges, when it clearly leads (a third or more of all). */
  peak: string | null;
};

/** When urges come, by time of day (local) and weekday, from `from` on; per urge, or all when `urgeId` is null. */
export function urgeTimes(logs: UrgeLog[], urges: Urge[], from: string, urgeId: string | null = null): UrgeTimes {
  const live = new Set(urges.filter((u) => !u.archived_at && (!urgeId || u.id === urgeId)).map((u) => u.id));
  const rows = logs.filter((l) => live.has(l.urge_id) && localDay(l.at) >= from);
  const bands = BANDS.map((b) => ({ ...b, count: 0, acted: 0 }));
  const weekdays = WEEKDAYS.map((day) => ({ day, count: 0 }));
  for (const l of rows) {
    const d = new Date(l.at);
    const b = bands[Math.floor(d.getHours() / 6)];
    b.count++;
    if (l.acted) b.acted++;
    weekdays[(d.getDay() + 6) % 7].count++;
  }
  const top = [...bands].sort((a, b) => b.count - a.count)[0];
  const peak = rows.length >= MIN_URGES && top.count / rows.length >= 1 / 3 && top.count > [...bands].sort((a, b) => b.count - a.count)[1].count ? top.label : null;
  return { total: rows.length, bands, weekdays, peak };
}
