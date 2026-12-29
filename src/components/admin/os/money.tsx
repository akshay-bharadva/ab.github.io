"use client";

import { ArrowLeftRight, Landmark, Plus, Search, Trash2, Wallet } from "lucide-react";
import { Fragment, useEffect, useMemo, useState } from "react";
import { todayIso } from "@/lib/os/dates";
import { deleteRow, insertRow, insertRows, listAll, listRows, updateRow } from "@/lib/os/db";
import {
  ACCOUNT_TYPES,
  balances,
  byDateDesc,
  categoryMemory,
  cents,
  formatMoney,
  guessCurrency,
  monthOf,
  netWorth,
  normPayee,
  parseMoney,
  toAmount,
  type Account,
  type AccountType,
  type Budget,
  type Category,
  type Txn,
} from "@/lib/os/money";
import type { Recurring } from "@/lib/os/money-plan";
import { Shell } from "../admin-shell";
import { Button, cx, Drawer, DrawerActions, DrawerHead, EmptyState, ErrorText, Field, focusField, Input, PageHead, SectionHead, Select, Skeleton, useDrawerDirty } from "../admin-ui";
import { GateNotice } from "../screens";
import { useToast } from "../toast";
import { useAdminGate } from "../use-admin-gate";
import { BudgetTab } from "./money-budget";
import { ImportTab } from "./money-import";
import { DuePanel, InsightsTab, RecurringTab } from "./money-plan";
import { ComingUp, Ledger, MoneyHead, MonthAxis, WhereItGoes } from "./money-overview";
import { CAPTURED, CaptureBox } from "./capture";
import { COLOR_CLASS, OsProblem } from "./shared";

type Tab = "overview" | "transactions" | "recurring" | "budget" | "insights" | "import";
const TABS: { id: Tab; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "transactions", label: "Transactions" },
  { id: "recurring", label: "Recurring" },
  { id: "budget", label: "Budget" },
  { id: "insights", label: "Insights" },
  { id: "import", label: "Import" },
];
const PAGE = 150;

/** `recurring` is null until its migration has been run. */
export type MoneyData = { accounts: Account[]; categories: Category[]; txns: Txn[]; budgets: Budget[]; recurring: Recurring[] | null };
export type MoneyApi = {
  data: MoneyData;
  setData: (f: (d: MoneyData) => MoneyData) => void;
  onError: (e: unknown) => void;
  /** The currency budgets are in: the one most accounts use. */
  mainCurrency: string;
};

const dayLabel = (day: string) => {
  const [y, m, d] = day.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  return date.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", ...(y !== new Date().getFullYear() ? { year: "numeric" } : {}) });
};

export function MoneyScreen() {
  const { screen, error: gateError } = useAdminGate(["ready"]);
  const [data, setDataState] = useState<MoneyData | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [tab, setTabState] = useState<Tab>("overview");
  const [accountFilter, setAccountFilter] = useState("");

  useEffect(() => {
    const fromHash = () => {
      const h = location.hash.slice(1) as Tab;
      if (TABS.some((t) => t.id === h)) setTabState(h);
    };
    fromHash();
    window.addEventListener("hashchange", fromHash);
    return () => window.removeEventListener("hashchange", fromHash);
  }, []);
  const setTab = (t: Tab) => {
    setTabState(t);
    history.replaceState(null, "", `#${t}`);
  };

  // Spending captured from the box at the top (or anywhere) shows up straight away.
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const refresh = () => setVersion((v) => v + 1);
    window.addEventListener(CAPTURED, refresh);
    return () => window.removeEventListener(CAPTURED, refresh);
  }, []);

  useEffect(() => {
    if (screen !== "ready") return;
    // Recurring is newer: if its table isn't there yet, the rest of Money still works.
    Promise.all([listAll("accounts"), listAll("categories"), listRows("transactions"), listRows("budgets"), listRows("recurring").catch(() => null)]).then(([accounts, categories, txns, budgets, recurring]) => {
      setDataState({
        accounts: accounts.sort((a, b) => a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at)),
        categories: categories.sort((a, b) => a.kind.localeCompare(b.kind) || a.sort_order - b.sort_order || a.name.localeCompare(b.name)),
        txns,
        budgets,
        recurring,
      });
    }, setError);
  }, [screen, version]);

  const mainCurrency = useMemo(() => {
    const count = new Map<string, number>();
    for (const a of data?.accounts ?? []) count.set(a.currency, (count.get(a.currency) ?? 0) + 1);
    return [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? guessCurrency();
  }, [data?.accounts]);

  if (screen !== "ready") return <GateNotice screen={screen} error={gateError} />;

  const api: MoneyApi | null = data ? { data, setData: (f) => setDataState((d) => (d ? f(d) : d)), onError: setError, mainCurrency } : null;

  return (
    <Shell title="Money" crumbs={[{ label: "Life" }]} wide>
      <PageHead
        title="Money"
        lede="Accounts, spending and budgets. Amounts are stored exactly, never rounded."
        actions={
          <>
          {api && api.data.accounts.length > 0 && (
            <div role="tablist" aria-label="Money" className="flex max-w-full overflow-x-auto rounded-full border border-a-line bg-a-panel p-1">
              {TABS.map((t) => (
                <button
                  key={t.id}
                  role="tab"
                  type="button"
                  aria-selected={tab === t.id}
                  onClick={() => setTab(t.id)}
                  className="shrink-0 rounded-full px-4 py-1.5 text-[13px] font-medium whitespace-nowrap text-a-muted hover:text-a-text aria-selected:bg-a-sunken aria-selected:text-a-text"
                >
                  {t.label}
                </button>
              ))}
            </div>
          )}
          </>
        }
      />
      <OsProblem error={error} />

      {!api ? (
        <div className="grid gap-3 sm:grid-cols-3">
          <Skeleton className="h-24 rounded-xl" />
          <Skeleton className="h-24 rounded-xl" />
          <Skeleton className="h-24 rounded-xl" />
        </div>
      ) : api.data.accounts.length === 0 ? (
        <FirstAccount api={api} />
      ) : tab === "overview" ? (
        <Overview
          api={api}
          onOpenAccount={(id) => {
            setAccountFilter(id);
            setTab("transactions");
          }}
          onTab={setTab}
        />
      ) : tab === "transactions" ? (
        <TransactionsTab api={api} accountFilter={accountFilter} setAccountFilter={setAccountFilter} />
      ) : tab === "recurring" ? (
        <RecurringTab api={api} />
      ) : tab === "budget" ? (
        <BudgetTab api={api} />
      ) : tab === "insights" ? (
        <InsightsTab api={api} />
      ) : (
        <ImportTab
          api={api}
          onDone={(accountId) => {
            setAccountFilter(accountId);
            setTab("transactions");
          }}
        />
      )}
    </Shell>
  );
}

// ── Accounts ─────────────────────────────────────────────────────────────

type AccountDraft = { name: string; type: AccountType; currency: string; institution: string; opening: string };

function AccountForm({ initial, submitLabel, onSubmit, onCancel }: { initial: AccountDraft; submitLabel: string; onSubmit: (row: Partial<Account>) => Promise<void>; onCancel?: () => void }) {
  const [d, setD] = useState(initial);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const dirty = JSON.stringify(d) !== JSON.stringify(initial);
  useDrawerDirty(dirty && !busy);
  const set = (p: Partial<AccountDraft>) => {
    setProblem(null);
    setD((x) => ({ ...x, ...p }));
  };
  return (
    <form
      className="space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        const opening = d.opening.trim() ? parseMoney(d.opening) : 0;
        if (!d.name.trim()) return setProblem("Give the account a name.");
        if (!/^[A-Z]{3}$/.test(d.currency)) return setProblem("Currency is a three-letter code, like EUR or INR.");
        if (opening === null) return setProblem("The opening balance isn’t a number.");
        setBusy(true);
        await onSubmit({ name: d.name.trim(), type: d.type, currency: d.currency, institution: d.institution.trim(), opening_balance: toAmount(opening) });
        setBusy(false);
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="account-name" label="Name">
          <Input id="account-name" autoFocus value={d.name} maxLength={60} placeholder="Everyday account" onChange={(e) => set({ name: e.target.value })} />
        </Field>
        <Field id="account-type" label="Type">
          <Select id="account-type" value={d.type} onChange={(e) => set({ type: e.target.value as AccountType })}>
            {ACCOUNT_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field id="account-currency" label="Currency" hint="Three letters: INR, EUR, USD…">
          <Input id="account-currency" value={d.currency} maxLength={3} className="uppercase" onChange={(e) => set({ currency: e.target.value.toUpperCase().replace(/[^A-Z]/g, "") })} />
        </Field>
        <Field id="account-opening" label="Balance when you start tracking" hint="Negative for a card or loan you owe on.">
          <Input id="account-opening" inputMode="decimal" value={d.opening} placeholder="0.00" onChange={(e) => set({ opening: e.target.value })} />
        </Field>
        <Field id="account-institution" label="Bank" aside="Optional">
          <Input id="account-institution" value={d.institution} maxLength={80} onChange={(e) => set({ institution: e.target.value })} />
        </Field>
      </div>
      {problem && <ErrorText>{problem}</ErrorText>}
      <DrawerActions dirty={dirty}>
        <Button type="submit" busy={busy}>
          {submitLabel}
        </Button>
        {onCancel && (
          <Button type="button" variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        )}
      </DrawerActions>
    </form>
  );
}

const blankAccount = (currency: string): AccountDraft => ({ name: "", type: "checking", currency, institution: "", opening: "" });

function FirstAccount({ api }: { api: MoneyApi }) {
  return (
    <div className="mx-auto max-w-xl a-card p-6 shadow-a">
      <Landmark className="mb-2 size-5 text-a-faint" />
      <h2 className="a-h2">Start with an account</h2>
      <p className="mt-1 mb-4 text-[13px] text-a-muted">A bank account, a card or your wallet. Then add transactions by hand or import your bank’s CSV export.</p>
      <AccountForm
        initial={blankAccount(api.mainCurrency)}
        submitLabel="Add account"
        onSubmit={async (row) => {
          try {
            const created = (await insertRow("accounts", row)) as Account;
            api.setData((d) => ({ ...d, accounts: [...d.accounts, created] }));
          } catch (e) {
            api.onError(e);
          }
        }}
      />
    </div>
  );
}

// ── Overview ─────────────────────────────────────────────────────────────

function Overview({ api, onOpenAccount, onTab }: { api: MoneyApi; onOpenAccount: (id: string) => void; onTab: (t: Tab) => void }) {
  const { accounts, txns } = api.data;
  const { toast } = useToast();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Account | null>(null);
  const bal = useMemo(() => balances(accounts, txns), [accounts, txns]);
  const worth = netWorth(accounts, bal);
  const month = monthOf(todayIso());

  const main = worth.find((w) => w.currency === api.mainCurrency) ?? worth[0];
  const rules = api.data.recurring ?? [];

  return (
    <div className="space-y-4">
      {/* The month is the axis: a sentence and figures, the month day by day,
          then what's ahead, where the money goes and the latest entries. */}
      <div className="grid gap-x-8 gap-y-8 xl:grid-cols-12">
        {main && (
          <>
            <MoneyHead accounts={accounts} txns={txns} rules={rules} currency={main.currency} worth={worth} month={month} capture={<CaptureBox hero />}>
              <div className="xl:col-span-12 [&>*]:m-0">
                <DuePanel api={api} />
              </div>
            </MoneyHead>
            <MonthAxis accounts={accounts} txns={txns} rules={rules} currency={main.currency} month={month} />
            <ComingUp rules={rules} accounts={accounts} currency={main.currency} onOpen={() => onTab("recurring")} />
            <WhereItGoes categories={api.data.categories} budgets={api.data.budgets} txns={txns} accounts={accounts} currency={main.currency} month={month} onOpen={() => onTab("budget")} />
            <Ledger txns={txns} categories={api.data.categories} accounts={accounts} onOpen={() => onTab("transactions")} />
          </>
        )}
      <section aria-label="Accounts" className="min-w-0 xl:col-span-12">
        <SectionHead
          className="mb-3"
          action={
            <Button variant="secondary" size="sm" icon={<Plus className="size-3.5" />} onClick={() => setAdding((a) => !a)}>
              Add account
            </Button>
          }
        >
          Accounts
        </SectionHead>
        {adding && (
          <Drawer label="New account" onClose={() => setAdding(false)}>
            <DrawerHead title="New account" onClose={() => setAdding(false)} />
            <div className="p-4">
            <AccountForm
              initial={blankAccount(api.mainCurrency)}
              submitLabel="Add account"
              onCancel={() => setAdding(false)}
              onSubmit={async (row) => {
                try {
                  const created = (await insertRow("accounts", { ...row, sort_order: accounts.length })) as Account;
                  api.setData((d) => ({ ...d, accounts: [...d.accounts, created] }));
                  setAdding(false);
                } catch (e) {
                  api.onError(e);
                }
              }}
            />
            </div>
          </Drawer>
        )}
        <ul className="divide-y divide-a-line/70 overflow-hidden a-card">
          {accounts.map((a) => (
            <Fragment key={a.id}>
              {editing?.id === a.id && (
              <li className="contents">
              <Drawer label={`Edit ${a.name}`} onClose={() => setEditing(null)}>
              <DrawerHead title={a.name} onClose={() => setEditing(null)} />
              <div className="space-y-4 p-4">
                <AccountForm
                  initial={{ name: a.name, type: a.type, currency: a.currency, institution: a.institution, opening: toAmount(cents(a.opening_balance)) }}
                  submitLabel="Save account"
                  onCancel={() => setEditing(null)}
                  onSubmit={async (row) => {
                    try {
                      const saved = (await updateRow("accounts", a.id, row)) as Account;
                      api.setData((d) => ({ ...d, accounts: d.accounts.map((x) => (x.id === a.id ? saved : x)) }));
                      setEditing(null);
                    } catch (e) {
                      api.onError(e);
                    }
                  }}
                />
                <DeleteAccount
                  account={a}
                  count={txns.filter((t) => t.account_id === a.id).length}
                  onArchive={async () => {
                    try {
                      await updateRow("accounts", a.id, { archived_at: new Date().toISOString() });
                      api.setData((d) => ({ ...d, accounts: d.accounts.filter((x) => x.id !== a.id) }));
                      toast({ tone: "ok", title: "Account archived", body: "Its transactions are kept but no longer counted." });
                    } catch (e) {
                      api.onError(e);
                    }
                  }}
                  onDelete={async () => {
                    try {
                      await deleteRow("accounts", a.id);
                      // The database also removes the other side of any transfers.
                      api.setData((d) => {
                        const gone = new Set(d.txns.filter((t) => t.account_id === a.id && t.transfer_id).map((t) => t.transfer_id));
                        return { ...d, accounts: d.accounts.filter((x) => x.id !== a.id), txns: d.txns.filter((t) => t.account_id !== a.id && !gone.has(t.transfer_id)) };
                      });
                      toast({ tone: "ok", title: "Account deleted, with its transactions" });
                    } catch (e) {
                      api.onError(e);
                    }
                  }}
                />
              </div>
              </Drawer>
              </li>
              )}
              <li className="flex items-center gap-3 px-5 py-3.5" data-account={a.name}>
                <Wallet className="size-4 shrink-0 text-a-faint" />
                <button type="button" onClick={() => onOpenAccount(a.id)} className="min-w-0 flex-1 text-left">
                  <span className="block truncate text-[14px] font-medium">{a.name}</span>
                  <span className="block text-[12px] text-a-muted">
                    {ACCOUNT_TYPES.find((t) => t.value === a.type)?.label}
                    {a.institution && ` · ${a.institution}`}
                  </span>
                </button>
                <span className={cx("text-[15px] font-semibold tabular-nums", (bal.get(a.id) ?? 0) < 0 && "text-a-bad")} data-balance>
                  {formatMoney(bal.get(a.id) ?? 0, a.currency)}
                </span>
                <Button variant="ghost" size="sm" onClick={() => setEditing(a)}>
                  Edit
                </Button>
              </li>
            </Fragment>
          ))}
        </ul>
      </section>
      </div>

      {api.data.categories.length === 0 ? (
        <section className="rounded-xl border border-dashed border-a-line-strong p-4 text-[13px]">
          <p className="font-medium">Categories make spending and budgets meaningful.</p>
          <p className="mt-0.5 text-a-muted">Add a starter set on the Budget tab (Groceries, Rent, Eating out…) and change it as you like.</p>
          <Button variant="secondary" size="sm" className="mt-3" onClick={() => onTab("budget")}>
            Set up categories
          </Button>
        </section>
      ) : (
        <p className="text-[12.5px] text-a-muted">
          Add spending on the{" "}
          <button type="button" className="text-a-accent hover:underline" onClick={() => onTab("transactions")}>
            Transactions
          </button>{" "}
          tab, or bring in a statement with{" "}
          <button type="button" className="text-a-accent hover:underline" onClick={() => onTab("import")}>
            Import
          </button>
          .
        </p>
      )}
    </div>
  );
}

function DeleteAccount({ account, count, onArchive, onDelete }: { account: Account; count: number; onArchive: () => void; onDelete: () => void }) {
  const [confirm, setConfirm] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-2 border-t border-a-line pt-3">
      <Button variant="secondary" size="sm" onClick={onArchive}>
        Archive (closed account)
      </Button>
      {confirm ? (
        <>
          <span className="text-[12.5px] text-a-bad">
            Delete “{account.name}” and its {count} transaction{count === 1 ? "" : "s"}?
          </span>
          <Button variant="danger" size="sm" onClick={onDelete}>
            Delete for good
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setConfirm(false)}>
            Keep
          </Button>
        </>
      ) : (
        <Button variant="ghost" size="sm" icon={<Trash2 className="size-3.5" />} onClick={() => setConfirm(true)}>
          Delete…
        </Button>
      )}
    </div>
  );
}

// ── Transactions ─────────────────────────────────────────────────────────

type TxnDraft = {
  mode: "out" | "in" | "transfer";
  date: string;
  account_id: string;
  to_account_id: string;
  amount: string;
  received: string;
  payee: string;
  category_id: string;
  note: string;
  /** Set when the category was picked by hand, so the payee stops suggesting one. */
  categoryTouched: boolean;
};

function TransactionsTab({ api, accountFilter, setAccountFilter }: { api: MoneyApi; accountFilter: string; setAccountFilter: (id: string) => void }) {
  const { accounts, categories, txns } = api.data;
  const { toast } = useToast();
  const [categoryFilter, setCategoryFilter] = useState("");
  const [monthFilter, setMonthFilter] = useState("");
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(PAGE);
  const [editing, setEditing] = useState<Txn | null>(null);

  const accountOf = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);
  const categoryOf = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const memory = useMemo(() => categoryMemory(txns), [txns]);
  const payees = useMemo(() => [...new Set([...txns].sort(byDateDesc).map((t) => t.payee).filter(Boolean))].slice(0, 300), [txns]);
  const months = useMemo(() => [...new Set(txns.map((t) => monthOf(t.date)))].sort().reverse(), [txns]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return txns
      .filter((t) => accountOf.has(t.account_id))
      .filter((t) => !accountFilter || t.account_id === accountFilter)
      .filter((t) => !categoryFilter || (categoryFilter === "none" ? !t.category_id && !t.transfer_id : t.category_id === categoryFilter))
      .filter((t) => !monthFilter || t.date.startsWith(monthFilter.slice(0, 7)))
      .filter((t) => !q || t.payee.toLowerCase().includes(q) || t.note.toLowerCase().includes(q) || toAmount(Math.abs(cents(t.amount))).includes(q))
      .sort(byDateDesc);
  }, [txns, accountOf, accountFilter, categoryFilter, monthFilter, query]);

  // Totals only make sense in one currency.
  const filterCurrencies = new Set(filtered.map((t) => accountOf.get(t.account_id)!.currency));
  const totalIn = filtered.reduce((s, t) => s + Math.max(0, cents(t.amount)), 0);
  const totalOut = filtered.reduce((s, t) => s + Math.max(0, -cents(t.amount)), 0);
  const days = [...new Set(filtered.slice(0, shown).map((t) => t.date))];

  const remove = async (t: Txn) => {
    try {
      await deleteRow("transactions", t.id);
      api.setData((d) => ({ ...d, txns: d.txns.filter((x) => x.id !== t.id && !(t.transfer_id && x.transfer_id === t.transfer_id)) }));
      setEditing(null);
      toast({ tone: "ok", title: t.transfer_id ? "Transfer deleted (both sides)" : "Transaction deleted" });
    } catch (e) {
      api.onError(e);
    }
  };

  return (
    <div className={"grid items-start gap-5"}>
      <div className="min-w-0 space-y-4">
        {/* Remounts when the account filter changes, so new entries go to that account. */}
        <AddTransaction key={accountFilter} api={api} memory={memory} payees={payees} defaultAccount={accountFilter || accounts[0].id} />

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-48 flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-a-faint" />
            <Input id="txn-search" aria-label="Search transactions" placeholder="Search payee, note or amount" value={query} onChange={(e) => setQuery(e.target.value)} className="pl-8" />
          </div>
          <Select id="txn-account-filter" aria-label="Account" className="w-auto" value={accountFilter} onChange={(e) => setAccountFilter(e.target.value)}>
            <option value="">All accounts</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </Select>
          <Select id="txn-category-filter" aria-label="Category" className="w-auto" value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
            <option value="">All categories</option>
            <option value="none">Uncategorised</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
          <Select id="txn-month-filter" aria-label="Month" className="w-auto" value={monthFilter} onChange={(e) => setMonthFilter(e.target.value)}>
            <option value="">Any month</option>
            {months.map((m) => (
              <option key={m} value={m}>
                {new Date(`${m}T00:00`).toLocaleDateString("en-GB", { month: "long", year: "numeric" })}
              </option>
            ))}
          </Select>
        </div>

        <p className="text-[12.5px] text-a-muted tabular-nums" data-testid="txn-summary">
          {filtered.length} transaction{filtered.length === 1 ? "" : "s"}
          {filterCurrencies.size === 1 && filtered.length > 0 && (
            <>
              {" "}
              · in {formatMoney(totalIn, [...filterCurrencies][0])} · out {formatMoney(totalOut, [...filterCurrencies][0])}
            </>
          )}
        </p>

        {filtered.length === 0 ? (
          <EmptyState
            icon={<Wallet className="size-5" />}
            title={txns.length ? "Nothing matches" : "No transactions yet"}
            action={
              txns.length ? (
                <Button size="sm" variant="secondary" onClick={() => { setQuery(""); setAccountFilter(""); setCategoryFilter(""); setMonthFilter(""); }}>
                  Clear the filters
                </Button>
              ) : (
                <Button size="sm" variant="secondary" onClick={() => focusField("#txn-payee")}>
                  Add one
                </Button>
              )
            }
          >
            {txns.length ? "No transaction fits all of these filters." : "Add one by hand, or import your bank’s CSV export from the Import tab."}
          </EmptyState>
        ) : (
          <div className="overflow-hidden a-card shadow-a">
            {days.map((day) => (
              <section key={day} aria-label={dayLabel(day)}>
                <h3 className="border-b border-a-line bg-a-sunken/70 px-4 py-1 text-[11.5px] font-medium text-a-muted">{dayLabel(day)}</h3>
                <ul className="divide-y divide-a-line">
                  {filtered
                    .slice(0, shown)
                    .filter((t) => t.date === day)
                    .map((t) => {
                      const account = accountOf.get(t.account_id)!;
                      const category = t.category_id ? categoryOf.get(t.category_id) : null;
                      const other = t.transfer_id ? txns.find((x) => x.transfer_id === t.transfer_id && x.id !== t.id) : null;
                      const c = cents(t.amount);
                      return (
                        <li key={t.id}>
                          <button
                            type="button"
                            data-txn={t.payee || (other ? "transfer" : "")}
                            onClick={() => setEditing(t)}
                            className={cx("flex w-full items-center gap-3 px-4 py-2 text-left hover:bg-a-hover", editing?.id === t.id && "bg-a-sunken")}
                          >
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-[13.5px] font-medium">
                                {other ? (
                                  <span className="inline-flex items-center gap-1.5">
                                    <ArrowLeftRight className="size-3.5 text-a-faint" />
                                    {c < 0 ? `To ${accountOf.get(other.account_id)?.name ?? "another account"}` : `From ${accountOf.get(other.account_id)?.name ?? "another account"}`}
                                  </span>
                                ) : (
                                  t.payee || <span className="text-a-muted">No payee</span>
                                )}
                              </span>
                              <span className="flex items-center gap-1.5 text-[12px] text-a-muted">
                                {category ? (
                                  <>
                                    <span className={cx("size-1.5 rounded-full", COLOR_CLASS[category.color])} />
                                    {category.name}
                                  </>
                                ) : (
                                  !other && <span className="text-a-warn">Uncategorised</span>
                                )}
                                {!accountFilter && <span className="text-a-faint">· {account.name}</span>}
                                {t.note && <span className="truncate text-a-faint">· {t.note}</span>}
                              </span>
                            </span>
                            <span className={cx("text-[13.5px] font-medium tabular-nums", c > 0 && "text-a-ok")} data-amount>
                              {formatMoney(c, account.currency, { signed: true })}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                </ul>
              </section>
            ))}
            {filtered.length > shown && (
              <div className="border-t border-a-line p-2 text-center">
                <Button variant="ghost" size="sm" onClick={() => setShown((n) => n + PAGE)}>
                  Show {Math.min(PAGE, filtered.length - shown)} more
                </Button>
              </div>
            )}
          </div>
        )}
      </div>

      {editing && (
        <EditTransaction
          key={editing.id + editing.updated_at}
          txn={editing}
          api={api}
          onClose={() => setEditing(null)}
          onSaved={(t) => {
            api.setData((d) => ({ ...d, txns: d.txns.map((x) => (x.id === t.id ? t : x)) }));
            setEditing(null);
          }}
          onDelete={() => remove(editing)}
        />
      )}
    </div>
  );
}

function AddTransaction({ api, memory, payees, defaultAccount }: { api: MoneyApi; memory: Map<string, string>; payees: string[]; defaultAccount: string }) {
  const { accounts, categories } = api.data;
  const { toast } = useToast();
  const blank = (keep?: Partial<TxnDraft>): TxnDraft => ({
    mode: "out",
    date: todayIso(),
    account_id: defaultAccount,
    to_account_id: accounts.find((a) => a.id !== defaultAccount)?.id ?? "",
    amount: "",
    received: "",
    payee: "",
    category_id: "",
    note: "",
    categoryTouched: false,
    ...keep,
  });
  const [d, setD] = useState<TxnDraft>(() => blank());
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (p: Partial<TxnDraft>) => {
    setProblem(null);
    setD((x) => ({ ...x, ...p }));
  };

  const from = accounts.find((a) => a.id === d.account_id);
  const to = accounts.find((a) => a.id === d.to_account_id);
  const crossCurrency = d.mode === "transfer" && from && to && from.currency !== to.currency;
  const kind = d.mode === "in" ? "income" : "expense";

  return (
    <form
      aria-label="Add a transaction"
      className="space-y-3 a-card p-4 shadow-a"
      onSubmit={async (e) => {
        e.preventDefault();
        const raw = parseMoney(d.amount);
        if (raw === null || raw === 0) return setProblem("Enter an amount, like 12.50.");
        const amount = Math.abs(raw);
        setBusy(true);
        try {
          if (d.mode === "transfer") {
            if (!to || d.to_account_id === d.account_id) throw new Error("Pick two different accounts.");
            const received = crossCurrency ? parseMoney(d.received) : amount;
            if (!received) throw new Error(`Enter the amount that arrived in ${to.currency}.`);
            const transfer_id = crypto.randomUUID();
            const rows = await insertRows("transactions", [
              { account_id: d.account_id, date: d.date, amount: toAmount(-amount), transfer_id, note: d.note.trim(), payee: "" },
              { account_id: d.to_account_id, date: d.date, amount: toAmount(Math.abs(received)), transfer_id, note: d.note.trim(), payee: "" },
            ]);
            api.setData((x) => ({ ...x, txns: [...x.txns, ...rows] }));
            toast({ tone: "ok", title: "Transfer added", body: `${from?.name} → ${to.name}` });
          } else {
            const created = (await insertRow("transactions", {
              account_id: d.account_id,
              date: d.date,
              amount: toAmount(d.mode === "out" ? -amount : amount),
              payee: d.payee.trim(),
              category_id: d.category_id || null,
              note: d.note.trim(),
            })) as Txn;
            api.setData((x) => ({ ...x, txns: [...x.txns, created] }));
          }
          setD(blank({ date: d.date, account_id: d.account_id, mode: d.mode, to_account_id: d.to_account_id }));
          document.getElementById(d.mode === "transfer" ? "txn-amount" : "txn-payee")?.focus();
        } catch (err) {
          if (err instanceof Error && !("code" in err)) setProblem(err.message);
          else api.onError(err);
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
              ["transfer", "Transfer"],
            ] as const
          ).map(([m, label]) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={d.mode === m}
              onClick={() => set({ mode: m, category_id: "", categoryTouched: false })}
              className="rounded-md px-2.5 py-1 text-[12.5px] font-medium text-a-muted aria-checked:bg-a-panel aria-checked:text-a-text aria-checked:shadow-a"
            >
              {label}
            </button>
          ))}
        </div>
        <Input id="txn-date" type="date" aria-label="Date" required className="w-auto" value={d.date} onChange={(e) => e.target.value && set({ date: e.target.value })} />
        <Select id="txn-account" aria-label={d.mode === "transfer" ? "From account" : "Account"} className="w-auto" value={d.account_id} onChange={(e) => set({ account_id: e.target.value })}>
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </Select>
        {d.mode === "transfer" && (
          <>
            <span className="text-[12.5px] text-a-muted">to</span>
            <Select id="txn-to-account" aria-label="To account" className="w-auto" value={d.to_account_id} onChange={(e) => set({ to_account_id: e.target.value })}>
              {accounts
                .filter((a) => a.id !== d.account_id)
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
            </Select>
          </>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {d.mode !== "transfer" && (
          <>
            <Input
              id="txn-payee"
              aria-label={d.mode === "in" ? "From (payer)" : "Payee"}
              placeholder={d.mode === "in" ? "From (employer, friend…)" : "Payee (shop, person…)"}
              list="txn-payees"
              className="min-w-48 flex-[2]"
              value={d.payee}
              maxLength={200}
              onChange={(e) => {
                const payee = e.target.value;
                const remembered = memory.get(normPayee(payee));
                const fits = remembered && categories.find((c) => c.id === remembered)?.kind === kind;
                set({ payee, ...(!d.categoryTouched && fits ? { category_id: remembered } : {}) });
              }}
            />
            <datalist id="txn-payees">
              {payees.map((p) => (
                <option key={p} value={p} />
              ))}
            </datalist>
          </>
        )}
        <Input id="txn-amount" aria-label="Amount" inputMode="decimal" placeholder="0.00" className="w-32 text-right tabular-nums" value={d.amount} onChange={(e) => set({ amount: e.target.value })} />
        {crossCurrency && <Input id="txn-received" aria-label={`Amount received in ${to!.currency}`} placeholder={`${to!.currency} received`} inputMode="decimal" className="w-36 text-right" value={d.received} onChange={(e) => set({ received: e.target.value })} />}
        {d.mode !== "transfer" && (
          <Select id="txn-category" aria-label="Category" className="w-auto" value={d.category_id} onChange={(e) => set({ category_id: e.target.value, categoryTouched: true })}>
            <option value="">No category</option>
            {categories
              .filter((c) => c.kind === kind)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
          </Select>
        )}
        <Input id="txn-note" aria-label="Note" placeholder="Note" className="min-w-28 flex-1" value={d.note} maxLength={1000} onChange={(e) => set({ note: e.target.value })} />
        <Button type="submit" busy={busy} icon={<Plus className="size-3.5" />}>
          Add
        </Button>
      </div>
      {problem && <ErrorText>{problem}</ErrorText>}
    </form>
  );
}

function EditTransaction({ txn, api, onClose, onSaved, onDelete }: { txn: Txn; api: MoneyApi; onClose: () => void; onSaved: (t: Txn) => void; onDelete: () => void }) {
  const { accounts, categories } = api.data;
  const account = accounts.find((a) => a.id === txn.account_id)!;
  const [date, setDate] = useState(txn.date);
  const [amount, setAmount] = useState(toAmount(cents(txn.amount)));
  const [payee, setPayee] = useState(txn.payee);
  const [category, setCategory] = useState(txn.category_id ?? "");
  const [note, setNote] = useState(txn.note);
  const [accountId, setAccountId] = useState(txn.account_id);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const transfer = Boolean(txn.transfer_id);
  const dirty = !busy && (date !== txn.date || amount !== toAmount(cents(txn.amount)) || payee !== txn.payee || category !== (txn.category_id ?? "") || note !== txn.note || accountId !== txn.account_id);

  return (
    <Drawer label="Edit transaction" onClose={onClose} dirty={dirty}>
      <DrawerHead title={transfer ? "Transfer" : "Transaction"} onClose={onClose} />
      <form
        className="space-y-3 p-4"
        onSubmit={async (e) => {
          e.preventDefault();
          const c = parseMoney(amount);
          if (!c) return setProblem("Enter a non-zero amount. Use a minus sign for money out.");
          setBusy(true);
          try {
            const patch: Partial<Txn> = transfer ? { date, note: note.trim() } : { date, amount: toAmount(c), payee: payee.trim(), category_id: category || null, note: note.trim(), account_id: accountId };
            onSaved((await updateRow("transactions", txn.id, patch, txn.updated_at)) as Txn);
          } catch (err) {
            api.onError(err);
          }
          setBusy(false);
        }}
      >
        {transfer && <p className="rounded-lg bg-a-sunken px-3 py-2 text-[12.5px] text-a-muted">To change a transfer’s amount or accounts, delete it and add it again: both sides change together.</p>}
        <Field id="edit-date" label="Date">
          <Input id="edit-date" type="date" required value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
        </Field>
        {!transfer && (
          <>
            <Field id="edit-amount" label={`Amount (${account.currency})`} hint="Negative is money out.">
              <Input id="edit-amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
            </Field>
            <Field id="edit-payee" label="Payee">
              <Input id="edit-payee" value={payee} maxLength={200} onChange={(e) => setPayee(e.target.value)} />
            </Field>
            <Field id="edit-category" label="Category">
              <Select id="edit-category" value={category} onChange={(e) => setCategory(e.target.value)}>
                <option value="">No category</option>
                {(["expense", "income"] as const).map((k) => (
                  <optgroup key={k} label={k === "expense" ? "Spending" : "Income"}>
                    {categories
                      .filter((c) => c.kind === k)
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                  </optgroup>
                ))}
              </Select>
            </Field>
            <Field id="edit-account" label="Account">
              <Select id="edit-account" value={accountId} onChange={(e) => setAccountId(e.target.value)}>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </Select>
            </Field>
          </>
        )}
        <Field id="edit-note" label="Note" aside="Optional">
          <Input id="edit-note" value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} />
        </Field>
        {problem && <ErrorText>{problem}</ErrorText>}
        <DrawerActions dirty={dirty}>
          <Button type="submit" busy={busy}>
            Save
          </Button>
          {confirm ? (
            <>
              <Button type="button" variant="danger" onClick={onDelete}>
                {transfer ? "Delete both sides" : "Delete"}
              </Button>
              <Button type="button" variant="ghost" onClick={() => setConfirm(false)}>
                Keep
              </Button>
            </>
          ) : (
            <Button type="button" variant="ghost" icon={<Trash2 className="size-3.5" />} onClick={() => setConfirm(true)}>
              Delete…
            </Button>
          )}
        </DrawerActions>
      </form>
    </Drawer>
  );
}
