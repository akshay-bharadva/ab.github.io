"use client";

import { ChevronLeft, ChevronRight, Copy, Plus, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { todayIso } from "@/lib/os/dates";
import { COLORS, deleteRow, insertRow, insertRows, setBudget } from "@/lib/os/db";
import { addMonths, budgetRows, cents, formatMoney, monthFlow, monthOf, parseMoney, STARTER_CATEGORIES, toAmount, type Budget, type Category } from "@/lib/os/money";
import { Button, cx, IconButton, Input, Select } from "../admin-ui";
import { useToast } from "../toast";
import type { MoneyApi } from "./money";
import { COLOR_CLASS } from "./shared";

const monthName = (m: string) => new Date(`${m}T00:00`).toLocaleDateString("en-GB", { month: "long", year: "numeric" });

export function BudgetTab({ api }: { api: MoneyApi }) {
  const { accounts, categories, txns, budgets } = api.data;
  const { toast } = useToast();
  const [month, setMonth] = useState(() => monthOf(todayIso()));
  const currency = api.mainCurrency;
  // Budgets count spending in accounts of the main currency only (no exchange rates).
  const ids = useMemo(() => new Set(accounts.filter((a) => a.currency === currency).map((a) => a.id)), [accounts, currency]);
  const otherCurrencies = [...new Set(accounts.map((a) => a.currency))].filter((c) => c !== currency);

  const active = budgetRows(categories, budgets, txns, month, ids);
  const byCategory = new Map(active.map((r) => [r.category.id, r]));
  const expense = categories.filter((c) => c.kind === "expense");
  const totalBudget = active.reduce((s, r) => s + r.budget, 0);
  const totalSpent = active.reduce((s, r) => s + Math.max(0, r.spent), 0);
  const flow = monthFlow(txns, month, ids);
  const thisMonthHasBudgets = budgets.some((b) => b.month === month);
  const lastMonthBudgets = budgets.filter((b) => b.month === addMonths(month, -1));

  const saveBudget = async (category: Category, input: string) => {
    const c = input.trim() ? parseMoney(input) : 0;
    if (c === null || c < 0) return toast({ tone: "bad", title: "A budget is a positive amount, like 300" });
    try {
      const saved = await setBudget(category.id, month, c ? toAmount(c) : null);
      api.setData((d) => ({ ...d, budgets: [...d.budgets.filter((b) => !(b.category_id === category.id && b.month === month)), ...(saved ? [saved] : [])] }));
    } catch (e) {
      api.onError(e);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <IconButton label="Previous month" onClick={() => setMonth((m) => addMonths(m, -1))}>
          <ChevronLeft className="size-4" />
        </IconButton>
        <h2 className="min-w-40 text-center text-[16px] font-semibold" aria-live="polite">
          {monthName(month)}
        </h2>
        <IconButton label="Next month" onClick={() => setMonth((m) => addMonths(m, 1))}>
          <ChevronRight className="size-4" />
        </IconButton>
        {month !== monthOf(todayIso()) && (
          <Button variant="ghost" size="sm" onClick={() => setMonth(monthOf(todayIso()))}>
            This month
          </Button>
        )}
        {!thisMonthHasBudgets && lastMonthBudgets.length > 0 && (
          <Button
            variant="secondary"
            size="sm"
            className="ml-auto"
            icon={<Copy className="size-3.5" />}
            onClick={async () => {
              try {
                const rows = await insertRows(
                  "budgets",
                  lastMonthBudgets.map((b) => ({ category_id: b.category_id, month, amount: toAmount(cents(b.amount)) })),
                );
                api.setData((d) => ({ ...d, budgets: [...d.budgets, ...(rows as Budget[])] }));
                toast({ tone: "ok", title: `Copied ${rows.length} budgets from ${monthName(addMonths(month, -1))}` });
              } catch (e) {
                api.onError(e);
              }
            }}
          >
            Copy last month’s budgets
          </Button>
        )}
      </div>

      <dl className="grid gap-3 sm:grid-cols-4">
        {[
          ["Income", formatMoney(flow.income, currency), "text-a-ok"],
          ["Spent", formatMoney(flow.spending, currency), ""],
          ["Budgeted", formatMoney(totalBudget, currency), ""],
          ["Left to spend", totalBudget ? formatMoney(totalBudget - totalSpent, currency) : "—", totalBudget - totalSpent < 0 ? "text-a-bad" : ""],
        ].map(([label, value, tone]) => (
          <div key={label} className="rounded-xl border border-a-line bg-a-panel px-4 py-3 shadow-a">
            <dt className="text-[12px] text-a-muted">{label}</dt>
            <dd className={cx("mt-0.5 text-[18px] font-semibold tabular-nums", tone)}>{value}</dd>
          </div>
        ))}
      </dl>
      {otherCurrencies.length > 0 && (
        <p className="text-[12px] text-a-muted">
          Budgets are in {currency}; spending in {otherCurrencies.join(", ")} accounts isn’t counted here.
        </p>
      )}

      {categories.length === 0 ? (
        <div className="rounded-xl border border-dashed border-a-line-strong p-5 text-[13px]">
          <p className="font-medium">No categories yet</p>
          <p className="mt-0.5 mb-3 text-a-muted">Start with a common set and rename or delete what you don’t need.</p>
          <Button
            onClick={async () => {
              try {
                const rows = await insertRows(
                  "categories",
                  STARTER_CATEGORIES.map((c, i) => ({ ...c, sort_order: i })),
                );
                api.setData((d) => ({ ...d, categories: [...d.categories, ...(rows as Category[])] }));
              } catch (e) {
                api.onError(e);
              }
            }}
          >
            Add starter categories
          </Button>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-a-line bg-a-panel shadow-a">
          <div className="grid grid-cols-[minmax(0,1.3fr)_120px_minmax(0,2fr)_110px] gap-3 border-b border-a-line px-4 py-2 text-[11.5px] font-medium text-a-muted max-sm:hidden">
            <span>Category</span>
            <span className="text-right">Budget</span>
            <span>Spent</span>
            <span className="text-right">Left</span>
          </div>
          <ul className="divide-y divide-a-line">
            {expense.map((c) => {
              const row = byCategory.get(c.id);
              const budget = row?.budget ?? 0;
              const spent = row?.spent ?? 0;
              const ratio = budget ? spent / budget : 0;
              return (
                <li key={c.id} className="grid grid-cols-[minmax(0,1.3fr)_120px_minmax(0,2fr)_110px] items-center gap-3 px-4 py-2 max-sm:grid-cols-2" data-budget={c.name}>
                  <span className="flex min-w-0 items-center gap-2 text-[13.5px]">
                    <span className={cx("size-2 shrink-0 rounded-full", COLOR_CLASS[c.color])} />
                    <span className="truncate">{c.name}</span>
                  </span>
                  <Input
                    key={`${c.id}:${month}:${budget}`}
                    aria-label={`Budget for ${c.name}`}
                    inputMode="decimal"
                    placeholder="—"
                    defaultValue={budget ? toAmount(budget) : ""}
                    className="h-8 text-right tabular-nums"
                    onBlur={(e) => {
                      const now = e.target.value.trim() ? parseMoney(e.target.value) : 0;
                      if (now !== budget) saveBudget(c, e.target.value);
                    }}
                    onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
                  />
                  <span className="min-w-0">
                    <span className="flex justify-between text-[12px] text-a-muted tabular-nums">
                      <span>{formatMoney(spent, currency)}</span>
                      {budget > 0 && <span>{Math.round(ratio * 100)}%</span>}
                    </span>
                    {budget > 0 && (
                      <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-a-sunken" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(Math.min(ratio, 1) * 100)} aria-label={`${c.name}: ${Math.round(ratio * 100)}% of budget`}>
                        <span className={cx("block h-full rounded-full", ratio > 1 ? "bg-a-bad" : ratio > 0.9 ? "bg-a-warn" : COLOR_CLASS[c.color])} style={{ width: `${Math.min(ratio, 1) * 100}%` }} />
                      </span>
                    )}
                  </span>
                  <span className={cx("text-right text-[13px] font-medium tabular-nums", budget && budget - spent < 0 ? "text-a-bad" : !budget && "text-a-faint")}>{budget ? formatMoney(budget - spent, currency) : "—"}</span>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {categories.length > 0 && <CategoryManager api={api} />}
    </div>
  );
}

function CategoryManager({ api }: { api: MoneyApi }) {
  const { categories, txns } = api.data;
  const { toast } = useToast();
  const [name, setName] = useState("");
  const [kind, setKind] = useState<Category["kind"]>("expense");
  const [confirm, setConfirm] = useState<string | null>(null);
  const used = (id: string) => txns.filter((t) => t.category_id === id).length;

  return (
    <details className="rounded-xl border border-a-line bg-a-panel shadow-a">
      <summary className="cursor-pointer px-4 py-2.5 text-[13px] font-medium">Categories ({categories.length})</summary>
      <div className="space-y-3 border-t border-a-line p-4">
        <ul className="flex flex-wrap gap-1.5">
          {categories.map((c) => (
            <li key={c.id} className="flex items-center gap-1.5 rounded-full border border-a-line py-0.5 pr-1 pl-2.5 text-[12.5px]" data-category={c.name}>
              <span className={cx("size-1.5 rounded-full", COLOR_CLASS[c.color])} />
              {c.name}
              <span className="text-a-faint">{c.kind === "income" ? "· income" : ""}</span>
              {confirm === c.id ? (
                <button
                  type="button"
                  className="px-1 text-[11.5px] font-medium text-a-bad"
                  onClick={async () => {
                    try {
                      await deleteRow("categories", c.id);
                      api.setData((d) => ({
                        ...d,
                        categories: d.categories.filter((x) => x.id !== c.id),
                        budgets: d.budgets.filter((b) => b.category_id !== c.id),
                        txns: d.txns.map((t) => (t.category_id === c.id ? { ...t, category_id: null } : t)),
                      }));
                      toast({ tone: "ok", title: `“${c.name}” deleted`, body: used(c.id) ? "Its transactions are kept, uncategorised." : undefined });
                    } catch (e) {
                      api.onError(e);
                    }
                  }}
                >
                  Delete{used(c.id) ? ` (${used(c.id)} uses)` : ""}
                </button>
              ) : (
                <button type="button" aria-label={`Delete category ${c.name}`} className="rounded-full p-0.5 text-a-faint hover:text-a-bad" onClick={() => setConfirm(c.id)}>
                  <Trash2 className="size-3" />
                </button>
              )}
            </li>
          ))}
        </ul>
        <form
          className="flex flex-wrap gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!name.trim()) return;
            try {
              const created = (await insertRow("categories", { name: name.trim(), kind, color: COLORS[categories.length % COLORS.length], sort_order: categories.length })) as Category;
              api.setData((d) => ({ ...d, categories: [...d.categories, created] }));
              setName("");
            } catch (err) {
              api.onError(err);
            }
          }}
        >
          <Input id="new-category" aria-label="New category" placeholder="New category" className="w-48" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
          <Select aria-label="Kind" className="w-auto" value={kind} onChange={(e) => setKind(e.target.value as Category["kind"])}>
            <option value="expense">Spending</option>
            <option value="income">Income</option>
          </Select>
          <Button type="submit" variant="secondary" icon={<Plus className="size-3.5" />} disabled={!name.trim()}>
            Add category
          </Button>
        </form>
      </div>
    </details>
  );
}
