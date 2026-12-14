// The weekly review: what happened in one Monday–Sunday week across the
// PersonalOS modules. Modules that aren't set up come in as undefined and
// are left out. Days are local "YYYY-MM-DD"; timestamps count on their local day.
import { addDaysIso, isoDay } from "./dates";
import type { Note, Task } from "./db";
import { lastSevenDays, type FocusSession } from "./focus";
import { daysOf, thisWeekCount, weekStart, type Habit, type HabitLog } from "./habits";
import type { Review, StudySession } from "./learning";
import type { Source } from "./library";
import { cents, type Account, type Txn } from "./money";
import { isOpen } from "./tasks";

export type WeekInput = {
  tasks?: Task[];
  habits?: { habits: Habit[]; logs: HabitLog[] };
  focus?: FocusSession[];
  money?: { accounts: Account[]; txns: Txn[] };
  learning?: { reviews: Review[]; sessions: StudySession[] };
  library?: Source[];
};

export type WeekReview = {
  monday: string;
  sunday: string;
  days: string[];
  tasks?: { done: Task[]; added: number; carried: Task[] };
  habits?: { habit: Habit; done: number; goal: number }[];
  focus?: { minutes: number; perDay: { day: string; minutes: number }[]; sessions: number };
  money?: { currency: string; income: number; spending: number }[];
  learning?: { reviews: number; remembered: number | null; minutes: number };
  library?: { finished: Source[]; started: Source[] };
};

const localDay = (ts: string) => isoDay(new Date(ts));

export function weekReview(input: WeekInput, anyDay: string, today: string, now = Date.now()): WeekReview {
  const monday = weekStart(anyDay);
  const sunday = addDaysIso(monday, 6);
  const days = Array.from({ length: 7 }, (_, i) => addDaysIso(monday, i));
  const inWeek = (day: string | null | undefined) => !!day && day >= monday && day <= sunday;
  // For the current week, only the days so far count toward goals.
  const upTo = today < sunday ? today : sunday;
  const r: WeekReview = { monday, sunday, days };

  if (input.tasks) {
    const tasks = input.tasks;
    r.tasks = {
      done: tasks.filter((t) => t.status === "done" && t.completed_at && inWeek(localDay(t.completed_at))).sort((a, b) => a.completed_at!.localeCompare(b.completed_at!)),
      added: tasks.filter((t) => inWeek(localDay(t.created_at))).length,
      // Due by the end of the week and still open: what to carry into the next.
      carried: tasks.filter((t) => isOpen(t) && t.due_on !== null && t.due_on <= upTo).sort((a, b) => a.due_on!.localeCompare(b.due_on!)),
    };
  }

  if (input.habits) {
    const { habits, logs } = input.habits;
    const elapsed = upTo < monday ? 0 : days.filter((d) => d <= upTo).length;
    r.habits = habits
      .filter((h) => localDay(h.created_at) <= sunday)
      .map((h) => ({ habit: h, done: upTo < monday ? 0 : thisWeekCount(h, daysOf(h.id, logs), upTo), goal: h.cadence === "daily" ? elapsed : h.times_per_week }));
  }

  if (input.focus) {
    const perDay = lastSevenDays(input.focus, sunday, now);
    r.focus = { minutes: perDay.reduce((n, d) => n + d.minutes, 0), perDay, sessions: input.focus.filter((s) => inWeek(localDay(s.started_at))).length };
  }

  if (input.money) {
    const currencyOf = new Map(input.money.accounts.map((a) => [a.id, a.currency]));
    const by = new Map<string, { income: number; spending: number }>();
    for (const t of input.money.txns) {
      // Transfers move money between your own accounts: neither income nor spending.
      if (t.transfer_id || !inWeek(t.date)) continue;
      const currency = currencyOf.get(t.account_id);
      if (!currency) continue;
      const row = by.get(currency) ?? { income: 0, spending: 0 };
      const c = cents(t.amount);
      if (c > 0) row.income += c;
      else row.spending -= c;
      by.set(currency, row);
    }
    r.money = [...by].map(([currency, v]) => ({ currency, ...v })).sort((a, b) => b.spending + b.income - (a.spending + a.income));
  }

  if (input.learning) {
    const reviews = input.learning.reviews.filter((x) => inWeek(localDay(x.reviewed_at)));
    r.learning = {
      reviews: reviews.length,
      remembered: reviews.length ? reviews.filter((x) => x.grade > 0).length / reviews.length : null,
      minutes: input.learning.sessions.filter((s) => inWeek(s.studied_on)).reduce((n, s) => n + s.minutes, 0),
    };
  }

  if (input.library) {
    r.library = { finished: input.library.filter((s) => s.status === "done" && inWeek(s.finished_on)), started: input.library.filter((s) => inWeek(s.started_on)) };
  }
  return r;
}

/** "7 – 13 Dec 2026", "29 Dec 2026 – 4 Jan 2027". */
export function weekLabel(monday: string): string {
  const sunday = addDaysIso(monday, 6);
  const [a, b] = [monday, sunday].map((d) => new Date(`${d}T00:00`));
  const full = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  if (a.getFullYear() !== b.getFullYear()) return `${full(a)} – ${full(b)}`;
  if (a.getMonth() !== b.getMonth()) return `${a.toLocaleDateString("en-GB", { day: "numeric", month: "short" })} – ${full(b)}`;
  return `${a.getDate()} – ${full(b)}`;
}

export const REVIEW_FOLDER = "Reviews";
export const reviewTitle = (monday: string) => `Week of ${new Date(`${monday}T00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}`;
export const REVIEW_TEMPLATE = "## What went well\n\n\n## What didn’t\n\n\n## Next week’s focus\n\n";

/** This week's reflection note, if it was written. */
export const findReview = (notes: Note[], monday: string) => notes.find((n) => n.folder === REVIEW_FOLDER && n.title === reviewTitle(monday));
