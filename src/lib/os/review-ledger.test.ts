import { describe, expect, it } from "vitest";
import { ledgerRows, type LedgerRow } from "./review-ledger";
import type { WeekReview } from "./weekly";

const base = (): WeekReview => ({ monday: "2026-12-28", sunday: "2027-01-03", days: [] });
const task = (title: string) => ({ id: title, title }) as never;
const row = (rows: LedgerRow[], key: string) => rows.find((r) => r.key === key)!;

const full = (): WeekReview => ({
  ...base(),
  tasks: { done: [task("Buy flowers"), task("Pay rent")], added: 15, carried: [task("Ritual started")] },
  focus: { minutes: 0, perDay: [], sessions: 0 },
  habits: [
    { habit: { id: "h1", name: "Gym" } as never, done: 1, goal: 3, byDay: [] },
    { habit: { id: "h2", name: "Water" } as never, done: 0, goal: 3, byDay: [] },
  ],
  learning: { reviews: 0, remembered: null, minutes: 0 },
  money: [
    { currency: "EUR", income: 420000, spending: 100350 },
    { currency: "CAD", income: 0, spending: 450 },
  ],
  library: { finished: [], started: [] },
  mind: { checkins: 0, average: null, feelings: [], good: 2, wins: [], lettingGo: 0 },
  identities: [{ identity: { id: "i1", statement: "moves every day" } as never, value: null, habit: { name: "Gym", done: 1, goal: 3 } }],
});

describe("ledgerRows", () => {
  it("has no rows when no module is set up", () => {
    expect(ledgerRows(base(), base(), { thisWeek: true })).toEqual([]);
  });

  it("lists up to 8 finished tasks, then how many more", () => {
    const w = { ...base(), tasks: { done: Array.from({ length: 10 }, (_, i) => task(`T${i}`)), added: 10, carried: [] } };
    const tasks = row(ledgerRows(w, base(), { thisWeek: true }), "tasks");
    expect(tasks.details.slice(0, 8)).toEqual(["T0", "T1", "T2", "T3", "T4", "T5", "T6", "T7"]);
    expect(tasks.details[8]).toBe("and 2 more");
    expect(tasks.now).toBe("10 done");
  });

  it("says what's still due only for the current week", () => {
    expect(row(ledgerRows(full(), base(), { thisWeek: true }), "tasks").alert).toBe("1 still open and due: Ritual started");
    expect(row(ledgerRows(full(), base(), { thisWeek: false }), "tasks").alert).toBeUndefined();
  });

  it("compares with last week, or says there's nothing to compare", () => {
    const prev = { ...base(), tasks: { done: [], added: 0, carried: [] } };
    const rows = ledgerRows(full(), prev, { thisWeek: true });
    expect(row(rows, "tasks").before).toBe("0 done");
    expect(row(rows, "focus").before).toBe("—");
  });

  it("makes an idle module a quiet row, not a missing one", () => {
    const focus = row(ledgerRows(full(), base(), { thisWeek: true }), "focus");
    expect(focus).toMatchObject({ quiet: true, now: "None", testid: "review-focus", href: "/admin/focus/" });
    expect(row(ledgerRows(full(), base(), { thisWeek: true }), "library").quiet).toBe(true);
  });

  it("shows money in and out per currency", () => {
    const money = row(ledgerRows(full(), base(), { thisWeek: true }), "money");
    expect(money.quiet).toBe(false);
    expect(money.details[0].startsWith("EUR in")).toBe(true);
    expect(money.details[1].startsWith("CAD in")).toBe(true);
    expect(row(ledgerRows({ ...full(), money: [] }, base(), { thisWeek: true }), "money").quiet).toBe(true);
  });

  it("counts good things in Mind even with no check-ins", () => {
    const mind = row(ledgerRows(full(), base(), { thisWeek: true }), "mind");
    expect(mind.quiet).toBe(false);
    expect(mind.details).toContain("2 good things noticed");
  });

  it("adds up habits", () => {
    expect(row(ledgerRows(full(), base(), { thisWeek: true }), "habits")).toMatchObject({ now: "1 of 6", quiet: false, details: ["Gym 1/3", "Water 0/3"] });
  });

  it("shows the life wheel only when it's set up, and offers to rate it", () => {
    expect(ledgerRows(full(), base(), { thisWeek: true }).some((r) => r.key === "wheel")).toBe(false);
    const unrated = row(ledgerRows(full(), base(), { thisWeek: true, wheel: null }), "wheel");
    expect(unrated).toMatchObject({ quiet: true, now: "Not rated", link: { label: "Rate the areas of your life", href: "/admin/mind/wheel/" } });
    const rated = row(ledgerRows(full(), base(), { thisWeek: true, wheel: { average: 6.5, ago: 30, lowest: [{ area: "Fun", score: 3 }] } }), "wheel");
    expect(rated.details).toContain("Lowest: Fun (3)");
    expect(rated.link?.label).toBe("Rate it again");
  });

  it("never sets a zero in big type: none done or none on track is a quiet row", () => {
    const w = { ...full(), tasks: { done: [], added: 3, carried: [] }, identities: [{ identity: { id: "i1", statement: "reads daily" } as never, value: null, habit: { name: "Read", done: 0, goal: 3 } }] };
    const rows = ledgerRows(w, base(), { thisWeek: true });
    expect(row(rows, "tasks").quiet).toBe(true);
    expect(row(rows, "identities").quiet).toBe(true);
  });

  it("says a quiet week's tasks in words, not zeros", () => {
    const none = { ...base(), tasks: { done: [], added: 0, carried: [] } };
    expect(row(ledgerRows(none, base(), { thisWeek: true }), "tasks").details).toEqual(["Nothing finished or added"]);
    const added = { ...base(), tasks: { done: [], added: 3, carried: [] } };
    expect(row(ledgerRows(added, base(), { thisWeek: true }), "tasks").details).toEqual(["3 added, none finished yet"]);
  });

  it("colours what needs it: a negative net red, goals all met green", () => {
    const w = { ...full(), money: [{ currency: "EUR", income: 0, spending: 500 }], habits: [{ habit: { id: "h", name: "Gym" } as never, done: 3, goal: 3, byDay: [] }] };
    const rows = ledgerRows(w, base(), { thisWeek: true });
    expect(row(rows, "money").tone).toBe("bad");
    expect(row(rows, "habits").tone).toBe("ok");
    expect(row(ledgerRows(full(), base(), { thisWeek: true }), "habits").tone).toBeUndefined();
  });

  it("asks whether the week looked like the person you want to be", () => {
    expect(row(ledgerRows(full(), base(), { thisWeek: true }), "identities").hint).toBe("Did this week look like the person you want to be? A line under Anything else is enough.");
  });

  it("uses the singular for one", () => {
    const w = { ...full(), mind: { checkins: 0, average: null, feelings: [], good: 1, wins: [], lettingGo: 0 }, learning: { reviews: 1, remembered: null, minutes: 0 } };
    const rows = ledgerRows(w, base(), { thisWeek: true });
    expect(row(rows, "mind").details).toContain("1 good thing noticed");
    expect(row(rows, "learning").now).toBe("1 review");
  });

  it("never shows undefined or NaN", () => {
    const rows = ledgerRows(full(), base(), { thisWeek: true, wheel: { average: 7, ago: 0, lowest: [] } });
    const text = JSON.stringify(rows);
    expect(text).not.toMatch(/undefined|NaN/);
    expect(rows.map((r) => r.key)).toEqual(["tasks", "focus", "habits", "learning", "money", "library", "mind", "identities", "wheel"]);
  });
});
