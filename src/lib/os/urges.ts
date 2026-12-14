// Urges: urge surfing, if-then plans, a log, and streaks without shame.
// Pure helpers; tested in urges.test.ts.
import { daysBetween } from "./memories";

export type UrgeGoal = "quit" | "cut_down";
export type Urge = { id: string; name: string; goal: UrgeGoal; started_on: string; reasons: string; plan: string; sort_order: number; created_at: string; updated_at: string; archived_at: string | null };
export type UrgePlan = { id: string; urge_id: string; if_text: string; then_text: string; sort_order: number; created_at: string; updated_at: string };
export type UrgeLog = {
  id: string;
  urge_id: string;
  at: string;
  before: number;
  after: number | null;
  acted: boolean;
  trigger: string;
  place: string;
  feeling: string;
  helped: string;
  surfed_seconds: number | null;
  plan_id: string | null;
  note: string;
  created_at: string;
  updated_at: string;
};

/** A timestamp's day in local time. */
export const localDay = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const addDays = (day: string, n: number) => {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};

/**
 * Days free, counted so a slip never wipes out progress:
 * - `current`: days since the last slip (today counts once it's begun free),
 * - `thisYear`: every day this year without a slip, since you started,
 * - `longest`: the longest run so far.
 */
export function daysFree(startedOn: string, slipDays: string[], today: string) {
  const slips = new Set(slipDays.filter((d) => d >= startedOn && d <= today));
  const start = startedOn > today ? today : startedOn;
  let current = 0;
  let longest = 0;
  let run = 0;
  let thisYear = 0;
  const yearStart = `${today.slice(0, 4)}-01-01`;
  for (let d = start; d <= today; d = addDays(d, 1)) {
    if (slips.has(d)) run = 0;
    else {
      run++;
      if (d >= yearStart) thisYear++;
    }
    longest = Math.max(longest, run);
  }
  current = run;
  const total = daysBetween(start, today) + 1;
  return { current, thisYear, longest, total, slips: slips.size };
}

export const PARTS = [
  { key: "night", label: "at night", from: 0, to: 6 },
  { key: "morning", label: "in the morning", from: 6, to: 12 },
  { key: "afternoon", label: "in the afternoon", from: 12, to: 18 },
  { key: "evening", label: "in the evening", from: 18, to: 24 },
] as const;
const WEEKDAYS = ["Sundays", "Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays"];

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

/**
 * What the log shows, once there's enough of it (five urges): your riskiest
 * time of day and weekday (only when clearly above an even spread), the
 * triggers that keep coming up, and what has helped you ride urges out.
 */
export function insights(logs: Pick<UrgeLog, "at" | "before" | "after" | "acted" | "trigger" | "helped">[], min = 5) {
  if (logs.length < min) return null;
  const hours = logs.map((l) => new Date(l.at).getHours());
  const part = PARTS.map((p) => ({ ...p, n: hours.filter((h) => h >= p.from && h < p.to).length })).sort((a, b) => b.n - a.n)[0];
  const perDay = [0, 0, 0, 0, 0, 0, 0];
  for (const l of logs) perDay[new Date(l.at).getDay()]++;
  const dayN = Math.max(...perDay);
  const day = perDay.indexOf(dayN);

  const triggers = new Map<string, { label: string; n: number }>();
  for (const l of logs) {
    const k = norm(l.trigger);
    if (k) triggers.set(k, { label: triggers.get(k)?.label ?? l.trigger.trim(), n: (triggers.get(k)?.n ?? 0) + 1 });
  }
  const helps = new Map<string, { label: string; used: number; held: number }>();
  for (const l of logs) {
    const k = norm(l.helped);
    if (!k) continue;
    const h = helps.get(k) ?? { label: l.helped.trim(), used: 0, held: 0 };
    h.used++;
    if (!l.acted) h.held++;
    helps.set(k, h);
  }
  const rated = logs.filter((l) => l.after !== null);
  return {
    count: logs.length,
    held: logs.filter((l) => !l.acted).length,
    // Over half in one quarter of the day (an even spread would be a quarter).
    riskyPart: part.n / logs.length >= 0.5 ? part.label : null,
    // At least twice an even spread across the week, and at least three times.
    riskyDay: dayN >= 3 && dayN / logs.length >= 2 / 7 ? WEEKDAYS[day] : null,
    triggers: [...triggers.values()].filter((t) => t.n >= 2).sort((a, b) => b.n - a.n).slice(0, 3),
    helps: [...helps.values()].filter((h) => h.used >= 2).sort((a, b) => b.held / b.used - a.held / a.used || b.used - a.used).slice(0, 3),
    drop: rated.length ? Math.round((rated.reduce((n, l) => n + (l.before - l.after!), 0) / rated.length) * 10) / 10 : null,
  };
}

/** What the timer says while you ride it out: noticing, not fighting. */
export const SURF_PROMPTS = [
  { at: 0, text: "Notice the urge without acting on it. You don’t have to make it go away." },
  { at: 30, text: "Where do you feel it in your body? Chest, throat, hands, stomach?" },
  { at: 60, text: "Breathe with the circle. Let the feeling be there, like a wave." },
  { at: 120, text: "Urges rise, peak and fall, usually within minutes. Is it changing?" },
  { at: 240, text: "You’re still here and you haven’t acted. That’s the skill." },
  { at: 420, text: "Rate it again whenever you’re ready. Even a little lower counts." },
];
export const promptAt = (seconds: number) => [...SURF_PROMPTS].reverse().find((p) => seconds >= p.at)!.text;

/** If-then plans to adapt. */
export const STARTER_PLANS = [
  { if_text: "I reach for my phone in bed", then_text: "I put it in the kitchen and read a page of a book" },
  { if_text: "I feel the pull when I’m alone at night", then_text: "I go for a 10-minute walk" },
  { if_text: "I’m about to buy something I didn’t plan", then_text: "I put it in a list and wait 48 hours" },
  { if_text: "I’m bored after work", then_text: "I text a friend or put on music and tidy for 5 minutes" },
];
