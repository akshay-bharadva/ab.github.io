// Money logic. Amounts arrive from the database as numbers with two
// decimals; every sum here is done in integer cents so 0.1 + 0.2 is 0.30.
import { addDaysIso } from "./dates";

export type AccountType = "cash" | "checking" | "savings" | "credit" | "investment" | "loan" | "other";
export type Account = {
  id: string;
  name: string;
  type: AccountType;
  currency: string;
  institution: string;
  opening_balance: number | string;
  sort_order: number;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
};
export type Category = { id: string; name: string; kind: "income" | "expense"; color: string; sort_order: number; created_at: string; updated_at: string; archived_at: string | null };
export type Txn = {
  id: string;
  account_id: string;
  date: string;
  amount: number | string;
  payee: string;
  category_id: string | null;
  note: string;
  transfer_id: string | null;
  /** The recurring rule it was added from, if any. */
  recurring_id?: string | null;
  created_at: string;
  updated_at: string;
};
export type Budget = { id: string; category_id: string; month: string; amount: number | string; created_at: string; updated_at: string };

export const ACCOUNT_TYPES: { value: AccountType; label: string }[] = [
  { value: "checking", label: "Current / checking" },
  { value: "savings", label: "Savings" },
  { value: "cash", label: "Cash" },
  { value: "credit", label: "Credit card" },
  { value: "investment", label: "Investments" },
  { value: "loan", label: "Loan" },
  { value: "other", label: "Other" },
];

// ── Cents ────────────────────────────────────────────────────────────────

/** Database amount (number or numeric string) → integer cents. */
export const cents = (v: number | string | null | undefined): number => Math.round(Number(v ?? 0) * 100);
/** Integer cents → the value the database stores ("-12.30"). */
export const toAmount = (c: number): string => (c / 100).toFixed(2);

/**
 * What people type or banks export → cents, or null if it isn't a number.
 * Handles "1,234.56", "1.234,56", "(12.00)", "-12", "12-", "€ 1 234,5", "₹1,23,456".
 */
export function parseMoney(input: string): number | null {
  let s = input.trim().replace(/[\s  ']/g, "");
  if (!s) return null;
  let negative = false;
  // Signs and brackets can sit outside or inside a currency symbol: "-€12", "€-12", "(12.00)", "12.00-".
  for (let changed = true; changed; ) {
    changed = false;
    if (/^\(.*\)$/.test(s)) [negative, s, changed] = [!negative, s.slice(1, -1), true];
    if (s.endsWith("-")) [negative, s, changed] = [!negative, s.slice(0, -1), true];
    if (s.startsWith("-") || s.startsWith("\u2212")) [negative, s, changed] = [!negative, s.slice(1), true];
    if (s.startsWith("+")) [s, changed] = [s.slice(1), true];
    if (/^[A-Za-z]+\.(?=[\d(+\-])/.test(s)) [s, changed] = [s.replace(/^[A-Za-z]+\./, ""), true]; // "Rs.1,234"
    const stripped = s.replace(/^[^\d.,()+\-\u2212]+|[^\d.,()+\-\u2212]+$/g, ""); // currency symbols and codes
    if (stripped !== s) [s, changed] = [stripped, true];
  }
  if (!/^[\d.,]+$/.test(s) || !/\d/.test(s)) return null;
  // Which separator (if any) is the decimal point:
  //  both . and , → whichever comes last ("1.234,56", "1,234.56");
  //  one kind, several times → grouping ("1,23,456", "1.234.567");
  //  one kind, once → grouping if exactly 3 digits follow ("1,234"), else decimal ("12,5").
  const dots = s.split(".").length - 1;
  const commas = s.split(",").length - 1;
  let decimal: string | null = null;
  if (dots && commas) decimal = s.lastIndexOf(".") > s.lastIndexOf(",") ? "." : ",";
  else if (dots === 1 || commas === 1) {
    const sep = dots ? "." : ",";
    decimal = s.length - s.indexOf(sep) - 1 === 3 ? null : sep;
  }
  let whole = s;
  let frac = "";
  if (decimal) {
    const at = s.lastIndexOf(decimal);
    whole = s.slice(0, at);
    frac = s.slice(at + 1);
    if (frac.length > 2 || /[.,]/.test(frac)) return null;
  }
  // Grouping must look like grouping: "1,234,567" or Indian "12,34,567", one kind only.
  if (/[.,]/.test(whole)) {
    const kinds = new Set(whole.match(/[.,]/g));
    const groups = whole.split(/[.,]/);
    if (kinds.size > 1 || (decimal && kinds.has(decimal)) || !/^\d{1,3}$/.test(groups[0]) || groups.at(-1)!.length !== 3 || groups.slice(1, -1).some((g) => !/^\d{2,3}$/.test(g))) return null;
    whole = groups.join("");
  }
  const value = Number(whole || "0") * 100 + Number(frac.padEnd(2, "0") || "0");
  if (!Number.isFinite(value) || value > 99_999_999_999_99) return null;
  return negative ? -value : value;
}

const formatters = new Map<string, Intl.NumberFormat>();
/** "€1,234.50", "-₹12.00"; `signed` shows "+" on money in. */
export function formatMoney(c: number, currency: string, opts: { signed?: boolean } = {}): string {
  const key = currency;
  let f = formatters.get(key);
  if (!f) {
    try {
      f = new Intl.NumberFormat(undefined, { style: "currency", currency, minimumFractionDigits: 2, maximumFractionDigits: 2 });
    } catch {
      f = new Intl.NumberFormat(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }
    formatters.set(key, f);
  }
  const s = f.format(Math.abs(c) / 100);
  return c < 0 ? `−${s}` : opts.signed && c > 0 ? `+${s}` : s;
}

// ── Balances and totals ──────────────────────────────────────────────────

export function balances(accounts: Account[], txns: Txn[], upTo?: string): Map<string, number> {
  const out = new Map(accounts.map((a) => [a.id, cents(a.opening_balance)]));
  for (const t of txns) if (out.has(t.account_id) && (!upTo || t.date <= upTo)) out.set(t.account_id, out.get(t.account_id)! + cents(t.amount));
  return out;
}

/** Net worth per currency (no exchange rates: each currency is its own total). */
export function netWorth(accounts: Account[], bal: Map<string, number>): { currency: string; cents: number }[] {
  const by = new Map<string, number>();
  for (const a of accounts) by.set(a.currency, (by.get(a.currency) ?? 0) + (bal.get(a.id) ?? 0));
  return [...by].map(([currency, c]) => ({ currency, cents: c })).sort((a, b) => Math.abs(b.cents) - Math.abs(a.cents));
}

export const monthOf = (day: string) => `${day.slice(0, 7)}-01`;
export function addMonths(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
}
export const monthEnd = (month: string) => addDaysIso(addMonths(month, 1), -1);
export const inMonth = (day: string, month: string) => day.startsWith(month.slice(0, 7));

/** Money in and out in a month, ignoring transfers between your own accounts. */
export function monthFlow(txns: Txn[], month: string, accountIds?: Set<string>): { income: number; spending: number } {
  let income = 0;
  let spending = 0;
  for (const t of txns) {
    if (t.transfer_id || !inMonth(t.date, month) || (accountIds && !accountIds.has(t.account_id))) continue;
    const c = cents(t.amount);
    if (c > 0) income += c;
    else spending -= c;
  }
  return { income, spending };
}

export type BudgetRow = { category: Category; budget: number; spent: number; left: number; ratio: number };

/**
 * Per expense category for a month: budget, net spent (refunds reduce it),
 * what's left. Categories with neither a budget nor spending are left out.
 */
export function budgetRows(categories: Category[], budgets: Budget[], txns: Txn[], month: string, accountIds?: Set<string>): BudgetRow[] {
  const spent = new Map<string, number>();
  for (const t of txns) {
    if (!t.category_id || t.transfer_id || !inMonth(t.date, month) || (accountIds && !accountIds.has(t.account_id))) continue;
    spent.set(t.category_id, (spent.get(t.category_id) ?? 0) - cents(t.amount));
  }
  return categories
    .filter((c) => c.kind === "expense")
    .map((category) => {
      const budget = cents(budgets.find((b) => b.category_id === category.id && b.month === month)?.amount);
      const s = spent.get(category.id) ?? 0;
      return { category, budget, spent: s, left: budget - s, ratio: budget > 0 ? s / budget : s > 0 ? Infinity : 0 };
    })
    .filter((r) => r.budget > 0 || r.spent !== 0)
    .sort((a, b) => b.spent - a.spent || a.category.name.localeCompare(b.category.name));
}

/** Most recent first, then newest entered first. */
export const byDateDesc = (a: Txn, b: Txn) => b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at);

/** Category last used for this payee, to fill in new transactions and imports. */
export function categoryMemory(txns: Txn[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const t of [...txns].sort((a, b) => a.date.localeCompare(b.date))) if (t.category_id && t.payee) out.set(normPayee(t.payee), t.category_id);
  return out;
}
export const normPayee = (p: string) => p.toLowerCase().replace(/\d{3,}/g, "").replace(/[^a-zÀ-￿]+/g, " ").trim();

export const STARTER_CATEGORIES: { name: string; kind: Category["kind"]; color: string }[] = [
  { name: "Groceries", kind: "expense", color: "green" },
  { name: "Rent & housing", kind: "expense", color: "blue" },
  { name: "Bills & utilities", kind: "expense", color: "teal" },
  { name: "Eating out", kind: "expense", color: "orange" },
  { name: "Transport", kind: "expense", color: "violet" },
  { name: "Health", kind: "expense", color: "red" },
  { name: "Shopping", kind: "expense", color: "pink" },
  { name: "Fun", kind: "expense", color: "amber" },
  { name: "Other", kind: "expense", color: "gray" },
  { name: "Salary", kind: "income", color: "green" },
  { name: "Other income", kind: "income", color: "teal" },
];

/** A sensible default currency from the browser's region. */
export function guessCurrency(locale = typeof navigator !== "undefined" ? navigator.language : "en-US"): string {
  const region = (locale.split(/[-_]/)[1] ?? "").toUpperCase();
  const map: Record<string, string> = { IN: "INR", US: "USD", GB: "GBP", CA: "CAD", AU: "AUD", NZ: "NZD", JP: "JPY", CH: "CHF", SG: "SGD", AE: "AED", SE: "SEK", NO: "NOK", DK: "DKK", PL: "PLN", BR: "BRL", MX: "MXN", ZA: "ZAR", CN: "CNY", HK: "HKD", KR: "KRW" };
  const euro = ["DE", "FR", "ES", "IT", "NL", "BE", "AT", "IE", "PT", "FI", "GR", "LU", "SK", "SI", "EE", "LV", "LT", "MT", "CY", "HR"];
  return map[region] ?? (euro.includes(region) ? "EUR" : "USD");
}

// ── CSV import ───────────────────────────────────────────────────────────

/** RFC 4180 CSV (quotes, doubled quotes, newlines in quotes); detects , ; or tab. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, "");
  const firstLine = src.slice(0, src.search(/\r?\n|$/));
  const delim = [",", ";", "\t"].map((d) => [d, firstLine.split(d).length] as const).sort((a, b) => b[1] - a[1])[0][0];
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"' && field === "") quoted = true;
    else if (ch === delim) {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      if (row.some((f) => f.trim())) rows.push(row.map((f) => f.trim()));
      row = [];
      field = "";
    } else field += ch;
  }
  row.push(field);
  if (row.some((f) => f.trim())) rows.push(row.map((f) => f.trim()));
  return rows;
}

export type DateFormat = "YMD" | "DMY" | "MDY";

/** "2026-12-03", "03/12/2026", "12/3/26", "3.12.2026", "03 Dec 2026" → "YYYY-MM-DD" or null. */
export function parseDate(s: string, format: DateFormat): string | null {
  const t = s.trim();
  const months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
  let y: number, m: number, d: number;
  let match = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(t);
  if (match) [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  else if ((match = /^(\d{1,2})[-/. ]([A-Za-z]{3})[A-Za-z]*[-/. ,]+(\d{2,4})/.exec(t))) {
    [d, m, y] = [Number(match[1]), months.indexOf(match[2].toLowerCase()) + 1, Number(match[3])];
  } else if ((match = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/.exec(t))) {
    const [a, b, c] = [Number(match[1]), Number(match[2]), Number(match[3])];
    if (format === "MDY") [m, d, y] = [a, b, c];
    else [d, m, y] = [a, b, c];
  } else return null;
  if (y < 100) y += 2000;
  const date = new Date(y, m - 1, d);
  if (m < 1 || date.getMonth() !== m - 1 || date.getDate() !== d) return null;
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** Which day-first/month-first format fits every date in the column. */
export function guessDateFormat(values: string[]): DateFormat {
  const sample = values.filter(Boolean).slice(0, 200);
  if (sample.every((v) => /^\d{4}[-/.]/.test(v))) return "YMD";
  // Count rather than require all: one broken row shouldn't decide it.
  const fits = (f: DateFormat) => sample.filter((v) => parseDate(v, f) !== null).length;
  if (fits("DMY") > fits("MDY")) return "DMY";
  if (fits("MDY") > fits("DMY")) return "MDY";
  return typeof navigator !== "undefined" && navigator.language === "en-US" ? "MDY" : "DMY";
}

export type Mapping = { date: number; payee: number; amount: number; debit: number; credit: number; note: number };

/** Guesses columns from header names; -1 where there's no such column. */
export function guessMapping(header: string[]): Mapping {
  const find = (...words: string[]) => header.findIndex((h) => words.some((w) => h.toLowerCase().replace(/[^a-z]/g, " ").split(/\s+/).includes(w) || h.toLowerCase().includes(w)));
  const debit = find("debit", "withdrawal", "withdrawals", "paid out", "money out", "outflow");
  const credit = find("credit", "deposit", "deposits", "paid in", "money in", "inflow");
  return {
    date: find("date", "posted", "booking", "value date", "transaction date"),
    payee: find("payee", "description", "narration", "merchant", "details", "name", "particulars", "memo"),
    amount: debit !== -1 && credit !== -1 ? -1 : find("amount", "value", "sum"),
    debit,
    credit,
    note: find("reference", "ref", "note", "notes", "category"),
  };
}

export type ImportRow = { line: number; date: string | null; payee: string; amount: number | null; note: string; problem: string | null; duplicate: boolean };

const dupKey = (accountId: string, date: string, c: number, payee: string) => `${accountId}|${date}|${c}|${normPayee(payee)}`;

/**
 * Rows ready to import into `accountId`. A row is a duplicate when the
 * account already has one with the same date, amount and payee (so
 * importing the same statement twice adds nothing).
 */
export function importRows(rows: string[][], map: Mapping, format: DateFormat, accountId: string, existing: Txn[], flip = false): ImportRow[] {
  const seen = new Set(existing.filter((t) => t.account_id === accountId).map((t) => dupKey(accountId, t.date, cents(t.amount), t.payee)));
  return rows.map((r, i) => {
    const cell = (n: number) => (n >= 0 ? (r[n] ?? "") : "");
    const date = parseDate(cell(map.date), format);
    let amount: number | null;
    if (map.amount >= 0) amount = parseMoney(cell(map.amount));
    else {
      const out = cell(map.debit) ? parseMoney(cell(map.debit)) : 0;
      const into = cell(map.credit) ? parseMoney(cell(map.credit)) : 0;
      amount = out === null || into === null ? null : Math.abs(into) - Math.abs(out);
    }
    if (amount !== null && flip) amount = -amount;
    const payee = cell(map.payee).replace(/\s+/g, " ").slice(0, 200);
    const problem = !date ? "Can’t read the date" : amount === null ? "Can’t read the amount" : amount === 0 ? "Amount is zero" : null;
    const duplicate = !problem && seen.has(dupKey(accountId, date!, amount!, payee));
    return { line: i + 2, date, payee, amount, note: cell(map.note).slice(0, 1000), problem, duplicate };
  });
}

/**
 * Spending so far this month against the same days of last month, in words.
 * Null when there's nothing to compare. Never scolds: more is said plainly.
 */
export function spendingPace(txns: Txn[], today: string, accountIds?: Set<string>): { now: number; then: number; line: string; less: boolean } | null {
  const month = monthOf(today);
  const prev = addMonths(month, -1);
  const day = Number(today.slice(8, 10));
  const lastDay = Number(monthEnd(prev).slice(8, 10));
  const cutoff = `${prev.slice(0, 8)}${String(Math.min(day, lastDay)).padStart(2, "0")}`;
  const spent = (from: string, to: string) =>
    txns.reduce((n, t) => (t.transfer_id || t.date < from || t.date > to || (accountIds && !accountIds.has(t.account_id)) || cents(t.amount) >= 0 ? n : n - cents(t.amount)), 0);
  const now = spent(month, today);
  const then = spent(prev, cutoff);
  if (!then) return null;
  if (!now) return { now, then, less: true, line: "Nothing spent yet this month." };
  // Never "100% less" while something was spent.
  const pct = Math.max(-99, Math.round(((now - then) / then) * 100));
  if (Math.abs(pct) < 5) return { now, then, less: false, line: "About the same as this time last month." };
  return pct < 0 ? { now, then, less: true, line: `${-pct}% less than this time last month.` } : { now, then, less: false, line: `${pct}% more than this time last month.` };
}

/** Short money for chart labels: "€1.2K", "−€350". */
export function compactMoney(c: number, currency: string): string {
  let s: string;
  try {
    s = new Intl.NumberFormat(undefined, { style: "currency", currency, notation: "compact", maximumFractionDigits: 1 }).format(Math.abs(c) / 100);
  } catch {
    s = new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 }).format(Math.abs(c) / 100);
  }
  return c < 0 ? `−${s}` : s;
}
