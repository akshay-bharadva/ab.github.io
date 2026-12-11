"use client";

import { FileUp, Upload } from "lucide-react";
import { useMemo, useState } from "react";
import { insertRows } from "@/lib/os/db";
import { categoryMemory, formatMoney, guessDateFormat, guessMapping, importRows, normPayee, parseCsv, toAmount, type DateFormat, type Mapping, type Txn } from "@/lib/os/money";
import { Button, cx, Field, Notice, Select, Textarea } from "../admin-ui";
import { useToast } from "../toast";
import type { MoneyApi } from "./money";

const MAX_BYTES = 5 * 1024 * 1024;
const BATCH = 500;
const PREVIEW = 60;

/**
 * Bank CSV import, done entirely in the browser: the file never leaves it
 * except as the transactions you choose to save.
 */
export function ImportTab({ api, onDone }: { api: MoneyApi; onDone: (accountId: string) => void }) {
  const { accounts, txns } = api.data;
  const { toast } = useToast();
  const [accountId, setAccountId] = useState(accounts[0].id);
  const [text, setText] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  const [hasHeader, setHasHeader] = useState(true);
  const [map, setMap] = useState<Mapping | null>(null);
  const [format, setFormat] = useState<DateFormat>("DMY");
  const [flip, setFlip] = useState(false);
  const [busy, setBusy] = useState(false);
  const [readError, setReadError] = useState<string | null>(null);

  const table = useMemo(() => (text ? parseCsv(text) : []), [text]);
  const header = hasHeader ? (table[0] ?? []) : (table[0] ?? []).map((_, i) => `Column ${i + 1}`);
  const body = hasHeader ? table.slice(1) : table;
  const account = accounts.find((a) => a.id === accountId)!;

  const load = (csv: string) => {
    setText(csv);
    const t = parseCsv(csv);
    const m = guessMapping(t[0] ?? []);
    setMap(m);
    setFormat(guessDateFormat(t.slice(1).map((r) => r[m.date] ?? "")));
  };

  const rows = useMemo(() => (map && body.length ? importRows(body, map, format, accountId, txns, flip) : []), [map, body, format, accountId, txns, flip]);
  const memory = useMemo(() => categoryMemory(txns), [txns]);
  const ready = rows.filter((r) => !r.problem && !r.duplicate);
  const dupes = rows.filter((r) => r.duplicate).length;
  const problems = rows.filter((r) => r.problem).length;
  const mapped = map && map.date >= 0 && (map.amount >= 0 || (map.debit >= 0 && map.credit >= 0));

  const columnSelect = (key: keyof Mapping, label: string, optional = false) => (
    <Field id={`map-${key}`} label={label}>
      <Select id={`map-${key}`} value={map?.[key] ?? -1} onChange={(e) => setMap((m) => (m ? { ...m, [key]: Number(e.target.value) } : m))}>
        <option value={-1}>{optional ? "—" : "Choose a column"}</option>
        {header.map((h, i) => (
          <option key={i} value={i}>
            {h || `Column ${i + 1}`}
          </option>
        ))}
      </Select>
    </Field>
  );

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-a-line bg-a-panel p-4 shadow-a">
        <h2 className="text-[14px] font-semibold">Import a bank statement</h2>
        <p className="mt-0.5 mb-3 text-[13px] text-a-muted">Export CSV from your bank’s website, then choose it here. It’s read in this browser; only the rows you import are saved. Rows already in the account are skipped, so importing the same file twice is safe.</p>
        <div className="flex flex-wrap items-end gap-3">
          <Field id="import-account" label="Into account">
            <Select id="import-account" value={accountId} onChange={(e) => setAccountId(e.target.value)}>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({a.currency})
                </option>
              ))}
            </Select>
          </Field>
          <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-a-line bg-a-panel px-3 text-[13px] font-medium shadow-a hover:bg-a-hover">
            <FileUp className="size-4" />
            {fileName ?? "Choose CSV file"}
            <input
              id="import-file"
              type="file"
              accept=".csv,.txt,text/csv"
              className="sr-only"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                setReadError(null);
                if (!file) return;
                if (file.size > MAX_BYTES) return setReadError("That file is over 5 MB. Export a shorter date range.");
                setFileName(file.name);
                load(await file.text());
              }}
            />
          </label>
        </div>
        <details className="mt-3">
          <summary className="cursor-pointer text-[12.5px] text-a-muted">Or paste the CSV</summary>
          <Textarea id="import-paste" rows={4} className="mt-2 font-mono text-[12px]" placeholder={"Date,Description,Amount\n2026-12-01,Coffee,-3.20"} onChange={(e) => {
              setFileName(null);
              load(e.target.value);
            }} />
        </details>
        {readError && (
          <div className="mt-3">
            <Notice tone="bad" title={readError} />
          </div>
        )}
      </div>

      {table.length > 0 && map && (
        <div className="space-y-3 rounded-xl border border-a-line bg-a-panel p-4 shadow-a">
          <h3 className="text-[13.5px] font-semibold">Columns</h3>
          <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {columnSelect("date", "Date")}
            {columnSelect("payee", "Description", true)}
            {columnSelect("amount", "Amount (signed)", true)}
            {columnSelect("debit", "or Money out", true)}
            {columnSelect("credit", "and Money in", true)}
            {columnSelect("note", "Note", true)}
          </div>
          <div className="flex flex-wrap items-center gap-4 text-[13px]">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={hasHeader} onChange={(e) => setHasHeader(e.target.checked)} />
              First row is headings
            </label>
            <label className="flex items-center gap-2">
              Dates are
              <Select id="import-date-format" aria-label="Date format" className="h-8 w-auto" value={format} onChange={(e) => setFormat(e.target.value as DateFormat)}>
                <option value="DMY">day/month/year</option>
                <option value="MDY">month/day/year</option>
                <option value="YMD">year-month-day</option>
              </Select>
            </label>
            {map.amount >= 0 && (
              <label className="flex items-center gap-2">
                <input id="import-flip" type="checkbox" checked={flip} onChange={(e) => setFlip(e.target.checked)} />
                Purchases are positive (some card exports)
              </label>
            )}
          </div>
          {!mapped && <p className="text-[12.5px] text-a-warn">Choose the date column, and either a signed amount or both money out and money in.</p>}
        </div>
      )}

      {mapped && rows.length > 0 && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-[13px] tabular-nums" data-testid="import-summary">
              <strong>{ready.length}</strong> to import
              {dupes > 0 && <span className="text-a-muted"> · {dupes} already there</span>}
              {problems > 0 && <span className="text-a-warn"> · {problems} can’t be read</span>}
            </p>
            <Button
              className="ml-auto"
              icon={<Upload className="size-3.5" />}
              busy={busy}
              disabled={!ready.length}
              onClick={async () => {
                setBusy(true);
                const saved: Txn[] = [];
                try {
                  for (let i = 0; i < ready.length; i += BATCH) {
                    const batch = ready.slice(i, i + BATCH).map((r) => ({
                      account_id: accountId,
                      date: r.date!,
                      amount: toAmount(r.amount!),
                      payee: r.payee,
                      note: r.note,
                      category_id: memory.get(normPayee(r.payee)) ?? null,
                    }));
                    saved.push(...(await insertRows("transactions", batch)));
                  }
                  toast({ tone: "ok", title: `Imported ${saved.length} transactions into ${account.name}`, body: saved.some((t) => !t.category_id) ? "Categories were filled in from payees you’ve used before; the rest are uncategorised." : undefined });
                } catch (e) {
                  api.onError(e);
                  if (saved.length) toast({ tone: "bad", title: `Imported ${saved.length} of ${ready.length} before an error`, body: "Import the file again: rows already saved are skipped.", sticky: true });
                }
                api.setData((d) => ({ ...d, txns: [...d.txns, ...saved] }));
                setBusy(false);
                if (saved.length) {
                  setText("");
                  setMap(null);
                  setFileName(null);
                  onDone(accountId);
                }
              }}
            >
              Import {ready.length} transaction{ready.length === 1 ? "" : "s"}
            </Button>
          </div>
          <div className="overflow-x-auto rounded-xl border border-a-line bg-a-panel shadow-a">
            <table className="w-full text-[12.5px]">
              <thead className="border-b border-a-line text-left text-a-muted">
                <tr>
                  <th className="px-3 py-1.5 font-medium">Line</th>
                  <th className="px-3 py-1.5 font-medium">Date</th>
                  <th className="px-3 py-1.5 font-medium">Description</th>
                  <th className="px-3 py-1.5 text-right font-medium">Amount</th>
                  <th className="px-3 py-1.5 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-a-line">
                {rows.slice(0, PREVIEW).map((r) => (
                  <tr key={r.line} className={cx(r.duplicate && "text-a-faint", r.problem && "bg-a-warn-soft")} data-import-row={r.problem ? "problem" : r.duplicate ? "duplicate" : "ready"}>
                    <td className="px-3 py-1 text-a-faint tabular-nums">{r.line}</td>
                    <td className="px-3 py-1 tabular-nums">{r.date ?? "?"}</td>
                    <td className="max-w-72 truncate px-3 py-1">{r.payee}</td>
                    <td className={cx("px-3 py-1 text-right tabular-nums", (r.amount ?? 0) > 0 && !r.duplicate && "text-a-ok")}>{r.amount === null ? "?" : formatMoney(r.amount, account.currency, { signed: true })}</td>
                    <td className="px-3 py-1">{r.problem ?? (r.duplicate ? "Already there" : "Ready")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {rows.length > PREVIEW && <p className="border-t border-a-line px-3 py-1.5 text-[12px] text-a-muted">…and {rows.length - PREVIEW} more rows</p>}
          </div>
        </div>
      )}
    </div>
  );
}
