import { describe, expect, it } from "vitest";
import { describeDraft, parseCapture, type CaptureContext } from "./capture";

// Thursday 24 December 2026, morning.
const NOW = new Date(2026, 11, 24, 9, 15);
const CTX: CaptureContext = {
  projects: [{ id: "p-home", name: "Home" }, { id: "p-cyber", name: "Cybersecurity" }],
  accounts: [
    { id: "a-cibc", name: "CIBC Chequing", sort_order: 1 },
    { id: "a-visa", name: "CIBC Visa", sort_order: 3 },
    { id: "a-rbc", name: "RBC Chequing", sort_order: 4 },
    { id: "a-mc", name: "RBC Mastercard", sort_order: 6 },
  ],
  categories: [
    { id: "c-coffee", name: "Coffee", kind: "expense" },
    { id: "c-eat", name: "Eating out", kind: "expense" },
    { id: "c-groc", name: "Groceries", kind: "expense" },
    { id: "c-gym", name: "Gym", kind: "expense" },
    { id: "c-free", name: "Freelance (Upwork)", kind: "income" },
    { id: "c-old", name: "Old", kind: "expense", archived_at: "2026-01-01" },
  ],
  habits: [
    { id: "h-water", name: "Drink water", target: 8, unit: "glasses" },
    { id: "h-read", name: "Read", target: 20, unit: "min" },
    { id: "h-gym", name: "Gym", target: 1, unit: "" },
    { id: "h-self", name: "Work on myself (reflect 5 min)", target: 1, unit: "" },
  ],
  calendars: [{ id: "k-routine", name: "Routine", sort_order: 2 }, { id: "k-personal", name: "Personal", sort_order: 1 }, { id: "k-health", name: "Health", sort_order: 3 }],
};
const first = (s: string, ctx = CTX) => parseCapture(s, NOW, ctx)[0];
const kinds = (s: string) => parseCapture(s, NOW, CTX).map((d) => d.kind);

describe("parseCapture", () => {
  it("returns nothing for an empty line", () => {
    expect(parseCapture("   ", NOW, CTX)).toEqual([]);
    expect(parseCapture("task:", NOW, CTX)).toEqual([]);
  });

  it("makes anything it can't place a task, with the quick-add details", () => {
    expect(first("Renew passport tmrw p2 #admin +home")).toMatchObject({ kind: "task", title: "Renew passport", due_on: "2026-12-25", priority: 2, tags: ["admin"], project_id: "p-home", project: "Home" });
    expect(first("Buy cat litter")).toMatchObject({ kind: "task", title: "Buy cat litter", due_on: null, project_id: null });
  });

  it("reads spending, finding the category and account", () => {
    expect(first("$6 latte")).toMatchObject({ kind: "expense", amount: 6, payee: "Latte", category_id: "c-coffee", account_id: "a-cibc", date: "2026-12-24" });
    expect(first("spent 54.20 on groceries at Costco visa")).toMatchObject({ kind: "expense", amount: 54.2, payee: "Groceries at Costco", category_id: "c-groc", account_id: "a-visa" });
    expect(first("lunch 18$ rbc mastercard")).toMatchObject({ kind: "expense", amount: 18, payee: "Lunch", category_id: "c-eat", account_id: "a-mc" });
  });

  it("falls back to your most recent account, then the first one", () => {
    expect(first("$5 snack", { ...CTX, recentAccountId: "a-rbc" })).toMatchObject({ account_id: "a-rbc" });
    // "chequing" alone fits two accounts: no guess from the text.
    expect(first("$5 chequing fee")).toMatchObject({ account_id: "a-cibc" });
  });

  it("reads income from a plus sign or the words", () => {
    expect(first("+$300 Upwork logo job")).toMatchObject({ kind: "income", amount: 300, category_id: "c-free" });
    expect(first("got paid 1800")).toMatchObject({ kind: "income", amount: 1800 });
    expect(kinds("$6 latte")).not.toContain("income");
  });

  it("logs a habit when the line is just the habit", () => {
    expect(first("water")).toMatchObject({ kind: "habit", habit_id: "h-water", add: 1 });
    expect(first("drank 2 glasses water")).toMatchObject({ kind: "habit", habit_id: "h-water", add: 2 });
    expect(first("read 30 min")).toMatchObject({ kind: "habit", habit_id: "h-read", add: 30 });
    expect(first("went to the gym")).toMatchObject({ kind: "habit", habit_id: "h-gym" });
  });

  it("treats a habit with a plan or a date as a task", () => {
    expect(first("gym tomorrow")).toMatchObject({ kind: "task", due_on: "2026-12-25" });
    expect(first("read the security+ objectives")).toMatchObject({ kind: "task" });
    // "work", "on", "myself" are too common to name a habit.
    expect(first("work on the report")).toMatchObject({ kind: "task" });
  });

  it("puts a timed plan with someone or a meeting on the calendar", () => {
    expect(first("Lunch with Priya fri 12:30pm")).toMatchObject({ kind: "event", title: "Lunch with Priya", day: "2026-12-25", time: "12:30", calendar_id: "k-personal" });
    expect(first("dentist jan 5 at 3pm health")).toMatchObject({ kind: "event", day: "2027-01-05", time: "15:00", calendar_id: "k-health" });
    // A time alone stays a task with a time.
    expect(first("call bank 2pm")).toMatchObject({ kind: "task", due_time: "14:00" });
  });

  it("parks worries and keeps good things", () => {
    expect(first("what if I don't pass Security+")).toMatchObject({ kind: "worry", text: "What if I don't pass Security+" });
    expect(first("worried about rent next month")).toMatchObject({ kind: "worry" });
    expect(first("grateful for a quiet morning")).toMatchObject({ kind: "good", win: false });
    expect(first("today I finished the Cisco module")).toMatchObject({ kind: "good", win: true });
  });

  it("obeys a prefix over any guess", () => {
    expect(first("worry: $6 latte")).toMatchObject({ kind: "worry", text: "$6 latte" });
    expect(first("note: water heater model is AO Smith 40 gal")).toMatchObject({ kind: "note", title: "Water heater model is AO Smith 40 gal" });
    expect(first("jot: felt calm on the drive")).toMatchObject({ kind: "journal", text: "felt calm on the drive" });
    expect(first("event: gym fri 5:30pm")).toMatchObject({ kind: "event", time: "17:30" });
    expect(first("task: water")).toMatchObject({ kind: "task", title: "water" });
  });

  it("offers every other kind the line could be, best first", () => {
    expect(kinds("Buy cat litter")).toEqual(["task", "journal", "note", "worry", "good"]);
    expect(kinds("call bank 2pm")).toEqual(["task", "event", "journal", "note", "worry", "good"]);
    expect(kinds("$6 latte")[0]).toBe("expense");
    expect(kinds("water")).toEqual(["habit", "task", "journal", "note", "worry", "good"]);
  });

  it("splits a long note into a title and the full text", () => {
    const long = "note: idea for a post about how I organised eight hundred bookmarks with a local model and what went wrong along the way";
    const d = first(long);
    expect(d.kind).toBe("note");
    if (d.kind === "note") {
      expect(d.title.length).toBeLessThanOrEqual(80);
      expect(d.body).toContain("what went wrong");
    }
  });

  it("describes a draft for the chip", () => {
    expect(describeDraft(first("$6 latte"), "2026-12-24")).toEqual({ kind: "Expense", detail: "$6.00 · Latte · Coffee · CIBC Chequing" });
    expect(describeDraft(first("Renew passport tmrw +home"), "2026-12-24")).toEqual({ kind: "Task", detail: "Renew passport · Tomorrow · +Home" });
    expect(describeDraft(first("water"), "2026-12-24")).toEqual({ kind: "Habit", detail: "Drink water +1 glasses" });
  });
});
