"use client";

// Money over time: recurring rules and what's due (Recurring tab, and a
// panel on the Overview), and Insights: the forecast, history and charts.
import { CalendarClock, ChevronLeft, ChevronRight, Pause, Pencil, Play, Plus, Repeat, Sparkles, Trash2, X } from "lucide-react";
import { useMemo, useState } from "react";
import { addDaysIso, todayIso } from "@/lib/os/dates";
import { deleteRow, insertRow, updateRow } from "@/lib/os/db";
import { addMonths, cents, compactMoney, formatMoney, monthOf, parseMoney, toAmount, type Txn } from "@/lib/os/money";
import { cadenceLabel, dueNow, flowHistory, forecast, forecastSummary, netWorthHistory, nextAfter, perMonth, spendingByCategory, suggestRecurring, type Cadence, type Recurring, type Suggestion } from "@/lib/os/money-plan";
import { Button, cx, EmptyState, ErrorText, IconButton, Input, Notice, Select } from "../admin-ui";
import { useToast } from "../toast";
import { LineChart, PairColumns, shortDay } from "./charts";
import type { MoneyApi } from "./money";
import { COLOR_CLASS } from "./shared";

const MIGRATION = "20261215000100_os_money_recurring.sql";

const dayText = (day: string) => {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(y !== new Date().getFullYear() ? { year: "numeric" } : {}) });
};
const monthName = (day: string) => new Date(`${day.slice(0, 7)}-15T12:00:00`).toLocaleDateString(undefined, { month: "long" });
const monthText = (month: string, long = false) => new Date(`${month.slice(0, 7)}-15T12:00:00`).toLocaleDateString(undefined, long ? { month: "long", year: "numeric" } : { month: "short" });

/** Recurring needs its migration; until then Money works as before and this says what to run. */
function NeedsSetup() {
  return (
    <Notice tone="warn" title="Recurring needs one more database step">
      Run <code>supabase/migrations/{MIGRATION}</code> in the Supabase SQL editor, then reload.
    </Notice>
  );
}

// ── Adding or skipping what's due ────────────────────────────────────────

function useRecurringActions(api: MoneyApi) {
  const { toast } = useToast();
  const patchRule = (id: string, f: (r: Recurring) => Recurring) => api.setData((d) => ({ ...d, recurring: d.recurring?.map((r) => (r.id === id ? f(r) : r)) ?? null }));

  /** Moves a rule past `date`, and adds that date's transaction unless skipping. */
  const settle = async (rule: Recurring, date: string, skip: boolean) => {
    const next = nextAfter(rule, date);
    const changes: Partial<Recurring> = next ? { next_on: next } : { paused: true };
    const saved = await updateRow("recurring", rule.id, changes);
    patchRule(rule.id, () => saved);
    if (skip) return saved;
    try {
      const created = (await insertRow("transactions", { account_id: rule.account_id, date, amount: toAmount(cents(rule.amount)), payee: rule.payee, category_id: rule.category_id, note: rule.note, recurring_id: rule.id })) as Txn;
      api.setData((d) => ({ ...d, txns: [...d.txns, created] }));
    } catch (e) {
      // Put the rule back, so it's still due.
      const back = await updateRow("recurring", rule.id, { next_on: rule.next_on, paused: rule.paused }).catch(() => null);
      if (back) patchRule(rule.id, () => back);
      throw e;
    }
    return saved;
  };

  const run = async (items: { rule: Recurring; dates: string[] }[], skip: boolean) => {
    let count = 0;
    try {
      for (const { rule, dates } of items) {
        let r = rule;
        for (const date of dates) {
          r = await settle(r, date, skip);
          count++;
        }
      }
      if (!skip) toast({ tone: "ok", title: count === 1 ? "Added" : `Added ${count} payments`, body: "They’re in your transactions." });
    } catch (e) {
      api.onError(e);
    }
  };
  return { run };
}

/** On the Overview: recurring payments that are due, to add or skip in one click. */
export function DuePanel({ api }: { api: MoneyApi }) {
  const today = todayIso();
  const due = useMemo(() => dueNow(api.data.recurring ?? [], today), [api.data.recurring, today]);
  const { run } = useRecurringActions(api);
  const [busy, setBusy] = useState<string | null>(null);
  if (!due.length) return null;
  const accounts = new Map(api.data.accounts.map((a) => [a.id, a]));
  const total = due.reduce((n, d) => n + d.dates.length, 0);
  const act = async (key: string, items: typeof due, skip: boolean) => {
    setBusy(key);
    await run(items, skip);
    setBusy(null);
  };
  return (
    <section aria-label="Recurring payments due" className="rounded-xl border border-a-line border-l-[3px] border-l-a-accent bg-a-panel p-4 shadow-a" data-testid="due">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-1.5 a-title">
          <CalendarClock className="size-4 text-a-accent" /> {total === 1 ? "1 recurring payment is due" : `${total} recurring payments are due`}
        </h2>
        {total > 1 && (
          <Button size="sm" busy={busy === "all"} onClick={() => act("all", due, false)}>
            Add all
          </Button>
        )}
      </div>
      <ul className="divide-y divide-a-line">
        {due.flatMap(({ rule, dates }) =>
          dates.map((date) => {
            const key = `${rule.id}:${date}`;
            const currency = accounts.get(rule.account_id)?.currency ?? api.mainCurrency;
            const c = cents(rule.amount);
            const one = [{ rule, dates: [date] }];
            // Only the oldest date of a rule can be settled first.
            const first = date === dates[0];
            return (
              <li key={key} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-[13px]" data-due={rule.payee}>
                <span className="min-w-0 flex-1 truncate font-medium">{rule.payee}</span>
                <span className="text-a-muted">{dayText(date)}</span>
                <span className={cx("tabular-nums", c > 0 ? "text-a-ok" : "text-a-text")}>{formatMoney(c, currency, { signed: true })}</span>
                <span className="flex gap-1">
                  <Button size="sm" variant="secondary" disabled={!first || busy !== null} busy={busy === key} onClick={() => act(key, one, false)}>
                    Add
                  </Button>
                  <Button size="sm" variant="ghost" disabled={!first || busy !== null} onClick={() => act(`${key}:skip`, one, true)}>
                    Skip
                  </Button>
                </span>
              </li>
            );
          }),
        )}
      </ul>
    </section>
  );
}

// ── The Recurring tab ────────────────────────────────────────────────────

type Draft = { id?: string; mode: "out" | "in"; payee: string; amount: string; account_id: string; category_id: string; cadence: Cadence; every: string; next_on: string; end_on: string; note: string };

const draftFrom = (r: Recurring): Draft => ({
  id: r.id,
  mode: cents(r.amount) < 0 ? "out" : "in",
  payee: r.payee,
  amount: toAmount(Math.abs(cents(r.amount))),
  account_id: r.account_id,
  category_id: r.category_id ?? "",
  cadence: r.cadence,
  every: String(r.every),
  next_on: r.next_on,
  end_on: r.end_on ?? "",
  note: r.note,
});

function RuleForm({ api, initial, onDone }: { api: MoneyApi; initial: Draft; onDone: () => void }) {
  const [d, setD] = useState(initial);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (p: Partial<Draft>) => {
    setProblem(null);
    setD((x) => ({ ...x, ...p }));
  };
  const kind = d.mode === "in" ? "income" : "expense";
  return (
    <form
      aria-label={d.id ? "Edit recurring" : "Add recurring"}
      className="space-y-3 a-card p-4 shadow-a"
      onSubmit={async (e) => {
        e.preventDefault();
        const raw = parseMoney(d.amount);
        if (!d.payee.trim()) return setProblem("Say what it is, like Rent or Salary.");
        if (raw === null || raw === 0) return setProblem("Enter an amount, like 12.50.");
        const every = Number(d.every);
        if (!Number.isInteger(every) || every < 1 || every > 52) return setProblem("“Every” is a whole number from 1 to 52.");
        if (d.end_on && d.end_on < d.next_on) return setProblem("The end date is before the next date.");
        const row: Partial<Recurring> = {
          payee: d.payee.trim(),
          amount: toAmount(d.mode === "out" ? -Math.abs(raw) : Math.abs(raw)),
          account_id: d.account_id,
          category_id: d.category_id || null,
          cadence: d.cadence,
          every,
          // Dates count on from the next one.
          start_on: d.next_on,
          next_on: d.next_on,
          end_on: d.end_on || null,
          note: d.note.trim(),
        };
        setBusy(true);
        try {
          const saved = d.id ? await updateRow("recurring", d.id, row) : await insertRow("recurring", row);
          api.setData((x) => ({ ...x, recurring: d.id ? (x.recurring ?? []).map((r) => (r.id === saved.id ? saved : r)) : [...(x.recurring ?? []), saved] }));
          onDone();
        } catch (err) {
          api.onError(err);
        }
        setBusy(false);
      }}
    >
      <div className="flex flex-wrap items-center gap-2">
        <div role="radiogroup" aria-label="Kind" className="flex rounded-lg border border-a-line bg-a-sunken p-0.5">
          {(
            [
              ["out", "Money out"],
              ["in", "Money in"],
            ] as const
          ).map(([m, label]) => (
            <button key={m} type="button" role="radio" aria-checked={d.mode === m} onClick={() => set({ mode: m, category_id: "" })} className="rounded-md px-2.5 py-1 text-[12.5px] font-medium text-a-muted aria-checked:bg-a-panel aria-checked:text-a-text aria-checked:shadow-a">
              {label}
            </button>
          ))}
        </div>
        <Input id="rec-payee" aria-label="What" placeholder={d.mode === "in" ? "Salary, rent from…" : "Rent, gym, streaming…"} className="min-w-48 flex-[2]" maxLength={200} value={d.payee} onChange={(e) => set({ payee: e.target.value })} />
        <Input id="rec-amount" aria-label="Amount" inputMode="decimal" placeholder="0.00" className="w-32 text-right tabular-nums" value={d.amount} onChange={(e) => set({ amount: e.target.value })} />
      </div>
      <div className="flex flex-wrap items-center gap-2 text-[13px]">
        <span className="text-a-muted">Every</span>
        <Input id="rec-every" aria-label="Every how many" inputMode="numeric" className="w-14 text-center" value={d.every} onChange={(e) => set({ every: e.target.value.replace(/\D/g, "").slice(0, 2) })} />
        <Select id="rec-cadence" aria-label="Weeks, months or years" className="w-auto" value={d.cadence} onChange={(e) => set({ cadence: e.target.value as Cadence })}>
          <option value="weekly">{d.every === "1" ? "week" : "weeks"}</option>
          <option value="monthly">{d.every === "1" ? "month" : "months"}</option>
          <option value="yearly">{d.every === "1" ? "year" : "years"}</option>
        </Select>
        <span className="text-a-muted">next on</span>
        <Input id="rec-next" type="date" aria-label="Next date" required className="w-auto" value={d.next_on} onChange={(e) => e.target.value && set({ next_on: e.target.value })} />
        <span className="text-a-muted">until</span>
        <Input id="rec-end" type="date" aria-label="End date (optional)" className="w-auto" value={d.end_on} onChange={(e) => set({ end_on: e.target.value })} />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Select id="rec-account" aria-label="Account" className="w-auto" value={d.account_id} onChange={(e) => set({ account_id: e.target.value })}>
          {api.data.accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </Select>
        <Select id="rec-category" aria-label="Category" className="w-auto" value={d.category_id} onChange={(e) => set({ category_id: e.target.value })}>
          <option value="">No category</option>
          {api.data.categories
            .filter((c) => c.kind === kind)
            .map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
        </Select>
        <Input id="rec-note" aria-label="Note" placeholder="Note" className="min-w-28 flex-1" maxLength={1000} value={d.note} onChange={(e) => set({ note: e.target.value })} />
        <Button type="submit" busy={busy}>
          {d.id ? "Save" : "Add recurring"}
        </Button>
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
      </div>
      {problem && <ErrorText>{problem}</ErrorText>}
    </form>
  );
}

const DISMISSED = "money-not-recurring";
const readDismissed = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(DISMISSED) ?? "[]");
  } catch {
    return [];
  }
};

export function RecurringTab({ api }: { api: MoneyApi }) {
  const { toast } = useToast();
  const today = todayIso();
  const rules = api.data.recurring;
  const [form, setForm] = useState<Draft | null>(null);
  const [dismissed, setDismissed] = useState<string[]>(readDismissed);
  const suggestions = useMemo(() => (rules ? suggestRecurring(api.data.txns, rules, today).filter((s) => !dismissed.includes(s.payee.toLowerCase())) : []), [api.data.txns, rules, today, dismissed]);
  if (!rules) return <NeedsSetup />;

  const accounts = new Map(api.data.accounts.map((a) => [a.id, a]));
  const blank = (): Draft => ({ mode: "out", payee: "", amount: "", account_id: api.data.accounts[0]?.id ?? "", category_id: "", cadence: "monthly", every: "1", next_on: today, end_on: "", note: "" });
  const sorted = [...rules].sort((a, b) => Number(a.paused) - Number(b.paused) || a.next_on.localeCompare(b.next_on));
  // Per month, in the main currency only: other currencies don't add up.
  const main = rules.filter((r) => !r.paused && accounts.get(r.account_id)?.currency === api.mainCurrency);
  const monthlyOut = -main.reduce((n, r) => n + Math.min(0, perMonth(r)), 0);
  const monthlyIn = main.reduce((n, r) => n + Math.max(0, perMonth(r)), 0);

  const accept = async (s: Suggestion) => {
    try {
      const saved = await insertRow("recurring", { account_id: s.account_id, amount: toAmount(s.amount), payee: s.payee, category_id: s.category_id, cadence: "monthly", every: 1, start_on: s.start_on, next_on: s.next_on });
      api.setData((x) => ({ ...x, recurring: [...(x.recurring ?? []), saved] }));
      toast({ tone: "ok", title: `“${s.payee}” is recurring now`, body: `Next on ${dayText(s.next_on)}.` });
    } catch (e) {
      api.onError(e);
    }
  };
  const dismiss = (s: Suggestion) => {
    const next = [...dismissed, s.payee.toLowerCase()];
    localStorage.setItem(DISMISSED, JSON.stringify(next));
    setDismissed(next);
  };

  return (
    <div className="space-y-5">
      <DuePanel api={api} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[13px] text-a-muted" data-testid="recurring-totals">
          {main.length ? (
            <>
              About {monthlyOut > 0 && <span className="font-medium text-a-text tabular-nums">{formatMoney(monthlyOut, api.mainCurrency)} out</span>}
              {monthlyOut > 0 && monthlyIn > 0 && " and "}
              {monthlyIn > 0 && <span className="font-medium text-a-ok tabular-nums">{formatMoney(monthlyIn, api.mainCurrency)} in</span>} each month.
            </>
          ) : (
            "Rent, salary, subscriptions: add them once and they’re ready to add when due, and in the forecast."
          )}
        </p>
        {!form && (
          <Button icon={<Plus className="size-3.5" />} onClick={() => setForm(blank())}>
            Add recurring
          </Button>
        )}
      </div>
      {form && <RuleForm key={form.id ?? "new"} api={api} initial={form} onDone={() => setForm(null)} />}

      {suggestions.length > 0 && (
        <section aria-labelledby="suggest-h" className="rounded-xl border border-dashed border-a-line p-4" data-testid="suggestions">
          <h2 id="suggest-h" className="mb-2 flex items-center gap-1.5 text-[13px] font-semibold">
            <Sparkles className="size-3.5 text-a-accent" /> These look like they repeat every month
          </h2>
          <ul className="space-y-1.5">
            {suggestions.map((s) => {
              const currency = accounts.get(s.account_id)?.currency ?? api.mainCurrency;
              return (
                <li key={s.payee} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px]" data-suggest={s.payee}>
                  <span className="min-w-0 flex-1 truncate">{s.payee}</span>
                  <span className="tabular-nums">{formatMoney(s.amount, currency, { signed: true })}</span>
                  <span className="text-a-muted">next {dayText(s.next_on)}</span>
                  <Button size="sm" variant="secondary" onClick={() => accept(s)}>
                    Make recurring
                  </Button>
                  <IconButton label={`${s.payee} isn’t recurring`} onClick={() => dismiss(s)}>
                    <X className="size-3.5" />
                  </IconButton>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {sorted.length === 0 ? (
        !form && (
          <EmptyState icon={<Repeat className="size-5" />} title="Nothing recurring yet" action={<Button size="sm" variant="secondary" icon={<Plus className="size-3.5" />} onClick={() => setForm(blank())}>Add a recurring payment</Button>}>
            Add your rent, salary or a subscription.
          </EmptyState>
        )
      ) : (
        <ul className="divide-y divide-a-line overflow-hidden a-card shadow-a" data-testid="recurring-list">
          {sorted.map((r) => {
            const account = accounts.get(r.account_id);
            const c = cents(r.amount);
            const category = api.data.categories.find((x) => x.id === r.category_id);
            const ended = r.paused && r.end_on !== null && !nextAfter(r, addDaysIso(r.next_on, -1));
            const count = api.data.txns.filter((t) => t.recurring_id === r.id).length;
            return (
              <li key={r.id} className={cx("flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-[13px]", r.paused && "opacity-60")} data-rule={r.payee}>
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1.5 font-medium">
                    {category && <span className={cx("size-2 shrink-0 rounded-full", COLOR_CLASS[category.color])} aria-hidden />}
                    <span className="truncate">{r.payee}</span>
                  </p>
                  <p className="text-[12px] text-a-muted">
                    {cadenceLabel(r)} · {account?.name}
                    {r.paused ? (ended ? " · Finished" : " · Paused") : ` · next ${dayText(r.next_on)}`}
                    {count > 0 && ` · added ${count} ${count === 1 ? "time" : "times"}`}
                  </p>
                </div>
                <span className={cx("tabular-nums", c > 0 ? "text-a-ok" : "text-a-text")}>{formatMoney(c, account?.currency ?? api.mainCurrency, { signed: true })}</span>
                <span className="flex">
                  <IconButton
                    label={r.paused ? `Resume ${r.payee}` : `Pause ${r.payee}`}
                    onClick={async () => {
                      try {
                        // Resuming skips dates missed while paused, but never offers one already added or skipped.
                        const fromToday = nextAfter(r, addDaysIso(today, -1)) ?? r.next_on;
                        const next = r.paused && fromToday > r.next_on ? fromToday : r.next_on;
                        const saved = await updateRow("recurring", r.id, { paused: !r.paused, next_on: next });
                        api.setData((x) => ({ ...x, recurring: (x.recurring ?? []).map((y) => (y.id === r.id ? saved : y)) }));
                      } catch (e) {
                        api.onError(e);
                      }
                    }}
                  >
                    {r.paused ? <Play className="size-3.5" /> : <Pause className="size-3.5" />}
                  </IconButton>
                  <IconButton label={`Edit ${r.payee}`} onClick={() => setForm(draftFrom(r))}>
                    <Pencil className="size-3.5" />
                  </IconButton>
                  <IconButton
                    label={`Delete ${r.payee}`}
                    onClick={async () => {
                      try {
                        await deleteRow("recurring", r.id);
                        api.setData((x) => ({ ...x, recurring: (x.recurring ?? []).filter((y) => y.id !== r.id), txns: x.txns.map((t) => (t.recurring_id === r.id ? { ...t, recurring_id: null } : t)) }));
                        toast({ tone: "ok", title: `Deleted “${r.payee}”`, body: "Payments already added stay in your transactions." });
                      } catch (e) {
                        api.onError(e);
                      }
                    }}
                  >
                    <Trash2 className="size-3.5" />
                  </IconButton>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

// ── Insights ─────────────────────────────────────────────────────────────

function Panel({ title, children, testid, aside }: { title: string; children: React.ReactNode; testid: string; aside?: React.ReactNode }) {
  return (
    <section aria-label={title} className="a-card p-4 shadow-a" data-testid={testid}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="a-title">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

export function InsightsTab({ api }: { api: MoneyApi }) {
  const today = todayIso();
  const { accounts, txns, categories } = api.data;
  const currencies = [...new Set(accounts.map((a) => a.currency))];
  const [currency, setCurrency] = useState(api.mainCurrency);
  const [month, setMonth] = useState(monthOf(today));
  const ids = useMemo(() => new Set(accounts.filter((a) => a.currency === currency).map((a) => a.id)), [accounts, currency]);
  const fmt = (c: number) => formatMoney(c, currency);
  const short = (c: number) => compactMoney(c, currency);

  const ahead = useMemo(() => forecast(accounts, txns, api.data.recurring ?? [], currency, today, 90), [accounts, txns, api.data.recurring, currency, today]);
  const sum = forecastSummary(ahead);
  const worth = useMemo(() => netWorthHistory(accounts, txns, currency, today, 12), [accounts, txns, currency, today]);
  const flows = useMemo(() => flowHistory(txns, ids, today, 12), [txns, ids, today]);
  const byCat = useMemo(() => spendingByCategory(txns, categories, month, ids), [txns, categories, month, ids]);
  const catTotal = byCat.reduce((n, r) => n + r.cents, 0);
  const hasRules = (api.data.recurring ?? []).some((r) => !r.paused && ids.has(r.account_id));
  const worthChange = worth.length > 1 ? worth.at(-1)!.cents - worth[0].cents : 0;
  const avgOut = flows.length ? Math.round(flows.slice(0, -1).reduce((n, f) => n + f.spending, 0) / Math.max(1, flows.length - 1)) : 0;

  return (
    <div className="space-y-4">
      {currencies.length > 1 && (
        <div className="flex items-center gap-2 text-[13px]">
          <span className="text-a-muted">Currency</span>
          <Select aria-label="Currency" className="w-auto" value={currency} onChange={(e) => setCurrency(e.target.value)}>
            {currencies.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </Select>
        </div>
      )}

      <Panel title="The next 90 days" testid="forecast">
        {sum && (
          <p className="mb-3 text-[13px] text-a-muted" data-testid="forecast-summary">
            {hasRules ? "With what’s recurring and already dated ahead, " : "With nothing recurring yet, only what’s already dated ahead counts: "}
            about <span className="font-medium text-a-text tabular-nums">{fmt(sum.monthEnd.cents)}</span> at the end of {monthName(sum.monthEnd.day)}
            {sum.firstBelow ? (
              <>
                {" "}
                and below zero from <span className="font-medium text-a-text">{dayText(sum.firstBelow.day)}</span>, lowest {fmt(sum.low.cents)} on {dayText(sum.low.day)}.
              </>
            ) : (
              <>
                {" "}
                and <span className="font-medium text-a-text tabular-nums">{fmt(sum.end.cents)}</span> by {dayText(sum.end.day)}.
              </>
            )}
          </p>
        )}
        <LineChart data={ahead.map((p) => ({ key: p.day, label: shortDay(p.day), value: p.cents }))} title={`Projected balance, ${currency}`} format={short} projected valueHeader="Projected balance" />
        {!hasRules && <p className="mt-2 text-[12px] text-a-faint">Add recurring payments to see the months ahead take shape.</p>}
      </Panel>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Net worth, last 12 months" testid="worth-history">
          <p className="mb-3 text-[13px] text-a-muted">
            {worthChange === 0 ? "No change over the year." : worthChange > 0 ? `Up ${fmt(worthChange)} over the year.` : `Down ${fmt(-worthChange)} over the year.`}
          </p>
          <LineChart data={worth.map((w) => ({ key: w.month, label: monthText(w.month, true), value: w.cents }))} title={`Net worth by month, ${currency}`} format={short} valueHeader="Net worth" />
        </Panel>
        <Panel title="Money in and out" testid="flow-history">
          <p className="mb-3 text-[13px] text-a-muted">{avgOut ? `On average ${fmt(avgOut)} out a month over the last ${flows.length - 1} months.` : "Monthly totals, transfers left out."}</p>
          <PairColumns data={flows.map((f) => ({ key: f.month, label: monthText(f.month), a: f.income, b: f.spending }))} title={`Money in and out by month, ${currency}`} names={["In", "Out"]} format={short} />
        </Panel>
      </div>

      <Panel
        title="Spending by category"
        testid="by-category"
        aside={
          <div className="flex items-center gap-1" role="group" aria-label="Month">
            <IconButton label="Previous month" onClick={() => setMonth((m) => addMonths(m, -1))}>
              <ChevronLeft className="size-4" />
            </IconButton>
            <span className="min-w-28 text-center text-[13px] font-medium" data-testid="category-month">
              {monthText(month, true)}
            </span>
            <IconButton label="Next month" disabled={month >= monthOf(today)} reason="This is the current month" onClick={() => setMonth((m) => addMonths(m, 1))}>
              <ChevronRight className="size-4" />
            </IconButton>
          </div>
        }
      >
        {byCat.length === 0 ? (
          <p className="py-4 text-center text-[13px] text-a-muted">No spending this month.</p>
        ) : (
          <ol className="space-y-2.5">
            {byCat.map((r) => {
              const name = r.category?.name ?? "No category";
              return (
                <li key={r.category?.id ?? "none"} data-category={name}>
                  <div className="flex items-baseline gap-3 text-[13px]">
                    <span className="min-w-0 flex-1 truncate">{name}</span>
                    <span className="text-[12px] text-a-muted tabular-nums">{Math.round((r.cents / catTotal) * 100)}%</span>
                    <span className="w-24 text-right tabular-nums">{fmt(r.cents)}</span>
                  </div>
                  <div className="mt-1 h-2 rounded-full bg-a-sunken" aria-hidden>
                    <div className={cx("h-2 rounded-full", r.category ? COLOR_CLASS[r.category.color] : "bg-a-faint")} style={{ width: `${Math.max(1, (r.cents / byCat.reduce((m, x) => Math.max(m, x.cents), 0)) * 100)}%` }} />
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </Panel>
    </div>
  );
}
