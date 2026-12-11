// Calendar-day helpers for PersonalOS. Days are "YYYY-MM-DD" strings in the
// owner's own time zone, so "today" never shifts with UTC.
import { isoDay } from "./quick-add";

export { isoDay };

export const todayIso = (now = new Date()) => isoDay(now);

/** Whole days from `from` to `to` (both YYYY-MM-DD). */
export function daysBetween(from: string, to: string): number {
  const [a, b] = [from, to].map((s) => {
    const [y, m, d] = s.split("-").map(Number);
    return Date.UTC(y, m - 1, d);
  });
  return Math.round((b - a) / 86_400_000);
}

export function addDaysIso(day: string, n: number): string {
  const [y, m, d] = day.split("-").map(Number);
  return isoDay(new Date(y, m - 1, d + n));
}

const asDate = (day: string) => {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d);
};

/** "Today", "Tomorrow", "Mon", "14 Dec", "14 Dec 2027", plus a time if set. */
export function dueLabel(day: string, time: string | null, today = todayIso()): string {
  const diff = daysBetween(today, day);
  const date = asDate(day);
  const base =
    diff === 0
      ? "Today"
      : diff === 1
        ? "Tomorrow"
        : diff === -1
          ? "Yesterday"
          : diff > 1 && diff < 7
            ? date.toLocaleDateString("en-GB", { weekday: "short" })
            : date.toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(date.getFullYear() !== asDate(today).getFullYear() ? { year: "numeric" } : {}) });
  return time ? `${base} ${time.slice(0, 5)}` : base;
}

/** Heading for a day group: "Today · Fri 11 Dec". */
export function dayHeading(day: string, today = todayIso()): string {
  const diff = daysBetween(today, day);
  const long = asDate(day).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
  return diff === 0 ? `Today · ${long}` : diff === 1 ? `Tomorrow · ${long}` : long;
}
