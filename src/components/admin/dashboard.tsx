"use client";

import { Archive, ArrowRight, Briefcase, Database, FileText, HeartPulse, Inbox, Plus, ShieldAlert, ShieldCheck, Smartphone, Trash2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { adminClient, friendlyAuthError } from "@/lib/admin/client";
import { listItems, listMessages, type ListRow, type Message } from "@/lib/admin/content";
import { daysSince, timeAgo } from "@/lib/admin/time";
import { PageTitle, Shell } from "./admin-shell";
import { Badge, Button, buttonClass, Card, cx, EmptyState, Notice, Skeleton, StatusBadge } from "./admin-ui";
import { CAPTURED, CaptureBox } from "./os/capture";
import { DailyHome } from "./os/daily";
import { DayRitual } from "./os/rituals";
import { WeekFocus } from "./os/week-goals";
import { YearCard } from "./os/year";
import { TodayPanel } from "./os/today";
import { EnrollTotp, GateNotice, SignOutButton } from "./screens";
import { useToast } from "./toast";
import { useAdminGate } from "./use-admin-gate";

type Overview = {
  posts: Record<string, number> | null;
  projects: Record<string, number> | null;
  messages_new: number;
  messages_total: number;
  last_heartbeat: string | null;
  last_backup: { taken_at: string; file: string; size_bytes: number } | null;
  schema_version: number;
  security_problems: { object: string; problem: string }[];
};

const sum = (r: Record<string, number> | null) => Object.values(r ?? {}).reduce((a, b) => a + b, 0);
const breakdown = (r: Record<string, number> | null) => {
  const drafts = r?.draft ?? 0;
  return `${r?.published ?? 0} published · ${drafts} ${drafts === 1 ? "draft" : "drafts"}`;
};

function greeting() {
  const h = new Date().getHours();
  return h < 5 ? "Working late" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

function Stat({ icon: Icon, label, value, note, href }: { icon: typeof FileText; label: string; value: React.ReactNode; note?: React.ReactNode; href?: string }) {
  const body = (
    <>
      <div className="flex items-center justify-between text-[12.5px] text-a-muted">
        {label}
        <Icon className="size-4 text-a-faint" aria-hidden />
      </div>
      <p className="mt-2 text-[26px] leading-none font-semibold tracking-[-0.02em] tabular-nums">{value}</p>
      {note && <p className="mt-2 text-[12px] text-a-muted">{note}</p>}
    </>
  );
  const cls = "block rounded-xl border border-a-line bg-a-panel p-4 shadow-a";
  return href ? (
    <Link href={href} className={cx(cls, "transition-colors hover:border-a-line-strong")}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

// ── /admin ───────────────────────────────────────────────────────────────────
export function DashboardScreen() {
  const { screen, error: gateError } = useAdminGate(["ready"]);
  const [data, setData] = useState<Overview | null>(null);
  const [recent, setRecent] = useState<(ListRow & { kind: "post" | "project" })[] | null>(null);
  const [messages, setMessages] = useState<Message[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (screen !== "ready") return;
    adminClient()
      .then((db) => db.rpc("admin_overview"))
      .then(({ data, error }) => (error ? setError(friendlyAuthError(error.message)) : setData(data as Overview)));
    Promise.all([listItems("post"), listItems("project")]).then(
      ([p, w]) =>
        setRecent(
          [...p.map((r) => ({ ...r, kind: "post" as const })), ...w.map((r) => ({ ...r, kind: "project" as const }))]
            .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
            .slice(0, 6),
        ),
      () => setRecent([]),
    );
    listMessages().then((m) => setMessages(m.filter((x) => x.status !== "spam").slice(0, 4)), () => setMessages([]));
  }, [screen]);

  if (screen !== "ready") return <GateNotice screen={screen} error={gateError} />;
  const stale = data ? daysSince(data.last_heartbeat) > 4 : false;

  return (
    <Shell title="Site" crumbs={[{ label: "Site" }]}>
      <PageTitle
        description="Your website at a glance: health, content and messages."
        actions={
          <>
            <Link href="/admin/work/edit/" className={buttonClass("secondary")}>
              <Plus className="size-3.5" /> New project
            </Link>
            <Link href="/admin/posts/edit/" className={buttonClass("primary")}>
              <Plus className="size-3.5" /> New post
            </Link>
          </>
        }
      >
        Site overview
      </PageTitle>

      <Notice tone="bad">{error}</Notice>

      {/* Health strip */}
      <div className="mb-4 flex flex-wrap items-center gap-x-6 gap-y-2 rounded-xl border border-a-line bg-a-panel px-4 py-3 text-[13px] shadow-a">
        {!data ? (
          <Skeleton className="h-4 w-80" />
        ) : (
          <>
            {data.security_problems.length === 0 ? (
              <span className="flex items-center gap-2">
                <ShieldCheck className="size-4 text-a-ok" /> Security check passed
                <span className="text-a-muted">· private tables locked to you</span>
              </span>
            ) : (
              <span className="flex items-center gap-2 text-a-bad">
                <ShieldAlert className="size-4" /> Security check failed: {data.security_problems.length} problem{data.security_problems.length > 1 ? "s" : ""}
              </span>
            )}
            <span className={cx("flex items-center gap-2", stale && "text-a-warn")}>
              <HeartPulse className={cx("size-4", stale ? "text-a-warn" : "text-a-ok")} />
              Keep-alive {data.last_heartbeat ? timeAgo(data.last_heartbeat) : "has never run"}
            </span>
            <BackupStatus backup={data.last_backup} />
            <span className="flex items-center gap-2 text-a-muted">
              <Database className="size-4" /> Schema v{data.schema_version}
            </span>
          </>
        )}
      </div>
      {data && data.security_problems.length > 0 && (
        <div className="mb-4">
          <Notice tone="bad" title="Fix before adding private data">
            <ul className="mt-1 list-disc pl-5">
              {data.security_problems.map((p) => (
                <li key={p.object + p.problem}>
                  <code>{p.object}</code>: {p.problem}
                </li>
              ))}
            </ul>
          </Notice>
        </div>
      )}
      {stale && data && (
        <div className="mb-4">
          <Notice tone="warn" title="The keep-alive hasn’t run recently">
            Free Supabase projects pause after a week without activity. Check the keep-alive workflow in GitHub Actions and the <code>SUPABASE_SECRET_KEY</code> repository secret.
          </Notice>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {data ? (
          <>
            <Stat icon={FileText} label="Posts" value={sum(data.posts)} note={breakdown(data.posts)} href="/admin/posts/" />
            <Stat icon={Briefcase} label="Projects" value={sum(data.projects)} note={breakdown(data.projects)} href="/admin/work/" />
            <Stat icon={Inbox} label="Unread messages" value={data.messages_new} note={`${data.messages_total} in total`} href="/admin/messages/" />
            <Stat icon={HeartPulse} label="Last keep-alive" value={data.last_heartbeat ? timeAgo(data.last_heartbeat) : "Never"} note="Runs every 3 days" />
          </>
        ) : (
          Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-[106px] rounded-xl" />)
        )}
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-[3fr_2fr]">
        <Card title="Recently edited" padded={false}>
          {!recent ? (
            <div className="space-y-2 p-4">
              <Skeleton className="h-5" />
              <Skeleton className="h-5" />
              <Skeleton className="h-5" />
            </div>
          ) : recent.length === 0 ? (
            <EmptyState icon={<FileText className="size-5" />} title="Nothing in the database yet">
              Run <code>npm run supabase:seed</code> to copy your content files in, or write something new.
            </EmptyState>
          ) : (
            <ul className="divide-y divide-a-line">
              {recent.map((r) => (
                <li key={r.id}>
                  <Link href={`/admin/${r.kind === "post" ? "posts" : "work"}/edit/?id=${r.id}`} className="flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-a-hover">
                    {r.kind === "post" ? <FileText className="size-4 shrink-0 text-a-faint" /> : <Briefcase className="size-4 shrink-0 text-a-faint" />}
                    <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{r.title}</span>
                    <StatusBadge status={r.status} />
                    <span className="hidden w-24 text-right text-[12px] text-a-faint tabular-nums sm:block">{timeAgo(r.updated_at)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card
          title="Latest messages"
          padded={false}
          actions={
            <Link href="/admin/messages/" className="inline-flex items-center gap-1 text-[12.5px] text-a-muted hover:text-a-text">
              Inbox <ArrowRight className="size-3.5" />
            </Link>
          }
        >
          {!messages ? (
            <div className="space-y-2 p-4">
              <Skeleton className="h-10" />
              <Skeleton className="h-10" />
            </div>
          ) : messages.length === 0 ? (
            <EmptyState icon={<Inbox className="size-5" />} title="No messages yet">
              Messages from your contact form land here.
            </EmptyState>
          ) : (
            <ul className="divide-y divide-a-line">
              {messages.map((m) => (
                <li key={m.id}>
                  <Link href={`/admin/messages/?id=${m.id}`} className="block px-4 py-2.5 transition-colors hover:bg-a-hover">
                    <span className="flex items-center gap-2 text-[13px]">
                      {m.status === "new" && <span className="size-1.5 rounded-full bg-a-accent" aria-label="Unread" />}
                      <span className={cx("flex-1 truncate", m.status === "new" && "font-semibold")}>{m.name}</span>
                      <span className="text-[12px] text-a-faint">{timeAgo(m.created_at)}</span>
                    </span>
                    <span className="mt-0.5 block truncate text-[12.5px] text-a-muted">{m.body}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </Shell>
  );
}

// ── /admin (Today) ───────────────────────────────────────────────────────────
// The screen you open every day: what's on your mind, your day, and one line
// about the site that only speaks up when something needs you.
export function TodayScreen() {
  const { screen, error: gateError } = useAdminGate(["ready"]);
  const [version, setVersion] = useState(0);
  const [site, setSite] = useState<Overview | null>(null);

  useEffect(() => {
    if (screen !== "ready") return;
    adminClient()
      .then((db) => db.rpc("admin_overview"))
      .then(({ data, error }) => !error && setSite(data as Overview));
  }, [screen]);

  // Anything captured here or from the command menu shows up straight away.
  useEffect(() => {
    const refresh = () => setVersion((v) => v + 1);
    window.addEventListener(CAPTURED, refresh);
    return () => window.removeEventListener(CAPTURED, refresh);
  }, []);

  if (screen !== "ready") return <GateNotice screen={screen} error={gateError} />;
  const problems = site?.security_problems.length ?? 0;
  const stale = site ? daysSince(site.last_heartbeat) > 4 : false;

  return (
    <Shell title="Today">
      {/* The band: the date, the greeting at the largest size in the admin,
          and capture, the one thing to do first. */}
      <header data-testid="today-hero">
        <p className="a-label">{new Date().toLocaleDateString("en-CA", { weekday: "long", month: "long", day: "numeric" })}</p>
        <h1 className="a-display mt-2">{greeting()}</h1>
        <div className="mt-6 max-w-3xl [&>*]:mb-0">
          <CaptureBox />
        </div>
      </header>
      {/* The morning plan or evening wrap-up beside this week's goals; either
          takes the full width when the other has nothing to show. */}
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] [&>*]:m-0 [&>:only-child]:col-span-full">
        <DayRitual />
        <WeekFocus version={version} />
      </div>
      <div className="mt-4 flex flex-col gap-4 [&>*]:m-0">
        <TodayPanel version={version} />
        <DailyHome version={version} />
        <YearCard version={version} />
      </div>

      <Link
        href="/admin/site/"
        data-testid="site-glance"
        className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1 rounded-xl border border-a-line bg-a-panel px-4 py-2.5 text-[13px] shadow-a transition-colors hover:bg-a-hover"
      >
        <span className="font-medium">Site</span>
        {!site ? (
          <Skeleton className="h-4 w-48" />
        ) : (
          <>
            <span className={cx("flex items-center gap-1.5", problems ? "text-a-bad" : "text-a-muted")}>
              {problems ? <ShieldAlert className="size-3.5" /> : <span className={cx("size-2 rounded-full", stale ? "bg-a-warn" : "bg-a-ok")} aria-hidden />}
              {problems ? `Security check failed: ${problems} problem${problems > 1 ? "s" : ""}` : stale ? "Keep-alive hasn’t run recently" : "All healthy"}
            </span>
            <span className={cx("flex items-center gap-1.5", site.messages_new ? "font-medium text-a-text" : "text-a-muted")}>
              <Inbox className="size-3.5" /> {site.messages_new ? `${site.messages_new} unread` : "No new messages"}
            </span>
          </>
        )}
        <ArrowRight className="ml-auto size-3.5 text-a-faint" aria-hidden />
      </Link>
    </Shell>
  );
}

// ── /admin/security ──────────────────────────────────────────────────────────
type FactorRow = { id: string; friendly_name?: string | null; status: string; created_at: string; factor_type: string };

export function SecurityScreen() {
  const { screen, error: gateError, refresh } = useAdminGate(["ready"]);
  const { toast } = useToast();
  const [factors, setFactors] = useState<FactorRow[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [backup, setBackup] = useState<Overview["last_backup"] | undefined>(undefined);

  useEffect(() => {
    if (screen !== "ready") return;
    adminClient()
      .then((db) => db.rpc("admin_overview"))
      .then(({ data }) => setBackup((data as Overview | null)?.last_backup ?? null));
  }, [screen]);

  useEffect(() => {
    if (screen !== "ready") return;
    adminClient()
      .then((db) => db.auth.mfa.listFactors())
      .then(({ data, error }) => (error ? setError(friendlyAuthError(error.message)) : setFactors((data.all as FactorRow[]).filter((f) => f.status === "verified"))));
  }, [screen, version]);

  if (screen !== "ready") return <GateNotice screen={screen} error={gateError} />;
  const onlyOne = (factors?.length ?? 0) <= 1;

  return (
    <Shell title="Security" crumbs={[{ label: "Settings" }]}>
      <PageTitle description="How you sign in, and the sessions that are signed in.">Security</PageTitle>
      <div className="max-w-2xl space-y-5">
        <Card
          title="Two-step sign-in"
          description="A code from an authenticator app is needed on every sign-in."
          padded={false}
          actions={
            !adding && (
              <Button variant="secondary" size="sm" icon={<Plus className="size-3.5" />} onClick={() => setAdding(true)}>
                Add an authenticator
              </Button>
            )
          }
        >
          {onlyOne && factors && (
            <div className="border-b border-a-line p-3">
              <Notice tone="warn" title="You have one authenticator. Add a backup now.">
                There are no recovery codes, so a second authenticator (a password manager or another phone) is the only way back in if you lose this one.
              </Notice>
            </div>
          )}
          {error && (
            <div className="p-3">
              <Notice tone="bad">{error}</Notice>
            </div>
          )}
          <ul className="divide-y divide-a-line">
            {!factors && (
              <li className="p-4">
                <Skeleton className="h-8" />
              </li>
            )}
            {(factors ?? []).map((f, i) => (
              <li key={f.id} className="flex items-center gap-3 px-4 py-3">
                <span className="flex size-8 items-center justify-center rounded-lg border border-a-line bg-a-sunken text-a-muted">
                  <Smartphone className="size-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-medium">{f.friendly_name || `Authenticator ${i + 1}`}</p>
                  <p className="text-[12px] text-a-muted">Added {timeAgo(f.created_at)}</p>
                </div>
                <Badge tone="ok" dot>
                  Active
                </Badge>
                <Button
                  variant="ghost"
                  size="sm"
                  busy={busyId === f.id}
                  disabled={onlyOne}
                  title={onlyOne ? "Add another authenticator before removing this one" : undefined}
                  icon={<Trash2 className="size-3.5" />}
                  onClick={async () => {
                    setBusyId(f.id);
                    setError(null);
                    const db = await adminClient();
                    const { error } = await db.auth.mfa.unenroll({ factorId: f.id });
                    if (error) setError(friendlyAuthError(error.message));
                    else toast({ tone: "ok", title: "Authenticator removed" });
                    setBusyId(null);
                    setVersion((v) => v + 1);
                  }}
                >
                  Remove
                </Button>
              </li>
            ))}
          </ul>
          {adding && (
            <div className="border-t border-a-line bg-a-sunken p-4">
              <div className="mx-auto max-w-sm">
                <p className="mb-3 text-[13px] font-medium">Add a backup authenticator</p>
                <EnrollTotp
                  friendlyName="Backup"
                  onDone={() => {
                    setAdding(false);
                    setVersion((v) => v + 1);
                    refresh();
                    toast({ tone: "ok", title: "Backup authenticator added" });
                  }}
                />
                <Button variant="ghost" size="sm" className="mt-2 w-full" onClick={() => setAdding(false)}>
                  Cancel
                </Button>
              </div>
            </div>
          )}
        </Card>

        <Card title="Backups" description="Weekly, encrypted with your age key, stored in a separate private repository.">
          {backup === undefined ? (
            <Skeleton className="h-5 w-64" />
          ) : backup ? (
            <div className="space-y-3">
              <p className="text-[13px]">
                <BackupStatus backup={backup} />
              </p>
              <p className="text-[12.5px] text-a-muted">
                Latest file <code>{backup.file}</code> · {(backup.size_bytes / 1024).toFixed(0)} KB. Restoring needs your private key: see <code>docs/BACKUPS.md</code>.
              </p>
            </div>
          ) : (
            <Notice tone="warn" title="No backups yet">
              The free Supabase plan has no downloadable backups. Set up the weekly backup workflow (about ten minutes): follow <code>docs/BACKUPS.md</code> in the repository, then run “Encrypted database backup” once from the Actions tab.
            </Notice>
          )}
        </Card>

        <Card title="Sessions" description="This tab signs itself out after 30 minutes without activity, and when you close it.">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="max-w-md text-[13px] text-a-muted">If you think your password leaked, change it in Supabase (Authentication → Users), then sign out everywhere.</p>
            <SignOutButton scope="global" />
          </div>
        </Card>
      </div>
    </Shell>
  );
}

/** "Backup 3 days ago", amber after 8 days (a missed week), red when there's none. */
function BackupStatus({ backup }: { backup: Overview["last_backup"] }) {
  const late = !backup || daysSince(backup.taken_at) > 8;
  return (
    <span className={cx("inline-flex items-center gap-2", late && (backup ? "text-a-warn" : "text-a-bad"))}>
      <Archive className={cx("size-4", late ? "" : "text-a-ok")} />
      {backup ? `Backup ${timeAgo(backup.taken_at)}` : "No backups yet"}
    </span>
  );
}
