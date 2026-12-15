// Learning: spaced repetition on topics (a simplified SM-2, like Anki's),
// plus study time. Grades: 0 again · 1 hard · 2 good · 3 easy.
import { addDaysIso, daysBetween, isoDay } from "./dates";

export type Subject = { id: string; name: string; color: string; sort_order: number; created_at: string; updated_at: string; archived_at: string | null };
export type TopicStatus = "learning" | "paused" | "mastered";
export type Topic = {
  id: string;
  subject_id: string;
  title: string;
  notes_md: string;
  status: TopicStatus;
  confidence: number | null;
  due_on: string;
  interval_days: number;
  ease: number | string;
  reps: number;
  lapses: number;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
};
export type Review = { id: string; topic_id: string; reviewed_at: string; grade: number; interval_days: number; created_at: string };
export type StudySession = { id: string; topic_id: string; studied_on: string; minutes: number; note: string; created_at: string; updated_at: string };

export type Grade = 0 | 1 | 2 | 3;
export const GRADES: { grade: Grade; label: string; key: string }[] = [
  { grade: 0, label: "Again", key: "1" },
  { grade: 1, label: "Hard", key: "2" },
  { grade: 2, label: "Good", key: "3" },
  { grade: 3, label: "Easy", key: "4" },
];

export type Schedule = Pick<Topic, "due_on" | "interval_days" | "reps" | "lapses"> & { ease: number };

const MIN_EASE = 1.3;
const MAX_EASE = 5;
const MAX_INTERVAL = 365;
const round2 = (n: number) => Math.round(n * 100) / 100;
const clampEase = (e: number) => round2(Math.min(MAX_EASE, Math.max(MIN_EASE, e)));

/**
 * The next schedule after a review on `today`.
 * - Again: start over (due tomorrow), ease −0.2, counts a lapse.
 * - Hard: a little longer than last time, ease −0.15.
 * - Good: 1 day, then 6, then interval × ease.
 * - Easy: like Good but longer (4 days first, × ease × 1.3), ease +0.15.
 * Reviewing early is allowed; the interval grows from the time actually waited.
 */
export function schedule(t: Pick<Topic, "due_on" | "interval_days" | "ease" | "reps" | "lapses">, grade: Grade, today: string): Schedule {
  const ease = Number(t.ease);
  // If reviewed before it was due, only the days actually waited count.
  const waited = t.reps === 0 ? 0 : Math.max(1, Math.min(t.interval_days, t.interval_days - daysBetween(today, t.due_on)));
  let interval: number;
  let nextEase = ease;
  let reps = t.reps + 1;
  let lapses = t.lapses;
  if (grade === 0) {
    interval = 1;
    nextEase = ease - 0.2;
    reps = 0;
    if (t.reps > 0) lapses++;
  } else if (grade === 1) {
    interval = t.reps === 0 ? 1 : Math.max(waited + 1, Math.round(waited * 1.2));
    nextEase = ease - 0.15;
  } else if (grade === 2) {
    interval = t.reps === 0 ? 1 : t.reps === 1 ? 6 : Math.max(waited + 1, Math.round(waited * ease));
  } else {
    interval = t.reps === 0 ? 4 : t.reps === 1 ? 8 : Math.max(waited + 2, Math.round(waited * ease * 1.3));
    nextEase = ease + 0.15;
  }
  interval = Math.min(MAX_INTERVAL, interval);
  return { due_on: addDaysIso(today, interval), interval_days: interval, ease: clampEase(nextEase), reps, lapses };
}

/** "1d", "6d", "3w", "4mo": shown on the grade buttons. */
export function shortInterval(days: number): string {
  if (days < 14) return `${days}d`;
  if (days < 60) return `${Math.round(days / 7)}w`;
  if (days < 365) return `${Math.round(days / 30)}mo`;
  return `${Math.round((days / 365) * 10) / 10}y`;
}

/** Topics to review today: learning, due today or earlier; most overdue first, then the ones forgotten most. */
export function dueQueue(topics: Topic[], today: string, subjectId?: string): Topic[] {
  return topics
    .filter((t) => t.status === "learning" && t.due_on <= today && (!subjectId || t.subject_id === subjectId))
    .sort((a, b) => a.due_on.localeCompare(b.due_on) || b.lapses - a.lapses || a.created_at.localeCompare(b.created_at));
}

/** "Due", "Due 3 days ago", "Tomorrow", "In 6 days", "Paused". */
export function nextLabel(t: Topic, today: string): string {
  if (t.status === "paused") return "Paused";
  if (t.status === "mastered") return "Mastered";
  const d = daysBetween(today, t.due_on);
  if (d < -1) return `Due ${-d} days ago`;
  if (d === -1) return "Due since yesterday";
  if (d === 0) return "Due today";
  if (d === 1) return "Tomorrow";
  if (d < 14) return `In ${d} days`;
  return `In ${shortInterval(d)}`;
}

/** Minutes studied in the 7 days ending today. */
export const minutesThisWeek = (sessions: StudySession[], today: string) => sessions.filter((s) => s.studied_on > addDaysIso(today, -7) && s.studied_on <= today).reduce((n, s) => n + s.minutes, 0);

/** Share of reviews in the last 30 days that weren't "Again": how much you remember. */
export function retention(reviews: Review[], now = Date.now()): number | null {
  const recent = reviews.filter((r) => now - Date.parse(r.reviewed_at) <= 30 * 86_400_000);
  return recent.length ? recent.filter((r) => r.grade > 0).length / recent.length : null;
}

/**
 * The end of a review session, in words: what was remembered, whether
 * anything else is due today, and the run of days with reviews (`run`
 * counts today once this session is saved).
 */
export function sessionWrap(grades: number[], dueLeft: number, run: { current: number; best: number }): { title: string; lines: string[]; clear: boolean } {
  const again = grades.filter((g) => g === 0).length;
  const n = grades.length;
  const title = n === 0 ? "Nothing reviewed" : again === 0 ? (n === 1 ? "Remembered it" : `All ${n} remembered`) : `Reviewed ${n} topic${n === 1 ? "" : "s"}`;
  const lines = [again ? `${again} to see again tomorrow. The rest come back when they’re due.` : "They come back when they’re due, a little further apart each time."];
  const clear = n > 0 && dueLeft === 0;
  if (clear) lines.push("Nothing else is due today.");
  else if (dueLeft > 0) lines.push(`${dueLeft} more due today, whenever you’re ready.`);
  if (run.current >= 2) lines.push(run.best >= 3 && run.current >= run.best ? `${run.current} days of reviews in a row, your longest yet.` : `${run.current} days of reviews in a row.`);
  return { title, lines, clear };
}

/** Local days with at least one review. */
export const reviewDays = (reviews: Pick<Review, "reviewed_at">[]) => reviews.map((r) => isoDay(new Date(r.reviewed_at)));
