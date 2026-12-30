// Money over time: recurring rules, what's due, the forecast, and history.
// All sums in integer cents; days are local "YYYY-MM-DD".
import { addDaysIso, daysBetween } from "./dates";
import { addMonths, balances, cents, monthEnd, monthFlow, monthOf, normPayee, type Account, type Category, type Txn } from "./money";

export type Cadence = "weekly" | "monthly" | "yearly";
export type Recurring = {
  id: string;
  account_id: string;
  amount: number | string;
  payee: string;
  category_id: string | null;
  note: string;
  cadence: Cadence;
  every: number;
  start_on: string;
  next_on: string;
  end_on: string | null;
  paused: boolean;
  created_at: string;
  updated_at: string;
};

type Rule = Pick<Recurring, "start_on" | "cadence" | "every" | "end_on">;

/** A month later from `start`, keeping its day where the month has it (31 Jan → 28 Feb → 31 Mar). */
function plusMonths(start: string, n: number): string {
  const [y, m, d] = start.split("-").map(Number);
  const first = new Date(y, m - 1 + n, 1);
  const last = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  return `${first.getFullYear()}-${String(first.getMonth() + 1).padStart(2, "0")}-${String(Math.min(d, last)).padStart(2, "0")}`;
}

/** The nth date of a rule, counting from its start (n = 0). */
export function occurrence(r: Rule, n: number): string {
  if (r.cadence === "weekly") return addDaysIso(r.start_on, 7 * r.every * n);
  return plusMonths(r.start_on, (r.cadence === "yearly" ? 12 : 1) * r.every * n);
}

/** A rule's dates from `from` to `to`, both included, oldest first. */
export function occurrencesBetween(r: Rule, from: string, to: string, limit = 500): string[] {
  const out: string[] = [];
  const stop = r.end_on && r.end_on < to ? r.end_on : to;
  // Skip ahead roughly, then step: a weekly rule started years ago needn't walk every week.
  const span = r.cadence === "weekly" ? 7 * r.every : r.cadence === "monthly" ? 28 * r.every : 365 * r.every;
  let n = Math.max(0, Math.floor(daysBetween(r.start_on, from) / span) - 2);
  for (let d = occurrence(r, n); d <= stop && out.length < limit; d = occurrence(r, ++n)) if (d >= from) out.push(d);
  return out;
}

/** The first date after `day`, or null once the rule has ended. */
export function nextAfter(r: Rule, day: string): string | null {
  return occurrencesBetween(r, addDaysIso(day, 1), addDaysIso(day, 366 * r.every + 7), 1)[0] ?? null;
}

/** What's due and not yet added or skipped: dates from next_on to today, at most 12 each. */
export function dueNow(rules: Recurring[], today: string): { rule: Recurring; dates: string[] }[] {
  return rules
    .filter((r) => !r.paused && r.next_on <= today)
    .map((rule) => ({ rule, dates: occurrencesBetween(rule, rule.next_on, today, 12) }))
    .filter((x) => x.dates.length > 0)
    .sort((a, b) => a.dates[0].localeCompare(b.dates[0]) || a.rule.payee.localeCompare(b.rule.payee));
}

export function cadenceLabel(r: Pick<Recurring, "cadence" | "every">): string {
  const unit = { weekly: "week", monthly: "month", yearly: "year" }[r.cadence];
  if (r.every === 1) return `Every ${unit}`;
  if (r.cadence === "weekly" && r.every === 2) return "Every two weeks";
  return `Every ${r.every} ${unit}s`;
}

/** About how much a rule is per month (weekly ones × 52 ÷ 12), for totals. */
export const perMonth = (r: Pick<Recurring, "amount" | "cadence" | "every">) =>
  Math.round(cents(r.amount) * (r.cadence === "weekly" ? 52 / 12 / r.every : r.cadence === "monthly" ? 1 / r.every : 1 / 12 / r.every));

// ── Forecast ─────────────────────────────────────────────────────────────

export type ForecastPoint = { day: string; cents: number };

/**
 * The balance of one currency's accounts each day from today for `days`
 * days: today's balance, plus transactions already dated ahead, plus every
 * active rule's dates. Anything due and not yet added counts today.
 */
export function forecast(accounts: Account[], txns: Txn[], rules: Recurring[], currency: string, today: string, days = 90): ForecastPoint[] {
  const ids = new Set(accounts.filter((a) => a.currency === currency).map((a) => a.id));
  const end = addDaysIso(today, days);
  const change = new Map<string, number>();
  const add = (day: string, c: number) => change.set(day, (change.get(day) ?? 0) + c);
  for (const t of txns) if (ids.has(t.account_id) && t.date > today && t.date <= end) add(t.date, cents(t.amount));
  for (const r of rules) {
    if (r.paused || !ids.has(r.account_id)) continue;
    for (const d of occurrencesBetween(r, r.next_on, end)) add(d < today ? today : d, cents(r.amount));
  }
  let bal = [...balances(accounts, txns, today)].reduce((n, [id, c]) => (ids.has(id) ? n + c : n), 0);
  const out: ForecastPoint[] = [];
  for (let i = 0, d = today; i <= days; i++, d = addDaysIso(d, 1)) {
    bal += change.get(d) ?? 0;
    out.push({ day: d, cents: bal });
  }
  return out;
}

/**
 * A forecast in a few facts: the balance at the month's end and at the end,
 * the lowest point, and the first day it drops below zero (only when it
 * starts at zero or above).
 */
export function forecastSummary(points: ForecastPoint[]): { end: ForecastPoint; monthEnd: ForecastPoint; low: ForecastPoint; firstBelow: ForecastPoint | null } | null {
  if (!points.length) return null;
  const last = monthEnd(monthOf(points[0].day));
  const low = points.reduce((a, b) => (b.cents < a.cents ? b : a));
  const firstBelow = points[0].cents >= 0 ? (points.find((p) => p.cents < 0) ?? null) : null;
  return { end: points.at(-1)!, monthEnd: points.find((p) => p.day === last) ?? points.at(-1)!, low, firstBelow };
}

// ── History ──────────────────────────────────────────────────────────────

/** Net worth of one currency at the end of each of the last `months` months (this one up to today). */
export function netWorthHistory(accounts: Account[], txns: Txn[], currency: string, today: string, months = 12): { month: string; cents: number }[] {
  const ids = new Set(accounts.filter((a) => a.currency === currency).map((a) => a.id));
  const own = txns.filter((t) => ids.has(t.account_id));
  const mine = accounts.filter((a) => ids.has(a.id));
  const now = monthOf(today);
  return Array.from({ length: months }, (_, i) => {
    const month = addMonths(now, i - months + 1);
    const upTo = month === now ? today : monthEnd(month);
    return { month, cents: [...balances(mine, own, upTo).values()].reduce((n, c) => n + c, 0) };
  });
}

/** Money in and out for each of the last `months` months, oldest first. */
export function flowHistory(txns: Txn[], accountIds: Set<string>, today: string, months = 12): { month: string; income: number; spending: number }[] {
  const now = monthOf(today);
  return Array.from({ length: months }, (_, i) => {
    const month = addMonths(now, i - months + 1);
    return { month, ...monthFlow(txns, month, accountIds) };
  });
}

/** Net spending per expense category in a month (refunds reduce it), biggest first; uncategorised last. */
export function spendingByCategory(txns: Txn[], categories: Category[], month: string, accountIds: Set<string>): { category: Category | null; cents: number }[] {
  const by = new Map<string | null, number>();
  const kind = new Map(categories.map((c) => [c.id, c.kind]));
  for (const t of txns) {
    if (t.transfer_id || !t.date.startsWith(month.slice(0, 7)) || !accountIds.has(t.account_id)) continue;
    const c = cents(t.amount);
    const id = t.category_id && kind.get(t.category_id) === "expense" ? t.category_id : null;
    // Income without an expense category isn't spending.
    if (id === null && c > 0) continue;
    by.set(id, (by.get(id) ?? 0) - c);
  }
  return [...by]
    .filter(([, c]) => c > 0)
    .map(([id, c]) => ({ category: id ? (categories.find((x) => x.id === id) ?? null) : null, cents: c }))
    .sort((a, b) => (a.category === null ? 1 : b.category === null ? -1 : b.cents - a.cents));
}

// ── Spotting repeats ─────────────────────────────────────────────────────

export type Suggestion = { payee: string; account_id: string; category_id: string | null; amount: number; next_on: string; start_on: string };

/**
 * Payments that look monthly but have no rule yet: the same payee's latest
 * three payments 25–35 days apart (a bill every 30 days can put two in one
 * calendar month), amounts within 10%, the latest in the last 45 days.
 * Suggested at the latest amount.
 */
export function suggestRecurring(txns: Txn[], rules: Recurring[], today: string): Suggestion[] {
  const known = new Set(rules.map((r) => normPayee(r.payee)));
  const groups = new Map<string, Txn[]>();
  for (const t of txns) {
    const key = normPayee(t.payee);
    if (!key || t.transfer_id || t.recurring_id || known.has(key)) continue;
    groups.set(key, [...(groups.get(key) ?? []), t]);
  }
  const out: Suggestion[] = [];
  for (const list of groups.values()) {
    const ts = [...list].sort((a, b) => a.date.localeCompare(b.date));
    const last = ts.at(-1)!;
    if (ts.length < 3 || daysBetween(last.date, today) > 45) continue;
    const recent = ts.slice(-3);
    const gaps = recent.slice(1).map((t, i) => daysBetween(recent[i].date, t.date));
    const amounts = recent.map((t) => cents(t.amount));
    const sameSign = amounts.every((a) => Math.sign(a) === Math.sign(amounts[0]));
    const close = amounts.every((a) => Math.abs(a - amounts.at(-1)!) <= Math.abs(amounts.at(-1)!) * 0.1);
    if (!sameSign || !close || !gaps.every((g) => g >= 25 && g <= 35)) continue;
    let k = 1;
    while (plusMonths(last.date, k) < today) k++;
    const next = plusMonths(last.date, k);
    out.push({ payee: last.payee, account_id: last.account_id, category_id: last.category_id, amount: amounts.at(-1)!, start_on: last.date, next_on: next });
  }
  return out.sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount));
}
