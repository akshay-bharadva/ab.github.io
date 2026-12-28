import { describe, expect, it } from "vitest";
import type { Account, Txn } from "./money";
import type { Recurring } from "./money-plan";
import { areaPath, balanceSeries, dailyFlow, inDays, payday, upcoming } from "./money-board";

const acct = (id: string, opening: number, currency = "CAD"): Account => ({ id, name: id, type: "checking", currency, institution: "", opening_balance: opening, sort_order: 0, created_at: "2026-01-01", updated_at: "", archived_at: null });
const txn = (account_id: string, date: string, amount: number): Txn => ({ id: `${account_id}${date}${amount}`, account_id, date, amount, payee: "", category_id: null, note: "", transfer_id: null, created_at: date, updated_at: "" });
const rule = (payee: string, amount: number, next_on: string, over: Partial<Recurring> = {}): Recurring => ({ id: payee, account_id: "a", amount, payee, category_id: null, note: "", cadence: "monthly", every: 1, start_on: next_on, next_on, end_on: null, paused: false, created_at: "", updated_at: "", ...over });

describe("money board", () => {
  it("tracks one currency's balance day by day", () => {
    const accounts = [acct("a", 100), acct("b", 50), acct("e", 999, "EUR")];
    const txns = [txn("a", "2026-12-01", -20), txn("b", "2026-12-27", 10), txn("a", "2026-12-28", -5), txn("e", "2026-12-28", -1)];
    const s = balanceSeries(accounts, txns, "CAD", "2026-12-28", 2);
    expect(s).toEqual([
      { day: "2026-12-26", cents: 13000 },
      { day: "2026-12-27", cents: 14000 },
      { day: "2026-12-28", cents: 13500 },
    ]);
  });

  it("lists what's coming up and finds payday", () => {
    const list = upcoming([rule("Rent", -900, "2027-01-01"), rule("Salary", 3000, "2027-01-15"), rule("Gym", -40, "2026-12-30"), rule("Paused", -1, "2026-12-29", { paused: true })], new Set(["a"]), "2026-12-28", 20);
    expect(list.map((u) => u.payee)).toEqual(["Gym", "Rent", "Salary"]);
    expect(payday(list)).toMatchObject({ next: { payee: "Salary", day: "2027-01-15" }, before: 94000 });
    expect(inDays("2026-12-29", "2026-12-28")).toBe("Tomorrow");
    expect(inDays("2027-01-02", "2026-12-28")).toBe("In 5 days");
  });

  it("draws an area chart scaled to its box", () => {
    const { line, area } = areaPath([0, 10, 5], 100, 50, 0);
    expect(line).toBe("M 0 50 L 50 0 L 100 25");
    expect(area).toBe("M 0 50 L 50 0 L 100 25 L 100 50 L 0 50 Z");
  });

  it("adds up each day of the month, leaving out transfers", () => {
    const t = { ...txn("a", "2026-02-03", -12), transfer_id: "x" };
    const days = dailyFlow([txn("a", "2026-02-03", -20), txn("a", "2026-02-03", 50), txn("b", "2026-02-03", -1), t, txn("a", "2026-03-01", -9)], new Set(["a"]), "2026-02-01");
    expect(days).toHaveLength(28);
    expect(days[2]).toEqual({ day: "2026-02-03", income: 5000, spending: 2000 });
    expect(days.reduce((n, d) => n + d.spending, 0)).toBe(2000);
  });
});
