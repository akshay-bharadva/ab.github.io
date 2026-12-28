import { describe, expect, it } from "vitest";
import type { Note, Task } from "./db";
import type { FocusSession } from "./focus";
import type { Habit, HabitLog } from "./habits";
import type { Review } from "./learning";
import type { Source } from "./library";
import type { Account, Txn } from "./money";
import { findReview, reviewTitle, weekLabel, weekReview, weekSentence, type WeekReview } from "./weekly";

// Week of Mon 7 – Sun 13 Dec 2026; "today" is the following Monday unless said otherwise.
const MON = "2026-12-07";
const TODAY = "2026-12-14";
const at = (day: string, time = "12:00") => new Date(`${day}T${time}:00`).toISOString();
let n = 0;
const task = (over: Partial<Task>): Task => ({ id: `t${++n}`, title: `T${n}`, notes_md: "", project_id: null, status: "todo", priority: 4, due_on: null, due_time: null, estimate_min: null, tags: [], completed_at: null, created_at: at("2026-12-01"), updated_at: "", archived_at: null, ...over });

describe("weekReview", () => {
  it("finds the week from any day in it", () => {
    const r = weekReview({}, "2026-12-10", TODAY);
    expect([r.monday, r.sunday, r.days.length]).toEqual([MON, "2026-12-13", 7]);
    expect(r.tasks).toBeUndefined();
  });

  it("counts tasks finished and added in the week, and what's still open", () => {
    const done = task({ status: "done", completed_at: at("2026-12-09") });
    const doneBefore = task({ status: "done", completed_at: at("2026-12-06") });
    const added = task({ created_at: at("2026-12-08"), due_on: "2026-12-20" });
    const overdue = task({ due_on: "2026-12-11" });
    const r = weekReview({ tasks: [done, doneBefore, added, overdue] }, MON, TODAY);
    expect(r.tasks!.done).toEqual([done]);
    expect(r.tasks!.added).toBe(1);
    expect(r.tasks!.carried).toEqual([overdue]);
  });

  it("scores habits against the days so far in the current week", () => {
    const daily: Habit = { id: "h1", name: "Read", color: "blue", cadence: "daily", times_per_week: 7, target: 1, unit: "", sort_order: 0, created_at: at("2026-11-01"), updated_at: "", archived_at: null };
    const weekly: Habit = { ...daily, id: "h2", name: "Gym", cadence: "weekly", times_per_week: 3 };
    const log = (habit_id: string, day: string): HabitLog => ({ id: `${habit_id}${day}`, habit_id, day, value: 1, created_at: "", updated_at: "" });
    const logs = [log("h1", "2026-12-07"), log("h1", "2026-12-08"), log("h2", "2026-12-08")];
    // Wednesday of that week: 3 days so far.
    const r = weekReview({ habits: { habits: [daily, weekly], logs } }, MON, "2026-12-09");
    expect(r.habits!.map((h) => [h.habit.name, h.done, h.goal])).toEqual([
      ["Read", 2, 3],
      ["Gym", 1, 3],
    ]);
    expect(r.habits![0].byDay).toEqual([true, true, false, false, false, false, false]);
    // A finished week counts all seven days.
    expect(weekReview({ habits: { habits: [daily], logs } }, MON, TODAY).habits![0].goal).toBe(7);
  });

  it("adds up focus by day", () => {
    const s = (day: string, min: number): FocusSession => ({ id: day, task_id: null, kind: "pomodoro", planned_min: min, started_at: at(day, "09:00"), ended_at: new Date(Date.parse(at(day, "09:00")) + min * 60_000).toISOString(), note: "", created_at: "", updated_at: "" });
    const r = weekReview({ focus: [s("2026-12-07", 25), s("2026-12-09", 50), s("2026-12-14", 25)] }, MON, TODAY);
    expect(r.focus!.minutes).toBe(75);
    expect(r.focus!.sessions).toBe(2);
    expect(r.focus!.perDay.map((d) => d.minutes)).toEqual([25, 0, 50, 0, 0, 0, 0]);
  });

  it("splits money in and out per currency, leaving transfers out", () => {
    const acc = (id: string, currency: string) => ({ id, currency }) as Account;
    const tx = (account_id: string, date: string, amount: string, transfer_id: string | null = null) => ({ id: `${account_id}${date}${amount}`, account_id, date, amount, transfer_id }) as Txn;
    const r = weekReview({ money: { accounts: [acc("a", "EUR"), acc("b", "USD")], txns: [tx("a", "2026-12-08", "-12.50"), tx("a", "2026-12-09", "2000"), tx("a", "2026-12-10", "-500", "x"), tx("b", "2026-12-11", "-3"), tx("a", "2026-12-14", "-99")] } }, MON, TODAY);
    expect(r.money).toEqual([
      { currency: "EUR", income: 200000, spending: 1250 },
      { currency: "USD", income: 0, spending: 300 },
    ]);
  });

  it("sums learning and library activity", () => {
    const rev = (grade: number, day: string) => ({ id: `${grade}${day}`, topic_id: "t", grade, interval_days: 1, created_at: "", reviewed_at: at(day) }) as Review;
    const book = (over: Partial<Source>) => ({ id: `s${++n}`, status: "reading", started_on: null, finished_on: null, ...over }) as Source;
    const finished = book({ status: "done", started_on: "2026-11-01", finished_on: "2026-12-12" });
    const started = book({ started_on: "2026-12-08" });
    const r = weekReview(
      {
        learning: { reviews: [rev(2, "2026-12-08"), rev(0, "2026-12-09"), rev(3, "2026-12-15")], sessions: [{ studied_on: "2026-12-10", minutes: 30 }, { studied_on: "2026-12-01", minutes: 99 }] as never },
        library: [finished, started, book({ started_on: "2026-10-01" })],
      },
      MON,
      TODAY,
    );
    expect(r.learning).toEqual({ reviews: 2, remembered: 0.5, minutes: 30 });
    expect(r.library).toEqual({ finished: [finished], started: [started] });
  });
});

describe("weekReview: mind and who you want to be", () => {
  const ci = (day: string, mood: number, feelings: string[] = []) => ({ id: day, day, mood, energy: null, feelings, note: "", created_at: "", updated_at: "" });
  const good = (day: string, kind: "good" | "win" | "kind_words", text = "x") => ({ id: `${day}${kind}${text}`, kind, day, text, source: "", created_at: "", updated_at: "" });
  it("summarises check-ins, good things, wins and worries let go", () => {
    const r = weekReview(
      {
        mind: {
          checkins: [ci("2026-12-07", 2, ["tired"]), ci("2026-12-09", 4, ["tired", "calm"]), ci("2026-12-14", 5)],
          good: [good("2026-12-07", "good"), good("2026-12-08", "good"), good("2026-12-08", "win", "Gave the talk"), good("2026-12-06", "win")],
          worries: [
            { id: "w1", text: "a", status: "let_go", task_id: null, note: "", resolved_at: at("2026-12-10"), created_at: "", updated_at: "" },
            { id: "w2", text: "b", status: "parked", task_id: null, note: "", resolved_at: null, created_at: "", updated_at: "" },
          ],
        },
      },
      MON,
      TODAY,
    );
    expect(r.mind).toMatchObject({ checkins: 2, average: 3, feelings: ["tired", "calm"], good: 2, lettingGo: 1 });
    expect(r.mind!.wins.map((w) => w.text)).toEqual(["Gave the talk"]);
  });

  it("puts each identity next to its value and its habit's week", () => {
    const habit: Habit = { id: "h1", name: "Walk", color: "green", cadence: "weekly", times_per_week: 3, target: 1, unit: "", sort_order: 0, created_at: at("2026-11-01"), updated_at: "", archived_at: null };
    const logs: HabitLog[] = [{ id: "l1", habit_id: "h1", day: "2026-12-08", value: 1, created_at: "", updated_at: "" }];
    const id = (over: object) => ({ id: "i", statement: "s", value_id: null, habit_id: null, sort_order: 0, created_at: "", updated_at: "", archived_at: null, ...over });
    const r = weekReview(
      {
        habits: { habits: [habit], logs },
        self: {
          values: [{ id: "v1", name: "Health", why: "", sort_order: 0, created_at: "", updated_at: "", archived_at: null }],
          identities: [id({ id: "a", statement: "moves every day", value_id: "v1", habit_id: "h1" }), id({ id: "b", statement: "listens", sort_order: 1 }), id({ id: "c", archived_at: "x" })],
        },
      },
      MON,
      TODAY,
    );
    expect(r.identities).toEqual([
      expect.objectContaining({ value: "Health", habit: { name: "Walk", done: 1, goal: 3 } }),
      expect.objectContaining({ value: null, habit: null }),
    ]);
  });
});

describe("labels and the reflection note", () => {
  it("labels weeks compactly", () => {
    expect(weekLabel(MON)).toBe("7 – 13 Dec 2026");
    expect(weekLabel("2026-11-30")).toBe("30 Nov – 6 Dec 2026");
    expect(weekLabel("2026-12-28")).toBe("28 Dec 2026 – 3 Jan 2027");
  });
  it("finds the week's note by folder and title", () => {
    const note = { folder: "Reviews", title: reviewTitle(MON) } as Note;
    expect(reviewTitle(MON)).toBe("Week of 7 Dec 2026");
    expect(findReview([{ folder: "", title: reviewTitle(MON) } as Note, note], MON)).toBe(note);
  });
});

describe("the week in a sentence", () => {
  const base = { monday: "2026-12-07", sunday: "2026-12-13", days: [] };
  const tasks = (n: number) => ({ done: Array.from({ length: n }, (_, i) => ({ id: `t${i}` }) as Task), added: 0, carried: [] });
  const habit = (done: number, goal: number) => ({ habit: { id: `h${done}${goal}` } as Habit, done, goal, byDay: [] });

  it("picks the best bits and compares tasks with the week before", () => {
    const week = { ...base, tasks: tasks(12), habits: [habit(7, 7), habit(3, 3), habit(1, 7), habit(0, 3)], focus: { minutes: 300, perDay: [], sessions: 4 } } as WeekReview;
    expect(weekSentence(week, { ...base, tasks: tasks(8) } as WeekReview, false)).toBe("This week you finished 12 tasks (4 more than the week before), kept 2 of 4 habits on track and focused for 5 h.");
  });
  it("says it simply when there's one thing, and so far for this week", () => {
    expect(weekSentence({ ...base, tasks: tasks(1) } as WeekReview, null, true)).toBe("So far this week, you finished 1 task.");
    expect(weekSentence({ ...base, habits: [habit(2, 2)] } as WeekReview, null, true)).toBe("So far this week, you kept your habit on track.");
  });
  it("is kind about a quiet week", () => {
    expect(weekSentence({ ...base, tasks: tasks(0) } as WeekReview, null, false)).toBe("A quiet week. Rest counts too.");
  });
  it("keeps to a few things", () => {
    const busy = { ...base, tasks: tasks(2), focus: { minutes: 30, perDay: [], sessions: 1 }, mind: { checkins: 5, average: 3, feelings: [], good: 3, wins: [], lettingGo: 0 }, learning: { reviews: 9, remembered: null, minutes: 0 } } as WeekReview;
    expect(weekSentence(busy, null, false)).toBe("This week you finished 2 tasks, focused for 30 min, wrote down 3 good things and checked in on 5 days.");
  });
});
