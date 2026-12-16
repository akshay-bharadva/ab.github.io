// Calendar logic: repeat rules, expanding events into occurrences, and laying
// out a day's timed events side by side. All in the owner's local time, so a
// 09:00 meeting stays at 09:00 across daylight-saving changes.
import { addDaysIso, daysBetween, isoDay } from "./dates";

export type Calendar = { id: string; name: string; color: string; visible: boolean; sort_order: number; created_at: string; updated_at: string; archived_at: string | null };
export type CalEvent = {
  id: string;
  calendar_id: string;
  title: string;
  all_day: boolean;
  starts_at: string | null;
  ends_at: string | null;
  start_on: string | null;
  end_on: string | null;
  location: string;
  notes: string;
  rrule: string | null;
  created_at: string;
  updated_at: string;
};
export type EventException = { id: string; event_id: string; occurrence_on: string; created_at: string };

// ── Repeat rules ─────────────────────────────────────────────────────────

export type Freq = "DAILY" | "WEEKLY" | "MONTHLY" | "YEARLY";
export const WEEKDAYS = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"] as const;
export type Weekday = (typeof WEEKDAYS)[number];
export type Rule = { freq: Freq; interval: number; byday: Weekday[]; count: number | null; until: string | null };

/** Parses the supported RRULE subset; null for anything else (the database refuses it too). */
export function parseRule(rrule: string | null | undefined): Rule | null {
  if (!rrule) return null;
  const rule: Rule = { freq: "DAILY", interval: 1, byday: [], count: null, until: null };
  let freq = false;
  for (const part of rrule.split(";")) {
    const [k, v = ""] = part.split("=");
    if (k === "FREQ" && ["DAILY", "WEEKLY", "MONTHLY", "YEARLY"].includes(v)) {
      rule.freq = v as Freq;
      freq = true;
    }
    else if (k === "INTERVAL" && /^[1-9]\d{0,2}$/.test(v)) rule.interval = Number(v);
    else if (k === "BYDAY" && v.split(",").every((d) => (WEEKDAYS as readonly string[]).includes(d))) rule.byday = v.split(",") as Weekday[];
    else if (k === "COUNT" && /^[1-9]\d{0,3}$/.test(v)) rule.count = Number(v);
    else if (k === "UNTIL" && /^\d{8}$/.test(v)) rule.until = `${v.slice(0, 4)}-${v.slice(4, 6)}-${v.slice(6)}`;
    else return null;
  }
  return freq ? rule : null;
}

export function formatRule(r: Rule): string {
  const parts = [`FREQ=${r.freq}`];
  if (r.interval > 1) parts.push(`INTERVAL=${r.interval}`);
  if (r.freq === "WEEKLY" && r.byday.length) parts.push(`BYDAY=${sortDays(r.byday).join(",")}`);
  if (r.count) parts.push(`COUNT=${r.count}`);
  else if (r.until) parts.push(`UNTIL=${r.until.replaceAll("-", "")}`);
  return parts.join(";");
}

const sortDays = (days: Weekday[]) => [...new Set(days)].sort((a, b) => WEEKDAYS.indexOf(a) - WEEKDAYS.indexOf(b));
const DAY_NAME: Record<Weekday, string> = { MO: "Mon", TU: "Tue", WE: "Wed", TH: "Thu", FR: "Fri", SA: "Sat", SU: "Sun" };

/** "Every 2 weeks on Mon, Wed · 10 times". */
export function ruleLabel(r: Rule | null, start?: string): string {
  if (!r) return "Does not repeat";
  const unit = { DAILY: "day", WEEKLY: "week", MONTHLY: "month", YEARLY: "year" }[r.freq];
  let s = r.interval === 1 ? `Every ${unit}` : `Every ${r.interval} ${unit}s`;
  if (r.freq === "DAILY" && r.interval === 1) s = "Daily";
  if (r.freq === "WEEKLY") {
    const days = sortDays(r.byday.length ? r.byday : start ? [weekdayOf(start)] : []);
    if (r.interval === 1 && days.join() === "MO,TU,WE,TH,FR") s = "Every weekday";
    else if (days.length) s += ` on ${days.map((d) => DAY_NAME[d]).join(", ")}`;
  }
  if (r.freq === "MONTHLY" && start) s += ` on day ${Number(start.slice(8))}`;
  if (r.count) s += ` · ${r.count} time${r.count === 1 ? "" : "s"}`;
  else if (r.until) s += ` · until ${new Date(`${r.until}T00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}`;
  return s;
}

const parseDay = (day: string) => {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d);
};
export const weekdayOf = (day: string): Weekday => WEEKDAYS[(parseDay(day).getDay() + 6) % 7];
/** Monday of the week containing `day`. */
export const mondayOf = (day: string) => addDaysIso(day, -WEEKDAYS.indexOf(weekdayOf(day)));

function addMonthsIso(day: string, n: number): string | null {
  const [y, m, d] = day.split("-").map(Number);
  const date = new Date(y, m - 1 + n, d);
  return date.getDate() === d ? isoDay(date) : null; // 31st in a 30-day month: skipped, like RFC 5545
}

/**
 * Start days of a series, in order, from `first` until `last` (inclusive).
 * COUNT counts from the first occurrence; skipped days still count, as in RFC 5545.
 */
export function seriesDays(first: string, rule: Rule, last: string): string[] {
  const out: string[] = [];
  const end = rule.until && rule.until < last ? rule.until : last;
  let made = 0;
  const take = (day: string) => {
    if (rule.count && made >= rule.count) return false;
    if (day < first) return true;
    made++;
    if (day <= end) out.push(day);
    return day <= end;
  };
  const LIMIT = 20000;
  if (rule.freq === "DAILY") {
    for (let i = 0; i < LIMIT && take(addDaysIso(first, i * rule.interval)); i++);
  } else if (rule.freq === "WEEKLY") {
    const days = sortDays(rule.byday.length ? rule.byday : [weekdayOf(first)]).map((d) => WEEKDAYS.indexOf(d));
    const monday = mondayOf(first);
    outer: for (let w = 0; w < LIMIT; w++) {
      const weekStart = addDaysIso(monday, 7 * w * rule.interval);
      if (weekStart > end) break;
      for (const d of days) if (!take(addDaysIso(weekStart, d))) break outer;
    }
  } else {
    const step = rule.freq === "MONTHLY" ? 1 : 12;
    for (let i = 0; i < LIMIT; i++) {
      const day = addMonthsIso(first, i * rule.interval * step);
      if (day === null) continue;
      if (!take(day)) break;
    }
  }
  return out;
}

// ── Occurrences ──────────────────────────────────────────────────────────

export type Occurrence = {
  /** event id + start day: stable across reloads */
  key: string;
  event: CalEvent;
  allDay: boolean;
  /** First and last local day it covers (inclusive). */
  startDay: string;
  endDay: string;
  /** Timed only. */
  start: Date | null;
  end: Date | null;
  repeating: boolean;
};

const timeOf = (d: Date) => [d.getHours(), d.getMinutes(), d.getSeconds()] as const;

/** Every occurrence overlapping [from, to] (days, inclusive), sorted by start. */
export function expand(events: CalEvent[], exceptions: EventException[], from: string, to: string): Occurrence[] {
  const skipped = new Set(exceptions.map((x) => `${x.event_id}:${x.occurrence_on}`));
  const out: Occurrence[] = [];
  for (const ev of events) {
    let firstDay: string;
    let spanDays: number;
    let start: Date | null = null;
    let durationMs = 0;
    if (ev.all_day) {
      if (!ev.start_on || !ev.end_on) continue;
      firstDay = ev.start_on;
      spanDays = daysBetween(ev.start_on, ev.end_on);
    } else {
      if (!ev.starts_at || !ev.ends_at) continue;
      start = new Date(ev.starts_at);
      const end = new Date(ev.ends_at);
      durationMs = end.getTime() - start.getTime();
      firstDay = isoDay(start);
      spanDays = daysBetween(firstDay, isoDay(new Date(end.getTime() - 1)));
    }
    const rule = parseRule(ev.rrule);
    const days = rule ? seriesDays(firstDay, rule, to) : firstDay <= to ? [firstDay] : [];
    for (const day of days) {
      const lastDay = addDaysIso(day, spanDays);
      if (lastDay < from || skipped.has(`${ev.id}:${day}`)) continue;
      let s: Date | null = null;
      let e: Date | null = null;
      if (start) {
        const d = parseDay(day);
        s = new Date(d.getFullYear(), d.getMonth(), d.getDate(), ...timeOf(start));
        e = new Date(s.getTime() + durationMs);
      }
      out.push({ key: `${ev.id}:${day}`, event: ev, allDay: ev.all_day, startDay: day, endDay: lastDay, start: s, end: e, repeating: Boolean(rule) });
    }
  }
  return out.sort((a, b) => a.startDay.localeCompare(b.startDay) || Number(b.allDay) - Number(a.allDay) || (a.start?.getTime() ?? 0) - (b.start?.getTime() ?? 0) || a.event.title.localeCompare(b.event.title));
}

/** Occurrences that touch `day`. */
export const onDay = (occ: Occurrence[], day: string) => occ.filter((o) => o.startDay <= day && o.endDay >= day);

// ── Week view layout ─────────────────────────────────────────────────────

export type Placed = { occ: Occurrence; top: number; height: number; col: number; cols: number };

/**
 * Timed occurrences on `day`, as minutes from midnight, packed into columns
 * so overlapping events sit side by side (each cluster shares a width).
 */
export function layoutDay(occ: Occurrence[], day: string, minHeight = 20): Placed[] {
  const d = parseDay(day);
  const dayStart = d.getTime();
  const dayEnd = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
  const minutes = (dayEnd - dayStart) / 60000; // 1380 or 1500 on DST days
  const items = onDay(occ, day)
    .filter((o) => !o.allDay && o.start && o.end)
    .map((o) => {
      const top = (Math.max(o.start!.getTime(), dayStart) - dayStart) / 60000;
      const bottom = (Math.min(o.end!.getTime(), dayEnd) - dayStart) / 60000;
      return { occ: o, top: (top / minutes) * 1440, height: Math.max(minHeight, ((bottom - top) / minutes) * 1440), col: 0, cols: 1 };
    })
    .sort((a, b) => a.top - b.top || b.height - a.height);
  let cluster: Placed[] = [];
  let clusterEnd = -1;
  const columns: number[] = []; // bottom of the last item in each column
  const close = () => {
    const n = Math.max(1, ...cluster.map((p) => p.col + 1));
    for (const p of cluster) p.cols = n;
    cluster = [];
    columns.length = 0;
  };
  for (const item of items) {
    if (item.top >= clusterEnd) close();
    let col = columns.findIndex((bottom) => bottom <= item.top);
    if (col === -1) col = columns.length;
    columns[col] = item.top + item.height;
    item.col = col;
    cluster.push(item);
    clusterEnd = Math.max(clusterEnd, item.top + item.height);
  }
  close();
  return items;
}

// ── Grids ────────────────────────────────────────────────────────────────

/** 6 weeks × 7 days covering the month of `day`, Monday first. */
export function monthGrid(day: string): string[][] {
  const first = `${day.slice(0, 7)}-01`;
  const start = mondayOf(first);
  return Array.from({ length: 6 }, (_, w) => Array.from({ length: 7 }, (_, d) => addDaysIso(start, w * 7 + d)));
}

export const weekDays = (day: string) => Array.from({ length: 7 }, (_, i) => addDaysIso(mondayOf(day), i));

/** "09:30" for a Date, in local time. */
export const hhmm = (d: Date) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

/** Local day + "HH:MM" → ISO timestamp (UTC) for the database. */
export function toTimestamp(day: string, time: string): string {
  const [y, m, d] = day.split("-").map(Number);
  const [h, min] = time.split(":").map(Number);
  return new Date(y, m - 1, d, h, min).toISOString();
}

/**
 * A heads-up for the rest of today's timed events: what's on now, what's
 * next and how soon, or that nothing else is planned. Null with no timed events.
 */
export function nextUp(occ: Occurrence[], now: Date): { line: string; state: "now" | "soon" | "free" | "done" } | null {
  const timed = occ.filter((o) => !o.allDay && o.start && o.end).sort((a, b) => a.start!.getTime() - b.start!.getTime());
  if (!timed.length) return null;
  // Of overlapping events, the one ending soonest: that is the next change.
  const current = timed.filter((o) => o.start! <= now && o.end! > now).sort((a, b) => a.end!.getTime() - b.end!.getTime());
  if (current.length) {
    const o = current[0];
    const more = current.length > 1 ? ` (and ${current.length - 1} more)` : "";
    return { line: `Now: ${o.event.title}${more}, until ${hhmm(o.end!)}.`, state: "now" };
  }
  const next = timed.find((o) => o.start! > now);
  if (!next) return { line: "Nothing else scheduled today.", state: "done" };
  const mins = Math.ceil((next.start!.getTime() - now.getTime()) / 60000);
  if (mins < 60) return { line: `${next.event.title} in ${mins} min.`, state: "soon" };
  return { line: `Free until ${hhmm(next.start!)}, then ${next.event.title}.`, state: "free" };
}
