// The Today screen's plan: what's due across the PersonalOS modules, from
// whatever each module returned. A module that isn't set up (its migration
// not run yet) comes in as undefined and is left out.
import { expand, type CalEvent, type EventException, type Occurrence } from "./calendar";
import type { Task } from "./db";
import { lastSevenDays, type FocusSession } from "./focus";
import { daysOf, dueToday, isDone, type Habit, type HabitLog } from "./habits";
import { dueQueue, type Topic } from "./learning";
import { shoppingList, warranties, type Item } from "./inventory";
import { compareTasks, isOpen } from "./tasks";

export type TodayInput = {
  tasks?: Task[];
  calendar?: { events: CalEvent[]; exceptions: EventException[] };
  habits?: { habits: Habit[]; logs: HabitLog[] };
  topics?: Topic[];
  focus?: FocusSession[];
  items?: Item[];
};

export type TodayPlan = {
  tasks?: { list: Task[]; overdue: number; total: number };
  events?: Occurrence[];
  habits?: { left: Habit[]; done: number; total: number };
  reviews?: number;
  focusMin?: number;
  /** Inventory: warranties ending within two weeks (or just ended), and items low on stock. */
  home?: { warranties: number; low: number };
  /** Nothing left anywhere. */
  clear: boolean;
};

export function todayPlan(input: TodayInput, today: string, now = Date.now(), maxTasks = 6): TodayPlan {
  const plan: TodayPlan = { clear: true };
  if (input.tasks) {
    const due = input.tasks.filter((t) => isOpen(t) && t.due_on !== null && t.due_on <= today).sort(compareTasks);
    plan.tasks = { list: due.slice(0, maxTasks), overdue: due.filter((t) => t.due_on! < today).length, total: due.length };
    if (due.length) plan.clear = false;
  }
  if (input.calendar) {
    // Timed events that are already over stay listed (greyed by the screen) so the day reads in full.
    plan.events = expand(input.calendar.events, input.calendar.exceptions, today, today);
  }
  if (input.habits) {
    const { habits, logs } = input.habits;
    const left = habits.filter((h) => dueToday(h, daysOf(h.id, logs), today));
    plan.habits = { left, done: habits.filter((h) => isDone(h, daysOf(h.id, logs), today)).length, total: habits.length };
    if (left.some((h) => h.cadence === "daily")) plan.clear = false;
  }
  if (input.topics) {
    plan.reviews = dueQueue(input.topics, today).length;
    if (plan.reviews) plan.clear = false;
  }
  if (input.items) plan.home = { warranties: warranties(input.items, today, 14).filter((w) => w.days >= -7).length, low: shoppingList(input.items).length };
  if (input.focus) plan.focusMin = lastSevenDays(input.focus, today, now).at(-1)?.minutes ?? 0;
  return plan;
}

/**
 * How much of today is done, for the ring: tasks finished today plus habits
 * done, out of those plus what's still due. Undefined when there's nothing
 * to count.
 */
export function dayProgress(input: TodayInput, plan: TodayPlan, today: string): { done: number; total: number } | undefined {
  const localDay = (iso: string) => {
    const d = new Date(iso);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };
  const tasksDone = (input.tasks ?? []).filter((t) => t.status === "done" && t.completed_at && localDay(t.completed_at) === today).length;
  const habitsDone = plan.habits?.done ?? 0;
  const done = tasksDone + habitsDone;
  const total = done + (plan.tasks?.total ?? 0) + (plan.habits?.left.length ?? 0);
  return total ? { done, total } : undefined;
}
