// Small rewards: what to say when a streak reaches a milestone or a new best.
// Pure, so every module cheers the same way.
import { addDaysIso } from "./dates";

const MILESTONES = [3, 7, 14, 21, 30, 50, 75, 100, 150, 200, 250, 300, 365, 500, 730, 1000];

const DAY_WORDS: Record<number, string> = { 7: "A whole week.", 14: "Two weeks.", 21: "Three weeks: this is becoming who you are.", 30: "A month.", 100: "A hundred days!", 365: "A whole year!", 730: "Two years!" };
const WEEK_WORDS: Record<number, string> = { 4: "About a month.", 13: "A quarter of a year.", 26: "Half a year.", 52: "A whole year!" };
const WEEK_MILESTONES = [2, 4, 8, 13, 26, 52, 104];

export type Cheer = { title: string; body: string };

/**
 * A cheer when a run grows to a milestone or past its best (once it's
 * worth celebrating). Nothing when it didn't grow.
 */
export function streakCheer(what: string, before: { current: number; best: number }, after: { current: number }, unit: "day" | "week" = "day"): Cheer | null {
  const n = after.current;
  if (n <= before.current) return null;
  const plural = `${n} ${unit}${n === 1 ? "" : "s"}`;
  if ((unit === "day" ? MILESTONES : WEEK_MILESTONES).includes(n)) {
    const words = (unit === "day" ? DAY_WORDS : WEEK_WORDS)[n];
    return { title: `${plural} of ${what} in a row`, body: words ?? (n === 3 ? "A good start. Keep it gentle." : "Lovely consistency.") };
  }
  if (n > before.best && before.best >= 3) return { title: `New best: ${plural} of ${what}`, body: `Your longest run so far was ${before.best}.` };
  return null;
}

/** A line for finishing everything planned for today. */
export function allDoneCheer(count: number): Cheer {
  return count === 1 ? { title: "Done for today", body: "That’s the one thing. Well done." } : { title: "All done for today", body: `All ${count} habits ticked off. Enjoy the rest of your day.` };
}

/** The share of today's habits that are done, 0–1. */
export const dayProgress = (done: number, total: number) => (total > 0 ? Math.min(1, done / total) : 0);

/**
 * The run of days ending today (or yesterday, while today is still open) and
 * the longest run ever, from any list of days something happened.
 */
export function dayRun(list: Iterable<string>, today: string): { current: number; best: number } {
  const days = new Set(list);
  let current = 0;
  for (let d = days.has(today) ? today : addDaysIso(today, -1); days.has(d); d = addDaysIso(d, -1)) current++;
  let best = 0;
  let run = 0;
  let prev = "";
  for (const d of [...days].sort()) {
    run = prev && addDaysIso(prev, 1) === d ? run + 1 : 1;
    best = Math.max(best, run);
    prev = d;
  }
  return { current, best };
}
