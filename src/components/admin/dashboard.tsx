"use client";

import { useEffect, useState } from "react";
import { adminClient, friendlyAuthError } from "@/lib/admin/client";
import { formatDate } from "@/lib/site-url";
import { Button, ErrorText, Loading } from "./admin-ui";
import { AdminNav, EnrollTotp, GateNotice, SignOutButton } from "./screens";
import { useAdminGate } from "./use-admin-gate";

type Overview = {
  posts: Record<string, number> | null;
  projects: Record<string, number> | null;
  messages_new: number;
  messages_total: number;
  last_heartbeat: string | null;
  schema_version: number;
  security_problems: { object: string; problem: string }[];
};

function Shell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="py-10">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
        <AdminNav />
        <SignOutButton />
      </div>
      <h1 className="mt-10 text-step-3">{title}</h1>
      <div className="mt-8">{children}</div>
    </div>
  );
}

function Stat({ label, value, note }: { label: string; value: React.ReactNode; note?: string }) {
  return (
    <div className="card p-5">
      <p className="text-step--1 text-muted">{label}</p>
      <p className="tabular mt-1 text-step-2 font-semibold">{value}</p>
      {note && <p className="mt-1 text-step--1 text-muted">{note}</p>}
    </div>
  );
}

const sum = (r: Record<string, number> | null) => Object.values(r ?? {}).reduce((a, b) => a + b, 0);
const breakdown = (r: Record<string, number> | null) => {
  const drafts = r?.draft ?? 0;
  return `${r?.published ?? 0} published · ${drafts} ${drafts === 1 ? "draft" : "drafts"}`;
};

// ── /admin ───────────────────────────────────────────────────────────────────
export function DashboardScreen() {
  const { screen, error: gateError } = useAdminGate(["ready"]);
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (screen !== "ready") return;
    adminClient()
      .then((db) => db.rpc("admin_overview"))
      .then(({ data, error }) => (error ? setError(friendlyAuthError(error.message)) : setData(data as Overview)));
  }, [screen]);

  if (screen !== "ready") return <GateNotice screen={screen} error={gateError} />;
  return (
    <Shell title="Overview">
      <ErrorText>{error}</ErrorText>
      {!data && !error && <Loading label="Loading…" />}
      {data && (
        <>
          {data.security_problems.length > 0 ? (
            <div role="alert" className="mb-8 rounded-[var(--radius-md)] border border-red-500/50 bg-red-500/10 p-5">
              <p className="font-semibold">Security check failed</p>
              <ul className="mt-2 list-disc pl-5 text-step--1">
                {data.security_problems.map((p) => (
                  <li key={p.object + p.problem}>
                    <code>{p.object}</code>: {p.problem}
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="mb-8 text-step--1 text-muted">
              <span aria-hidden>✓ </span>Security check passed: every private table is locked to you.
            </p>
          )}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Posts" value={sum(data.posts)} note={breakdown(data.posts)} />
            <Stat label="Projects" value={sum(data.projects)} note={breakdown(data.projects)} />
            <Stat label="New messages" value={data.messages_new} note={`${data.messages_total} in total`} />
            <Stat
              label="Last keep-alive"
              value={data.last_heartbeat ? formatDate(data.last_heartbeat.slice(0, 10)) : "Never"}
              note={data.last_heartbeat ? undefined : "Add SUPABASE_SECRET_KEY to the repo secrets"}
            />
          </div>
          <p className="mt-10 text-step--1 text-muted">
            Editing content and the PersonalOS modules come next. Database schema v{data.schema_version}.
          </p>
        </>
      )}
    </Shell>
  );
}

// ── /admin/security ──────────────────────────────────────────────────────────
type FactorRow = { id: string; friendly_name?: string | null; status: string; created_at: string; factor_type: string };

export function SecurityScreen() {
  const { screen, error: gateError, refresh } = useAdminGate(["ready"]);
  const [factors, setFactors] = useState<FactorRow[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (screen !== "ready") return;
    adminClient()
      .then((db) => db.auth.mfa.listFactors())
      .then(({ data, error }) => (error ? setError(friendlyAuthError(error.message)) : setFactors((data.all as FactorRow[]).filter((f) => f.status === "verified"))));
  }, [screen, version]);

  if (screen !== "ready") return <GateNotice screen={screen} error={gateError} />;
  const onlyOne = (factors?.length ?? 0) <= 1;

  return (
    <Shell title="Security">
      <section aria-labelledby="factors">
        <h2 id="factors" className="text-step-1">
          Authenticators
        </h2>
        <p className="mt-1 max-w-[60ch] text-step--1 text-muted">
          Supabase has no recovery codes in this setup, so a second authenticator (a password manager, or a second phone) is the only way back in if you lose
          the first.
        </p>
        {onlyOne && factors && (
          <p role="status" className="mt-4 rounded-[var(--radius-sm)] border border-amber-500/50 bg-amber-500/10 px-3 py-2 text-step--1">
            You have one authenticator. Add a backup now.
          </p>
        )}
        <ErrorText>{error}</ErrorText>
        <ul className="mt-4 divide-y divide-border rounded-[var(--radius-md)] border border-border">
          {(factors ?? []).map((f, i) => (
            <li key={f.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div>
                <p className="font-medium">{f.friendly_name || `Authenticator ${i + 1}`}</p>
                <p className="text-step--1 text-muted">Added {formatDate(f.created_at.slice(0, 10))}</p>
              </div>
              <Button
                variant="danger"
                busy={busyId === f.id}
                disabled={onlyOne}
                title={onlyOne ? "Add another authenticator before removing this one" : undefined}
                onClick={async () => {
                  setBusyId(f.id);
                  setError(null);
                  const db = await adminClient();
                  const { error } = await db.auth.mfa.unenroll({ factorId: f.id });
                  if (error) setError(friendlyAuthError(error.message));
                  setBusyId(null);
                  setVersion((v) => v + 1);
                }}
              >
                Remove
              </Button>
            </li>
          ))}
        </ul>
        <div className="mt-4">
          {adding ? (
            <div className="max-w-sm rounded-[var(--radius-md)] border border-border p-5">
              <EnrollTotp
                friendlyName="Backup"
                onDone={() => {
                  setAdding(false);
                  setVersion((v) => v + 1);
                  refresh();
                }}
              />
            </div>
          ) : (
            <Button variant="quiet" onClick={() => setAdding(true)}>
              Add an authenticator
            </Button>
          )}
        </div>
      </section>

      <section aria-labelledby="sessions" className="mt-14">
        <h2 id="sessions" className="text-step-1">
          Sessions
        </h2>
        <p className="mt-1 max-w-[60ch] text-step--1 text-muted">
          This tab signs itself out after 30 minutes without activity, and when you close it. If you think your password leaked, change it in Supabase and sign
          out everywhere.
        </p>
        <div className="mt-4">
          <SignOutButton scope="global" />
        </div>
      </section>
    </Shell>
  );
}
