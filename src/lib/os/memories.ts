// Memories and future: dated moments, "On this day", letters to future you
// and things to look forward to. Pure helpers; tested in memories.test.ts.

export type Memory = { id: string; day: string; title: string; body: string; photo_ids: string[]; created_at: string; updated_at: string };
/** A letter as listed: the body is only loaded once it opens. */
export type FutureLetter = { id: string; written_on: string; open_on: string; subject: string; opened_at: string | null; created_at: string; updated_at: string };
export type LookingForward = { id: string; title: string; day: string | null; done_at: string | null; memory_id: string | null; created_at: string; updated_at: string };

export const LETTER_COLUMNS = "id,written_on,open_on,subject,opened_at,created_at,updated_at";
export const MAX_PHOTOS = 20;

const parts = (day: string) => day.split("-").map(Number) as [number, number, number];
const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
const iso = (y: number, m: number, d: number) => `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

/** Whole days from a to b (YYYY-MM-DD), ignoring clocks and time zones. */
export function daysBetween(a: string, b: string): number {
  const [ya, ma, da] = parts(a);
  const [yb, mb, db] = parts(b);
  return Math.round((Date.UTC(yb, mb - 1, db) - Date.UTC(ya, ma - 1, da)) / 86_400_000);
}

/** The same day n months on; the 31st becomes the month's last day. */
export function addMonths(day: string, n: number): string {
  const [y, m, d] = parts(day);
  const total = y * 12 + (m - 1) + n;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  const last = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  return iso(ny, nm, Math.min(d, last));
}

/**
 * Memories from this day in earlier years, most recent first. Memories from
 * 29 February come back on the 28th in years without one.
 */
export function onThisDay<T extends Pick<Memory, "day">>(memories: T[], today: string): (T & { yearsAgo: number })[] {
  const [ty, tm, td] = parts(today);
  return memories
    .flatMap((mem) => {
      const [y, m, d] = parts(mem.day);
      if (y >= ty || m !== tm) return [];
      const leapDay = m === 2 && d === 29;
      if (d === td || (leapDay && td === 28 && !isLeap(ty))) return [{ ...mem, yearsAgo: ty - y }];
      return [];
    })
    .sort((a, b) => a.yearsAgo - b.yearsAgo);
}

/** "Tue 14 Dec", with the year when it isn't this one: "Tue 14 Dec 2027". */
export function formatDay(day: string, today: string, weekday = true): string {
  const [y, m, d] = parts(day);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-GB", { timeZone: "UTC", weekday: weekday ? "short" : undefined, day: "numeric", month: "short", year: day.slice(0, 4) === today.slice(0, 4) ? undefined : "numeric" });
}

export const yearsAgo = (n: number) => (n === 1 ? "A year ago" : `${n} years ago`);

/** "in 3 days", "in 4 months", "in 2 years": rough, like a person would say it. */
export function fromNow(days: number): string {
  if (days === 0) return "today";
  if (days === 1) return "tomorrow";
  if (days === -1) return "yesterday";
  const abs = Math.abs(days);
  const unit = abs < 45 ? [abs, "day"] : abs < 335 ? [Math.round(abs / 30.44), "month"] : [Math.max(1, Math.round(abs / 365.25)), "year"];
  const phrase = `${unit[0]} ${unit[1]}${unit[0] === 1 ? "" : "s"}`;
  return days > 0 ? `in ${phrase}` : `${phrase} ago`;
}

export type LetterState = { state: "sealed"; days: number } | { state: "ready" } | { state: "open" };

export function letterState(l: Pick<FutureLetter, "open_on" | "opened_at">, today: string): LetterState {
  if (l.opened_at) return { state: "open" };
  const days = daysBetween(today, l.open_on);
  return days > 0 ? { state: "sealed", days } : { state: "ready" };
}

/** When to open a new letter: the usual choices, from a given day. */
export function openOptions(today: string) {
  return [
    { label: "In 3 months", day: addMonths(today, 3) },
    { label: "In 6 months", day: addMonths(today, 6) },
    { label: "In a year", day: addMonths(today, 12) },
    { label: "In 5 years", day: addMonths(today, 60) },
  ];
}

export const LETTER_PROMPTS = [
  "What are you worried about right now, that future you will know how it turned out?",
  "What do you hope has changed by the time you read this?",
  "What do you want to remember about who you are today?",
  "What would you like to say thank you for?",
  "What are you proud of, that you might have forgotten by then?",
];

/** Memories grouped by month, newest first: [["December 2026", [...]], …]. */
export function byMonth<T extends Pick<Memory, "day" | "created_at">>(memories: T[]): [string, T[]][] {
  const sorted = [...memories].sort((a, b) => b.day.localeCompare(a.day) || b.created_at.localeCompare(a.created_at));
  const out = new Map<string, T[]>();
  for (const m of sorted) {
    const [y, mo] = parts(m.day);
    const key = `${new Date(Date.UTC(y, mo - 1, 1)).toLocaleString("en-GB", { month: "long", timeZone: "UTC" })} ${y}`;
    out.set(key, [...(out.get(key) ?? []), m]);
  }
  return [...out];
}

/** Looking forward: dated ones soonest first, then undated ones, done ones last. */
export function sortAhead<T extends Pick<LookingForward, "day" | "done_at" | "created_at">>(items: T[]): T[] {
  const rank = (x: T) => (x.done_at ? 2 : x.day ? 0 : 1);
  return [...items].sort((a, b) => rank(a) - rank(b) || (a.day ?? "").localeCompare(b.day ?? "") || a.created_at.localeCompare(b.created_at));
}
