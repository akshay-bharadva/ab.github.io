"use client";

import { Download, FileJson, FileSpreadsheet, Lock, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { adminClient } from "@/lib/admin/client";
import { exportTable } from "@/lib/os/db";
import { buildExport, EXPORT_TABLES, exportFilename, tableId, toCsv, type Exported } from "@/lib/os/export";
import { PageTitle, Shell } from "./admin-shell";
import { Button, Card, cx, Notice, Skeleton } from "./admin-ui";
import { OsProblem } from "./os/shared";
import { GateNotice } from "./screens";
import { useAdminGate } from "./use-admin-gate";

/** Saves text as a file from the browser; nothing leaves the device. */
function download(text: string, filename: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = Object.assign(document.createElement("a"), { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const GROUPS = [...new Set(EXPORT_TABLES.map((t) => t.group))];

export function ExportScreen() {
  const { screen, error: gateError } = useAdminGate(["ready"]);
  const [results, setResults] = useState<Record<string, Exported>>({});
  const [schemaVersion, setSchemaVersion] = useState<number | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const [run, setRun] = useState(0);

  useEffect(() => {
    if (screen !== "ready") return;
    let live = true;
    adminClient()
      .then((db) => db.rpc("admin_overview"))
      .then(
        ({ data }) => live && setSchemaVersion((data as { schema_version?: number } | null)?.schema_version ?? null),
        () => live && setSchemaVersion(null),
      );
    Promise.all(EXPORT_TABLES.map((t) => exportTable(t).then((r) => live && setResults((x) => ({ ...x, [tableId(t)]: r })))))
      .catch((e) => live && setError(e))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [screen, run]);

  const refresh = () => {
    setLoading(true);
    setResults({});
    setError(null);
    setRun((n) => n + 1);
  };

  if (screen !== "ready") return <GateNotice screen={screen} error={gateError} />;
  const done = Object.keys(results).length;
  const ready = done === EXPORT_TABLES.length && !error;
  const total = Object.values(results).reduce((n, r) => n + ("rows" in r ? r.rows.length : 0), 0);

  return (
    <Shell title="Export data">
      <PageTitle description="Download everything you’ve written and recorded, to keep or to take elsewhere.">Export data</PageTitle>

      <div className="mb-4">
        <Notice tone="note" title="Made in your browser">
          The files are built on this device from what the database sends you, and are never uploaded anywhere. They aren’t encrypted, so keep them somewhere private. For disaster recovery, rely on the encrypted weekly backups (see{" "}
          <Link href="/admin/security/" className="underline underline-offset-2">
            Security
          </Link>
          ).
        </Notice>
      </div>
      <OsProblem error={error} />

      <Card padded className="mb-4">
        <div className="flex flex-wrap items-center gap-4">
          <FileJson className="size-6 text-a-accent" />
          <div className="min-w-0 flex-1">
            <p className="text-[15px] font-semibold">Everything, as one JSON file</p>
            <p className="text-[13px] text-a-muted" data-testid="export-summary">
              {ready ? `${total.toLocaleString()} rows from ${EXPORT_TABLES.length - Object.values(results).filter((r) => "missing" in r).length} tables, archived items included.` : loading ? `Reading ${done} of ${EXPORT_TABLES.length} tables…` : "Couldn’t read every table."}
            </p>
          </div>
          <Button
            icon={<Download className="size-3.5" />}
            disabled={!ready} reason="Wait until every table has loaded"
            onClick={() => download(JSON.stringify(buildExport(results, schemaVersion), null, 2), exportFilename("personal-data", "json"), "application/json")}
          >
            Download JSON
          </Button>
          <Button variant="ghost" icon={<RefreshCw className={cx("size-3.5", loading && "animate-spin")} />} disabled={loading} onClick={refresh}>
            Refresh
          </Button>
        </div>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        {GROUPS.map((group) => (
          <Card key={group} title={group} padded={false}>
            <ul className="divide-y divide-a-line">
              {EXPORT_TABLES.filter((t) => t.group === group).map((t) => {
                const r = results[tableId(t)];
                return (
                  <li key={tableId(t)} className="flex items-center gap-3 px-4 py-2 text-[13px]" data-export={tableId(t)}>
                    <FileSpreadsheet className="size-4 shrink-0 text-a-faint" aria-hidden />
                    <span className="min-w-0 flex-1 truncate">{t.label}</span>
                    {!r ? (
                      <Skeleton className="h-4 w-16" />
                    ) : "missing" in r ? (
                      <span className="text-[12px] text-a-faint" title="This module’s migration hasn’t been run on the database yet.">
                        Not set up
                      </span>
                    ) : (
                      <>
                        <span className="text-[12px] text-a-muted tabular-nums" data-count>
                          {r.rows.length.toLocaleString()} row{r.rows.length === 1 ? "" : "s"}
                        </span>
                        <Button size="sm" variant="secondary" disabled={!r.rows.length} reason="This table is empty" onClick={() => download(toCsv(r.rows), exportFilename(tableId(t), "csv"), "text/csv")} aria-label={`Download ${t.label} as CSV`}>
                          CSV
                        </Button>
                      </>
                    )}
                  </li>
                );
              })}
            </ul>
          </Card>
        ))}
      </div>
      <p className="mt-4 flex items-center gap-1.5 text-[12px] text-a-faint">
        <Lock className="size-3.5" /> Only you can read these tables: the database checks your sign-in and MFA for every row.
      </p>
    </Shell>
  );
}
