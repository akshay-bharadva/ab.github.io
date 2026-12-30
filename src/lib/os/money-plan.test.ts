import { describe, expect, it } from "vitest";
import type { Account, Category, Txn } from "./money";
import { cadenceLabel, dueNow, flowHistory, forecast, forecastSummary, netWorthHistory, nextAfter, occurrence, occurrencesBetween, perMonth, spendingByCategory, suggestRecurring, type Recurring } from "./money-plan";

let n = 0;
const acct = (id: string, over: Partial<Account> = {}): Account => ({ id, name: id, type: "checking", currency: "EUR", institution: "", opening_balance: 0, sort_order: 0, created_at: "", updated_at: "", archived_at: null, ...over });
const txn = (account_id: string, date: string, amount: number, over: Partial<Txn> = {}): Txn => ({ id: `t${++n}`, account_id, date, amount, payee: "", category_id: null, note: "", transfer_id: null, created_at: "", updated_at: "", ...over });
const rule = (over: Partial<Recurring> = {}): Recurring => ({ id: `r${++n}`, account_id: "a", amount: -100, payee: "Rent", category_id: null, note: "", cadence: "monthly", every: 1, start_on: "2026-01-31", next_on: "2026-01-31", end_on: null, paused: false, created_at: "", updated_at: "", ...over });

describe("recurring dates", () => {
  it("keeps the day of the month where the month has it", () => {
    const r = rule();
    expect([0, 1, 2, 3].map((i) => occurrence(r, i))).toEqual(["2026-01-31", "2026-02-28", "2026-03-31", "2026-04-30"]);
  });
  it("steps weeks, several months and years", () => {
    expect(occurrencesBetween(rule({ cadence: "weekly", every: 2, start_on: "2026-12-01" }), "2026-12-01", "2026-12-31")).toEqual(["2026-12-01", "2026-12-15", "2026-12-29"]);
    expect(occurrencesBetween(rule({ every: 3, start_on: "2026-01-15" }), "2026-01-01", "2026-12-31")).toEqual(["2026-01-15", "2026-04-15", "2026-07-15", "2026-10-15"]);
    expect(nextAfter(rule({ cadence: "yearly", start_on: "2024-02-29" }), "2026-12-15")).toBe("2027-02-28");
  });
  it("stops at the end date, and a weekly rule from long ago is still quick", () => {
    expect(occurrencesBetween(rule({ start_on: "2026-01-10", end_on: "2026-03-10" }), "2026-01-01", "2026-12-31")).toEqual(["2026-01-10", "2026-02-10", "2026-03-10"]);
    expect(nextAfter(rule({ start_on: "2026-01-10", end_on: "2026-03-10" }), "2026-03-10")).toBeNull();
    expect(occurrencesBetween(rule({ cadence: "weekly", start_on: "2000-01-03" }), "2026-12-14", "2026-12-20")).toEqual(["2026-12-14"]);
  });
  it("lists what's due, oldest first, leaving out paused rules", () => {
    const late = rule({ payee: "Gym", start_on: "2026-10-05", next_on: "2026-11-05" });
    const due = dueNow([rule({ start_on: "2026-12-20", next_on: "2026-12-20" }), late, rule({ paused: true, next_on: "2026-12-01", start_on: "2026-12-01" })], "2026-12-15");
    expect(due.map((d) => [d.rule.payee, d.dates])).toEqual([["Gym", ["2026-11-05", "2026-12-05"]]]);
  });
  it("says how often in words, and roughly per month", () => {
    expect(cadenceLabel({ cadence: "monthly", every: 1 })).toBe("Every month");
    expect(cadenceLabel({ cadence: "weekly", every: 2 })).toBe("Every two weeks");
    expect(cadenceLabel({ cadence: "monthly", every: 3 })).toBe("Every 3 months");
    expect(perMonth({ amount: -12, cadence: "weekly", every: 1 })).toBe(-5200);
    expect(perMonth({ amount: 120, cadence: "yearly", every: 1 })).toBe(1000);
  });
});

describe("forecast", () => {
  const accounts = [acct("a", { opening_balance: 1000 }), acct("b"), acct("c", { currency: "USD", opening_balance: 5 })];
  const txns = [txn("a", "2026-12-01", -200), txn("a", "2026-12-20", -50), txn("c", "2026-12-16", -1)];
  const rules = [
    rule({ amount: 3000, payee: "Salary", start_on: "2026-01-25", next_on: "2026-12-25" }),
    rule({ amount: -900, account_id: "b", start_on: "2026-01-01", next_on: "2026-12-01" }), // due, not added: counts today
    rule({ amount: -5000, paused: true, start_on: "2026-12-16", next_on: "2026-12-16" }),
  ];
  const points = forecast(accounts, txns, rules, "EUR", "2026-12-15", 40);
  it("starts at today's balance, counting what's due today", () => {
    expect(points[0]).toEqual({ day: "2026-12-15", cents: 80000 - 90000 });
  });
  it("adds dated transactions and each rule's dates; ignores paused rules and other currencies", () => {
    const at = (d: string) => points.find((p) => p.day === d)!.cents;
    expect(at("2026-12-20")).toBe(-10000 - 5000);
    expect(at("2026-12-25")).toBe(-15000 + 300000);
    expect(at("2027-01-01")).toBe(285000 - 90000);
    expect(points).toHaveLength(41);
  });
  it("sums up the month's end, the lowest point and the end", () => {
    const s = forecastSummary(points)!;
    expect(s.monthEnd).toEqual({ day: "2026-12-31", cents: 285000 });
    expect(s.low).toEqual({ day: "2026-12-20", cents: -15000 });
    expect(s.end.day).toBe("2027-01-24");
    // It starts below zero, so there's no "first day below zero".
    expect(s.firstBelow).toBeNull();
    expect(forecastSummary([{ day: "2026-12-15", cents: 100 }, { day: "2026-12-16", cents: -5 }, { day: "2026-12-17", cents: -50 }])!.firstBelow).toEqual({ day: "2026-12-16", cents: -5 });
  });
});

describe("history", () => {
  const accounts = [acct("a", { opening_balance: 100 }), acct("u", { currency: "USD" })];
  const txns = [txn("a", "2026-10-10", 50), txn("a", "2026-11-03", -20), txn("a", "2026-12-02", -5), txn("u", "2026-12-02", 999)];
  it("gives net worth at each month's end, this month up to today", () => {
    expect(netWorthHistory(accounts, txns, "EUR", "2026-12-15", 3)).toEqual([
      { month: "2026-10-01", cents: 15000 },
      { month: "2026-11-01", cents: 13000 },
      { month: "2026-12-01", cents: 12500 },
    ]);
  });
  it("gives money in and out per month", () => {
    expect(flowHistory(txns, new Set(["a"]), "2026-12-15", 2)).toEqual([
      { month: "2026-11-01", income: 0, spending: 2000 },
      { month: "2026-12-01", income: 0, spending: 500 },
    ]);
  });
  it("splits spending by category, net of refunds, uncategorised last", () => {
    const cat = (id: string, kind: Category["kind"] = "expense"): Category => ({ id, name: id, kind, color: "gray", sort_order: 0, created_at: "", updated_at: "", archived_at: null });
    const cats = [cat("food"), cat("fun"), cat("salary", "income")];
    const t = [
      txn("a", "2026-12-01", -50, { category_id: "food" }),
      txn("a", "2026-12-02", 10, { category_id: "food" }),
      txn("a", "2026-12-03", -80, { category_id: "fun" }),
      txn("a", "2026-12-04", -30),
      txn("a", "2026-12-05", 3000, { category_id: "salary" }),
      txn("a", "2026-12-06", -100, { transfer_id: "x" }),
      txn("a", "2026-11-06", -100, { category_id: "fun" }),
    ];
    expect(spendingByCategory(t, cats, "2026-12-01", new Set(["a"])).map((r) => [r.category?.id ?? null, r.cents])).toEqual([["fun", 8000], ["food", 4000], [null, 3000]]);
  });
});

describe("spotting repeats", () => {
  it("suggests a payee paid about monthly at a steady amount", () => {
    const t = [txn("a", "2026-09-03", -15.99, { payee: "Streamy 1234" }), txn("a", "2026-10-03", -15.99, { payee: "Streamy 1299" }), txn("a", "2026-11-03", -16.99, { payee: "STREAMY 4410" })];
    expect(suggestRecurring(t, [], "2026-12-15")).toEqual([{ payee: "STREAMY 4410", account_id: "a", category_id: null, amount: -1699, start_on: "2026-11-03", next_on: "2027-01-03" }]);
  });
  it("leaves out one-offs, irregular amounts, stale ones and payees with a rule", () => {
    const monthly = (payee: string, amounts: number[], last = "2026-11-03") => amounts.map((a, i) => txn("a", ["2026-09-03", "2026-10-03", last][i], -a, { payee }));
    expect(suggestRecurring([...monthly("Shop", [10, 80, 30]), ...monthly("Old", [5, 5, 5], "2026-10-25"), ...monthly("Rent", [900, 900, 900])], [rule()], "2026-12-15")).toEqual([]);
  });
  it("spots a bill every 30 days even when two land in one calendar month", () => {
    const t = ["2026-10-01", "2026-10-31", "2026-11-30"].map((d) => txn("a", d, -15.99, { payee: "Streamy" }));
    expect(suggestRecurring(t, [], "2026-12-30").map((x) => x.payee)).toEqual(["Streamy"]);
  });
  it("needs three payments, about a month apart", () => {
    const two = ["2026-10-30", "2026-11-30"].map((d) => txn("a", d, -9, { payee: "Two" }));
    const weekly = ["2026-11-16", "2026-11-23", "2026-11-30"].map((d) => txn("a", d, -9, { payee: "Weekly" }));
    expect(suggestRecurring([...two, ...weekly], [], "2026-12-30")).toEqual([]);
  });
});
