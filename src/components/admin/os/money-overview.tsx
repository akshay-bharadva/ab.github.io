"use client";

import { ArrowRight } from "lucide-react";
import { useEffect, useMemo, useRef } from "react";
import { todayIso } from "@/lib/os/dates";
import { budgetRows, byDateDesc, cents, compactMoney, formatMoney, monthEnd, monthFlow, spendingPace, type Account, type Budget, type Category, type Txn } from "@/lib/os/money";
import { balanceSeries, dailyFlow, inDays, payday, upcoming } from "@/lib/os/money-board";
import { forecast, spendingByCategory, type Recurring } from "@/lib/os/money-plan";
import { cx } from "../admin-ui";

// A category's own colour, used only as a small swatch beside its name.
const SWATCH: Record<string, string> = { green: "var(--a-solid-green)", blue: "var(--a-solid-blue)", teal: "var(--a-solid-teal)", orange: "var(--a-solid-amber)", amber: "var(--a-solid-amber)", violet: "var(--a-solid-violet)", red: "var(--a-solid-rose)", pink: "var(--a-solid-rose)", gray: "var(--a-faint)" };
const swatch = (c: Category | null) => (c ? (SWATCH[c.color] ?? "var(--a-faint)") : "var(--a-line-strong)");

const shortDate = (day: string) => new Date(`${day}T00:00`).toLocaleDateString("en-CA", { month: "short", day: "numeric" });
const idsOf = (accounts: Account[], currency: string) => new Set(accounts.filter((a) => a.currency === currency).map((a) => a.id));

/** The month in one sentence and a row of figures, with the capture box beside it. */
export function MoneyHead({ accounts, txns, rules, currency, worth, month, capture, children }: { accounts: Account[]; txns: Txn[]; rules: Recurring[]; currency: string; worth: { currency: string; cents: number }[]; month: string; capture: React.ReactNode; children?: React.ReactNode }) {
  const today = todayIso();
  const ids = idsOf(accounts, currency);
  const flow = monthFlow(txns, month, ids);
  const pace = spendingPace(txns, today, ids);
  const live = rules.filter((r) => !r.paused && ids.has(r.account_id));
  const end = live.length ? forecast(accounts, txns, live, currency, today, 31).find((p) => p.day === monthEnd(month)) : undefined;
  const monthName = new Date(`${month}T00:00`).toLocaleDateString("en-CA", { month: "long" });
  return (
    <header className="grid min-w-0 gap-x-8 gap-y-6 xl:col-span-12 xl:grid-cols-12">
      <div className="min-w-0 xl:col-span-8">
        <p className="a-label">
          {monthName}, day {Number(today.slice(8, 10))} of {Number(monthEnd(month).slice(8, 10))}
        </p>
        <h2 className="a-display mt-2 !text-[clamp(34px,2.6vw+14px,56px)]">
          <span className="tabular-nums">{formatMoney(flow.spending, currency)}</span> out so far.
        </h2>
        <p className="mt-3 max-w-2xl text-[15.5px] text-a-muted">
          {pace && <span data-testid="spending-pace">Spending: {pace.line}</span>}
          {pace && end && " "}
          {end && (
            <span data-testid="month-end">
              By the month’s end, about <span className="font-semibold text-a-text tabular-nums">{formatMoney(end.cents, currency)}</span>.
            </span>
          )}
        </p>
      </div>
      <div className="flex min-w-0 flex-col justify-end xl:col-span-4 [&>*]:m-0">{capture}</div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 border-y border-a-line py-3 sm:flex sm:flex-wrap xl:col-span-12">
          {worth.map((w) => (
            <div key={w.currency} className="flex flex-wrap items-baseline gap-x-2 sm:border-l sm:border-a-line sm:px-5 sm:first:border-l-0 sm:first:pl-0" data-net-worth={w.currency}>
              <dd className={cx("a-serif text-[30px] leading-none tabular-nums", w.cents < 0 && "text-a-bad")}>{formatMoney(w.cents, w.currency)}</dd>
              <dt className="text-[12.5px] text-a-muted">net worth{worth.length > 1 ? ` · ${w.currency}` : ""}</dt>
            </div>
          ))}
          <div className="flex flex-wrap items-baseline gap-x-2 sm:border-l sm:border-a-line sm:px-5">
            <dd className="a-serif text-[30px] leading-none tabular-nums">{compactMoney(flow.income, currency)}</dd>
            <dt className="text-[12.5px] text-a-muted">in this month</dt>
          </div>
          <div className="flex flex-wrap items-baseline gap-x-2 sm:border-l sm:border-a-line sm:px-5">
            <dd className="a-serif text-[30px] leading-none tabular-nums">{flow.income ? `${Math.round((flow.spending / flow.income) * 100)}%` : "–"}</dd>
            <dt className="text-[12.5px] text-a-muted">of it spent</dt>
          </div>
      </dl>
      {children}
    </header>
  );
}

/**
 * The month as an axis, one column per day: the balance as a line (solid up
 * to today, dashed ahead from recurring rules), each day's money in and out
 * as bars on their own scale below, and recurring payments due as marks.
 */
export function MonthAxis({ accounts, txns, rules, currency, month }: { accounts: Account[]; txns: Txn[]; rules: Recurring[]; currency: string; month: string }) {
  const today = todayIso();
  const ids = idsOf(accounts, currency);
  const dayIndex = Number(today.slice(8, 10)) - 1;
  const days = useMemo(() => dailyFlow(txns, ids, month), [txns, ids, month]);
  const past = useMemo(() => balanceSeries(accounts, txns, currency, today, dayIndex), [accounts, txns, currency, today, dayIndex]);
  const live = rules.filter((r) => !r.paused && ids.has(r.account_id));
  const ahead = live.length && today < monthEnd(month) ? forecast(accounts, txns, live, currency, today, days.length - 1 - dayIndex).slice(1) : [];
  const due = upcoming(rules, ids, today, days.length - dayIndex, 40).filter((u) => u.day <= monthEnd(month));
  const balance = [...past, ...ahead];

  const W = 1000;
  const H = 150;
  const n = days.length;
  const x = (i: number) => ((i + 0.5) / n) * W;
  // Scaled to the month's own range (with a little room), so small changes show.
  const min = Math.min(...balance.map((p) => p.cents));
  const max = Math.max(...balance.map((p) => p.cents));
  const room = Math.max((max - min) * 0.15, Math.abs(max) * 0.02, 100);
  const lo = min - room;
  const hi = max + room;
  const y = (c: number) => 10 + (1 - (c - lo) / (hi - lo || 1)) * (H - 20);
  const path = (pts: { cents: number }[], offset: number) => pts.map((p, i) => `${i ? "L" : "M"} ${x(i + offset).toFixed(1)} ${y(p.cents).toFixed(1)}`).join(" ");
  const pastLine = path(past, 0);
  const aheadLine = ahead.length ? `M ${x(dayIndex).toFixed(1)} ${y(past.at(-1)!.cents).toFixed(1)} ${path(ahead, dayIndex + 1).replace(/^M/, "L")}` : "";
  const area = `${pastLine} L ${x(past.length - 1).toFixed(1)} ${H} L ${x(0).toFixed(1)} ${H} Z`;
  const peak = Math.max(1, ...days.map((d) => Math.max(d.income, d.spending)));
  const todayAt = `${((dayIndex + 0.5) / n) * 100}%`;
  const low = balance.reduce((a, b) => (b.cents < a.cents ? b : a), balance[0]);
  // On a narrow screen the month scrolls: open it with today in view.
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = scroller.current;
    if (el && el.scrollWidth > el.clientWidth) el.scrollLeft = (el.scrollWidth * (dayIndex + 0.5)) / n - (el.clientWidth * 2) / 3;
  }, [dayIndex, n]);

  return (
    <section aria-label="The month" className="a-card min-w-0 px-6 pt-5 pb-6 xl:col-span-12">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 className="a-h2">The month, day by day</h2>
        <p className="text-[12.5px] text-a-muted">
          Balance {formatMoney(past.at(-1)?.cents ?? 0, currency)} today · lowest {formatMoney(low.cents, currency)} on {shortDate(low.day)}
          {ahead.length ? " · dashed: expected from recurring" : ""}
        </p>
      </div>
      {/* On a narrow screen it scrolls sideways; focusable, so the arrow keys can scroll it too. */}
      <div ref={scroller} className="mt-4 overflow-x-auto" tabIndex={0} role="group" aria-label="The month, day by day (scrolls sideways)">
        <div className="relative min-w-[720px]">
          <span className="absolute inset-y-0 z-10 w-px bg-a-accent" style={{ left: todayAt }} aria-hidden />
          {/* Balance */}
          <p className="text-[12px] font-medium text-a-muted">Balance</p>
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="mt-1 h-36 w-full" role="img" aria-label={`Balance through ${shortDate(month)} to ${shortDate(monthEnd(month))}, ${formatMoney(past.at(-1)?.cents ?? 0, currency)} today`}>
            {lo < 0 && hi > 0 && <line x1={0} x2={W} y1={y(0)} y2={y(0)} stroke="var(--a-line-strong)" strokeDasharray="3 4" vectorEffect="non-scaling-stroke" />}
            <path d={area} fill="var(--a-text)" opacity="0.06" />
            <path d={pastLine} fill="none" stroke="var(--a-text)" strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
            {aheadLine && <path d={aheadLine} fill="none" stroke="var(--a-muted)" strokeWidth="2" strokeDasharray="5 5" vectorEffect="non-scaling-stroke" />}
          </svg>
          {/* In and out, mirrored around a baseline */}
          <p className="mt-4 flex gap-4 text-[12px] text-a-muted">
            <span className="font-medium">Each day</span>
            <span className="flex items-center gap-1.5">
              <span className="size-2 rounded-sm bg-a-ok" aria-hidden /> in
            </span>
            <span className="flex items-center gap-1.5">
              <span className="size-2 rounded-sm bg-a-text" aria-hidden /> out
            </span>
          </p>
          <div className="mt-1 grid h-28" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>
            {days.map((d, i) => (
              <div key={d.day} className={cx("group relative flex flex-col items-center", i > dayIndex && "opacity-40")} title={`${shortDate(d.day)}: in ${formatMoney(d.income, currency)}, out ${formatMoney(d.spending, currency)}`}>
                <div className="flex h-1/2 w-full items-end justify-center">{d.income > 0 && <span className="w-[56%] max-w-3 rounded-t-[3px] bg-a-ok" style={{ height: `${Math.max(4, (d.income / peak) * 100)}%` }} />}</div>
                <div className="h-px w-full bg-a-line-strong" />
                <div className="flex h-1/2 w-full items-start justify-center">{d.spending > 0 && <span className="w-[56%] max-w-3 rounded-b-[3px] bg-a-text" style={{ height: `${Math.max(4, (d.spending / peak) * 100)}%` }} />}</div>
              </div>
            ))}
          </div>
          {/* Recurring due */}
          {due.length > 0 && (
            <div className="relative mt-3 h-6" aria-label="Recurring due this month">
              {due.map((u) => {
                const i = Number(u.day.slice(8, 10)) - 1;
                return <span key={u.key} title={`${shortDate(u.day)} · ${u.payee} · ${formatMoney(u.cents, currency, { signed: true })}`} className={cx("absolute top-1 size-3 -translate-x-1/2 rotate-45 rounded-[2px] border-2", u.cents > 0 ? "border-a-ok bg-a-ok" : "border-a-text bg-a-panel")} style={{ left: `${((i + 0.5) / n) * 100}%` }} />;
              })}
            </div>
          )}
          {/* Dates */}
          <div className="mt-2 grid text-[11px] text-a-faint tabular-nums" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }} aria-hidden>
            {days.map((d, i) => (
              <span key={d.day} className={cx("text-center", i === dayIndex && "font-semibold text-a-accent")}>
                {i === 0 || i === dayIndex || (i + 1) % 5 === 0 ? i + 1 : ""}
              </span>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

/** Recurring payments ahead in date order, with payday called out. */
export function ComingUp({ rules, accounts, currency, onOpen }: { rules: Recurring[]; accounts: Account[]; currency: string; onOpen: () => void }) {
  const today = todayIso();
  const list = upcoming(rules, idsOf(accounts, currency), today, 45, 7);
  const { next, before } = payday(list);
  return (
    <section aria-label="Coming up" className="min-w-0 xl:col-span-4">
      <Heading title="Ahead" onOpen={onOpen} action="Recurring" />
      <p className="mt-2 text-[12.5px] text-a-muted">{list.length ? (next ? `${formatMoney(before, currency)} goes out before payday, ${inDays(next.day, today).toLowerCase()}.` : "From your recurring payments.") : "Nothing recurring in the next weeks."}</p>
      {list.length > 0 && (
        <ol className="mt-3 divide-y divide-a-line border-y border-a-line">
          {list.map((u) => (
            <li key={u.key} className={cx("grid grid-cols-[64px_minmax(0,1fr)_auto] items-baseline gap-3 py-2.5", u === next && "font-semibold")}>
              <span className="text-[12.5px] text-a-muted tabular-nums">{u.day === today ? "Today" : shortDate(u.day)}</span>
              <span className="min-w-0 truncate text-[14px]">
                {u.payee || "Recurring"}
                {u === next && <span className="ml-2 text-[11.5px] font-medium text-a-ok">payday</span>}
              </span>
              <span className={cx("text-[14px] tabular-nums", u.cents > 0 && "text-a-ok")}>{formatMoney(u.cents, currency, { signed: u.cents > 0 })}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

/** This month's spending by category as bars, with each budget as a mark on its bar. */
export function WhereItGoes({ categories, budgets, txns, accounts, currency, month, onOpen }: { categories: Category[]; budgets: Budget[]; txns: Txn[]; accounts: Account[]; currency: string; month: string; onOpen: () => void }) {
  const ids = idsOf(accounts, currency);
  const by = spendingByCategory(txns, categories, month, ids).filter((s) => s.cents > 0);
  const budget = new Map(budgetRows(categories, budgets, txns, month, ids).map((r) => [r.category.id, r.budget]));
  const scale = Math.max(1, ...by.map((s) => Math.max(s.cents, (s.category && budget.get(s.category.id)) || 0)));
  return (
    <section aria-label="Where it goes" className="min-w-0 xl:col-span-4">
      <Heading title="Where it goes" onOpen={onOpen} action="Budget" />
      {by.length === 0 ? (
        <p className="mt-3 text-[13.5px] text-a-muted">No spending this month yet.</p>
      ) : (
        <ul className="mt-3 space-y-3">
          {by.slice(0, 7).map((s) => {
            const b = s.category ? budget.get(s.category.id) : undefined;
            return (
              <li key={s.category?.id ?? "none"} className="text-[13.5px]">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="size-2.5 shrink-0 rounded-sm" style={{ background: swatch(s.category) }} aria-hidden />
                    <span className="truncate">{s.category?.name ?? "No category"}</span>
                  </span>
                  <span className="text-a-muted tabular-nums">
                    <span className={cx("font-semibold", b && s.cents > b ? "text-a-bad" : "text-a-text")}>{compactMoney(s.cents, currency)}</span>
                    {b ? ` of ${compactMoney(b, currency)}` : ""}
                  </span>
                </div>
                <div className="relative mt-1.5 h-2 rounded-full bg-a-sunken">
                  <div className={cx("h-full rounded-full", b && s.cents > b ? "bg-a-bad" : "bg-a-text")} style={{ width: `${(s.cents / scale) * 100}%` }} />
                  {b && <span className="absolute -top-1 -bottom-1 w-0.5 rounded bg-a-accent" style={{ left: `${(b / scale) * 100}%` }} title={`Budget ${formatMoney(b, currency)}`} />}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** The latest transactions, as a ledger. */
export function Ledger({ txns, categories, accounts, onOpen }: { txns: Txn[]; categories: Category[]; accounts: Account[]; onOpen: () => void }) {
  const latest = [...txns].filter((t) => !t.transfer_id).sort(byDateDesc).slice(0, 7);
  const cur = new Map(accounts.map((a) => [a.id, a.currency]));
  const cat = new Map(categories.map((c) => [c.id, c]));
  const today = todayIso();
  return (
    <section aria-label="Latest" className="min-w-0 xl:col-span-4">
      <Heading title="Latest" onOpen={onOpen} action="Transactions" />
      {latest.length === 0 ? (
        <p className="mt-3 text-[13.5px] text-a-muted">No transactions yet.</p>
      ) : (
        <ul className="mt-3 divide-y divide-a-line border-y border-a-line">
          {latest.map((t) => {
            const c = t.category_id ? (cat.get(t.category_id) ?? null) : null;
            const v = cents(t.amount);
            return (
              <li key={t.id} className="grid grid-cols-[52px_minmax(0,1fr)_auto] items-baseline gap-3 py-2.5">
                <span className="text-[12.5px] text-a-muted tabular-nums">{t.date === today ? "Today" : shortDate(t.date)}</span>
                <span className="min-w-0">
                  <span className="block truncate text-[14px]">{t.payee || "No payee"}</span>
                  <span className="flex items-center gap-1.5 text-[11.5px] text-a-muted">
                    <span className="size-2 rounded-sm" style={{ background: swatch(c) }} aria-hidden />
                    {c?.name ?? "No category"}
                  </span>
                </span>
                <span className={cx("text-[14px] tabular-nums", v > 0 && "text-a-ok")}>{formatMoney(v, cur.get(t.account_id) ?? "CAD", { signed: v > 0 })}</span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function Heading({ title, action, onOpen }: { title: string; action: string; onOpen: () => void }) {
  return (
    <h2 className="a-label flex items-center gap-2">
      {title}
      <span className="h-px flex-1 bg-a-line" />
      <button type="button" onClick={onOpen} className="inline-flex items-center gap-1 font-medium normal-case tracking-normal text-a-muted hover:text-a-text">
        {action} <ArrowRight className="size-3" aria-hidden />
      </button>
    </h2>
  );
}
