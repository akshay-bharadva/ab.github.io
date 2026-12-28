// The day as an axis: everything with a time today, placed on one line of
// hours, split at now into what's behind you and what's ahead. Pure, so it's
// easy to test; the Today screen draws it.
import type { Occurrence } from "./calendar";
import type { Task } from "./db";
import type { FocusSession } from "./focus";
import type { Habit, HabitLog } from "./habits";
import { isOpen } from "./tasks";

const localDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const minuteOf = (d: Date) => d.getHours() * 60 + d.getMinutes();
export const toMinutes = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + (m || 0);
};

/** A span on the axis (an event, a focus session), in minutes of the day. */
export type Span = { key: string; title: string; from: number; to: number; live?: boolean };
/** A moment on the axis (a timed task, a habit ticked, a task finished). */
export type Mark = { key: string; title: string; at: number; done: boolean; overdue?: boolean; task?: Task };

export type Axis = {
  events: Span[];
  focus: Span[];
  tasks: Mark[];
  habits: Mark[];
  /** The visible window, in minutes of the day, on whole hours. */
  start: number;
  end: number;
};

/**
 * Everything timed today. Events come clipped to today, focus sessions run to
 * their end (or now, if one is running), tasks sit at their due time (or at
 * when they were finished) and habits at when they were last logged.
 */
export function buildAxis(
  input: { events?: Occurrence[]; focus?: FocusSession[]; tasks?: Task[]; habits?: { habits: Habit[]; logs: HabitLog[] } },
  today: string,
  now: Date,
  dayEnd: string,
): Axis {
  const nowMin = minuteOf(now);
  const events: Span[] = (input.events ?? [])
    .filter((o) => !o.allDay && o.start && o.end)
    .map((o) => {
      const from = o.startDay < today ? 0 : minuteOf(o.start!);
      const to = o.endDay > today ? 1440 : minuteOf(o.end!);
      return { key: o.key, title: o.event.title, from, to: Math.max(to, from + 15) };
    })
    .sort((a, b) => a.from - b.from);

  const focus: Span[] = (input.focus ?? [])
    .filter((s) => localDay(new Date(s.started_at)) === today)
    .map((s) => {
      const from = minuteOf(new Date(s.started_at));
      const live = !s.ended_at;
      const to = s.ended_at ? minuteOf(new Date(s.ended_at)) : Math.max(nowMin, from);
      return { key: s.id, title: s.note || (s.kind === "deep" ? "Deep work" : "Focus"), from, to: Math.max(to, from + 5), live };
    })
    .sort((a, b) => a.from - b.from);

  const tasks: Mark[] = [];
  for (const t of input.tasks ?? []) {
    if (!isOpen(t) && t.completed_at && localDay(new Date(t.completed_at)) === today) tasks.push({ key: t.id, title: t.title, at: minuteOf(new Date(t.completed_at)), done: true, task: t });
    else if (isOpen(t) && t.due_on === today && t.due_time) tasks.push({ key: t.id, title: t.title, at: toMinutes(t.due_time), done: false, overdue: toMinutes(t.due_time) < nowMin, task: t });
  }
  tasks.sort((a, b) => a.at - b.at);

  const habits: Mark[] = [];
  if (input.habits) {
    const byId = new Map(input.habits.habits.map((h) => [h.id, h]));
    for (const l of input.habits.logs) {
      const h = byId.get(l.habit_id);
      if (h && l.day === today && l.value >= h.target) habits.push({ key: l.id, title: h.name, at: minuteOf(new Date(l.updated_at)), done: true });
    }
    habits.sort((a, b) => a.at - b.at);
  }

  // From 7am (or the first thing earlier) to the day's end (or the last thing later).
  const ends = toMinutes(dayEnd);
  const firsts = [7 * 60, ...events.map((e) => e.from), ...focus.map((f) => f.from), ...tasks.map((t) => t.at), ...habits.map((h) => h.at)];
  const lasts = [ends, nowMin, ...events.map((e) => e.to), ...focus.map((f) => f.to), ...tasks.map((t) => t.at + 30), ...habits.map((h) => h.at + 30)];
  const start = Math.floor(Math.min(...firsts) / 60) * 60;
  const end = Math.min(1440, Math.ceil(Math.max(...lasts) / 60) * 60);
  return { events, focus, tasks, habits, start, end: Math.max(end, start + 60) };
}

/** Where a minute falls across the axis, 0–100. */
export const pct = (min: number, axis: Pick<Axis, "start" | "end">) => Math.min(100, Math.max(0, ((min - axis.start) / (axis.end - axis.start)) * 100));

/** Free stretches of at least `min` minutes between now and the day's end, around events. */
export function freeGaps(events: Span[], nowMin: number, endMin: number, min = 30): Span[] {
  const gaps: Span[] = [];
  let edge = nowMin;
  for (const e of [...events].sort((a, b) => a.from - b.from)) {
    if (e.to <= edge) continue;
    if (e.from - edge >= min) gaps.push({ key: `gap-${edge}`, title: "Free", from: edge, to: e.from });
    edge = Math.max(edge, e.to);
  }
  if (endMin - edge >= min) gaps.push({ key: `gap-${edge}`, title: "Free", from: edge, to: endMin });
  return gaps;
}

/** "9:30", "14:05": a minute of the day on the 24-hour clock. */
export const clockOf = (min: number) => `${Math.floor(min / 60) % 24}:${String(min % 60).padStart(2, "0")}`;

/** 23m, 1h 5m, 3h. */
export function shortDuration(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h ? (m ? `${h}h ${m}m` : `${h}h`) : `${m}m`;
}
