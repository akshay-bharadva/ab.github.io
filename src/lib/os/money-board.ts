// The Money overview's numbers, laid out like a planner: the balance over
// the last weeks, what's coming up before the next payday, and a chart path.
import { addDaysIso } from "./dates";
import { balances, cents, type Account, type Txn } from "./money";
import { occurrencesBetween, type Recurring } from "./money-plan";

export type Point = { day: string; cents: number };

/** One currency's total balance at the end of each of the last `back` days, up to today. */
export function balanceSeries(accounts: Account[], txns: Txn[], currency: string, today: string, back = 30): Point[] {
  const ids = new Set(accounts.filter((a) => a.currency === currency).map((a) => a.id));
  const from = addDaysIso(today, -back);
  let bal = [...balances(accounts, txns, from)].reduce((n, [id, c]) => (ids.has(id) ? n + c : n), 0);
  const change = new Map<string, number>();
  for (const t of txns) if (ids.has(t.account_id) && t.date > from && t.date <= today) change.set(t.date, (change.get(t.date) ?? 0) + cents(t.amount));
  const out: Point[] = [{ day: from, cents: bal }];
  for (let d = addDaysIso(from, 1); d <= today; d = addDaysIso(d, 1)) {
    bal += change.get(d) ?? 0;
    out.push({ day: d, cents: bal });
  }
  return out;
}

export type Upcoming = { key: string; day: string; payee: string; cents: number; rule: Recurring };

/** Recurring payments and income due from today on, soonest first. */
export function upcoming(rules: Recurring[], accountIds: Set<string>, today: string, days = 45, max = 8): Upcoming[] {
  const end = addDaysIso(today, days);
  return rules
    .filter((r) => !r.paused && accountIds.has(r.account_id))
    .flatMap((r) => occurrencesBetween(r, r.next_on < today ? today : r.next_on, end).map((day) => ({ key: `${r.id}-${day}`, day, payee: r.payee, cents: cents(r.amount), rule: r })))
    .sort((a, b) => a.day.localeCompare(b.day) || a.cents - b.cents)
    .slice(0, max);
}

/** The next income in the list, and what goes out before it. */
export function payday(list: Upcoming[]): { next: Upcoming | null; before: number } {
  const next = list.find((u) => u.cents > 0) ?? null;
  const before = list.filter((u) => u.cents < 0 && (!next || u.day <= next.day)).reduce((n, u) => n - u.cents, 0);
  return { next, before };
}

/** An SVG area and line through points, scaled to a box; y grows downward. */
export function areaPath(values: number[], width: number, height: number, pad = 8): { line: string; area: string; x: (i: number) => number; y: (v: number) => number } {
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const x = (i: number) => Math.round((values.length > 1 ? (i / (values.length - 1)) * width : width / 2) * 10) / 10;
  const y = (v: number) => Math.round((pad + (1 - (v - min) / span) * (height - pad * 2)) * 10) / 10;
  const line = values.map((v, i) => `${i ? "L" : "M"} ${x(i)} ${y(v)}`).join(" ");
  return { line, area: `${line} L ${x(values.length - 1)} ${height} L ${x(0)} ${height} Z`, x, y };
}

/** Days from today until `day` ("today", "tomorrow", "in 5 days"). */
export function inDays(day: string, today: string): string {
  const n = Math.round((Date.parse(`${day}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
  return n <= 0 ? "Today" : n === 1 ? "Tomorrow" : `In ${n} days`;
}

export type DayFlow = { day: string; income: number; spending: number };

/** Money in and out on each day of a month, for some accounts; transfers between your own accounts don't count. */
export function dailyFlow(txns: Txn[], accountIds: Set<string>, month: string): DayFlow[] {
  const days: DayFlow[] = [];
  const index = new Map<string, DayFlow>();
  for (let d = month; d.slice(0, 7) === month.slice(0, 7); d = addDaysIso(d, 1)) {
    const f = { day: d, income: 0, spending: 0 };
    days.push(f);
    index.set(d, f);
  }
  for (const t of txns) {
    if (t.transfer_id || !accountIds.has(t.account_id)) continue;
    const f = index.get(t.date);
    if (!f) continue;
    const c = cents(t.amount);
    if (c > 0) f.income += c;
    else f.spending -= c;
  }
  return days;
}
