// The weekly review: what happened in one Monday–Sunday week across the
// PersonalOS modules. Modules that aren't set up come in as undefined and
// are left out. Days are local "YYYY-MM-DD"; timestamps count on their local day.
import { addDaysIso, isoDay } from "./dates";
import type { Note, Task } from "./db";
import { duration, lastSevenDays, type FocusSession } from "./focus";
import { daysOf, thisWeekCount, weekStart, type Habit, type HabitLog } from "./habits";
import type { Review, StudySession } from "./learning";
import type { Source } from "./library";
import { moodSummary, type Checkin, type Worry } from "./mind";
import { cents, type Account, type Txn } from "./money";
import type { GoodThing, Identity, LifeValue } from "./self";
import { isOpen } from "./tasks";

export type WeekInput = {
  tasks?: Task[];
  habits?: { habits: Habit[]; logs: HabitLog[] };
  focus?: FocusSession[];
  money?: { accounts: Account[]; txns: Txn[] };
  learning?: { reviews: Review[]; sessions: StudySession[] };
  library?: Source[];
  mind?: { checkins: Checkin[]; good?: GoodThing[]; worries?: Worry[] };
  self?: { identities: Identity[]; values: LifeValue[] };
};

export type WeekReview = {
  monday: string;
  sunday: string;
  days: string[];
  tasks?: { done: Task[]; added: number; carried: Task[] };
  /** Each habit's week, with whether it was done on each of the seven days. */
  habits?: { habit: Habit; done: number; goal: number; byDay: boolean[] }[];
  focus?: { minutes: number; perDay: { day: string; minutes: number }[]; sessions: number };
  money?: { currency: string; income: number; spending: number }[];
  learning?: { reviews: number; remembered: number | null; minutes: number };
  library?: { finished: Source[]; started: Source[] };
  mind?: { checkins: number; average: number | null; feelings: string[]; good: number; wins: GoodThing[]; lettingGo: number };
  /** "I'm someone who…" statements, with the linked habit's week when there is one. */
  identities?: { identity: Identity; value: string | null; habit: { name: string; done: number; goal: number } | null }[];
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
      .map((h) => {
        const logged = daysOf(h.id, logs);
        return { habit: h, done: upTo < monday ? 0 : thisWeekCount(h, logged, upTo), goal: h.cadence === "daily" ? elapsed : h.times_per_week, byDay: days.map((d) => (logged.get(d) ?? 0) >= h.target) };
      });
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
  if (input.mind) {
    const m = moodSummary(input.mind.checkins, monday, sunday);
    const good = (input.mind.good ?? []).filter((g) => inWeek(g.day));
    r.mind = {
      checkins: m.count,
      average: m.average,
      feelings: m.feelings,
      good: good.filter((g) => g.kind === "good").length,
      wins: good.filter((g) => g.kind === "win"),
      lettingGo: (input.mind.worries ?? []).filter((w) => w.status === "let_go" && w.resolved_at && inWeek(localDay(w.resolved_at))).length,
    };
  }

  if (input.self) {
    const values = new Map(input.self.values.map((v) => [v.id, v.name]));
    r.identities = input.self.identities
      .filter((i) => !i.archived_at)
      .sort((a, b) => a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at))
      .map((identity) => {
        const h = identity.habit_id ? r.habits?.find((x) => x.habit.id === identity.habit_id) : undefined;
        return { identity, value: (identity.value_id && values.get(identity.value_id)) || null, habit: h ? { name: h.habit.name, done: h.done, goal: h.goal } : null };
      });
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

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const list = (parts: string[]) => (parts.length <= 1 ? parts.join("") : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`);

/**
 * The week in one sentence, from its best bits: "This week you finished 12
 * tasks (4 more than the week before), kept 3 of 4 habits on track and
 * focused for 5 h." A quiet week is said kindly.
 */
export function weekSentence(week: WeekReview, prev: WeekReview | null, current: boolean, max = 4): string {
  const parts: string[] = [];
  const done = week.tasks?.done.length ?? 0;
  if (done) {
    const diff = done - (prev?.tasks?.done.length ?? done);
    parts.push(`finished ${count(done, "task")}${diff > 0 ? ` (${diff} more than the week before)` : ""}`);
  }
  const habits = (week.habits ?? []).filter((h) => h.goal > 0);
  const onTrack = habits.filter((h) => h.done >= h.goal).length;
  if (habits.length && onTrack) parts.push(onTrack === habits.length ? (habits.length === 1 ? "kept your habit on track" : `kept all ${habits.length} habits on track`) : `kept ${onTrack} of ${habits.length} habits on track`);
  if (week.focus?.minutes) parts.push(`focused for ${duration(week.focus.minutes)}`);
  if (week.mind?.good) parts.push(`wrote down ${count(week.mind.good, "good thing")}`);
  if (week.mind?.checkins) parts.push(`checked in on ${count(week.mind.checkins, "day")}`);
  const finished = week.library?.finished ?? [];
  if (finished.length) parts.push(finished.length === 1 ? `finished “${finished[0].title}”` : `finished ${finished.length} books and articles`);
  if (week.learning?.reviews) parts.push(`did ${count(week.learning.reviews, "review")}`);
  if (!parts.length) return current ? "Nothing logged yet this week. There’s still time, and rest counts too." : "A quiet week. Rest counts too.";
  return `${current ? "So far this week, you" : "This week you"} ${list(parts.slice(0, max))}.`;
}
