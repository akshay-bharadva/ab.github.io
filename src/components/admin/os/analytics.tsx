"use client";

import { BarChart3, EyeOff } from "lucide-react";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { change, IGNORE_KEY, siteReport, type SiteView } from "@/lib/analytics";
import { listSiteViews } from "@/lib/os/db";
import { addDaysIso } from "@/lib/os/dates";
import { Shell } from "../admin-shell";
import { Card, EmptyState, Select, Skeleton } from "../admin-ui";
import { GateNotice } from "../screens";
import { useAdminGate } from "../use-admin-gate";
import { Columns, Ranking, shortDay } from "./charts";
import { OsProblem } from "./shared";

const RANGES = [7, 30, 90] as const;
const utcToday = () => new Date().toISOString().slice(0, 10);

// "Don't count me", remembered in this browser (the public site reads the same key).
const ignore = {
  subscribe(cb: () => void) {
    window.addEventListener("storage", cb);
    window.addEventListener("analytics-ignore", cb);
    return () => {
      window.removeEventListener("storage", cb);
      window.removeEventListener("analytics-ignore", cb);
    };
  },
  get() {
    try {
      return localStorage.getItem(IGNORE_KEY) === "1";
    } catch {
      return false;
    }
  },
  set(on: boolean) {
    try {
      if (on) localStorage.setItem(IGNORE_KEY, "1");
      else localStorage.removeItem(IGNORE_KEY);
    } catch {
      /* storage blocked */
    }
    window.dispatchEvent(new Event("analytics-ignore"));
  },
};

export function SiteAnalyticsScreen() {
  const { screen, error: gateError } = useAdminGate(["ready"]);
  const ready = screen === "ready";
  const [rows, setRows] = useState<SiteView[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [days, setDays] = useState<(typeof RANGES)[number]>(30);
  const [today] = useState(utcToday);
  const ignored = useSyncExternalStore(ignore.subscribe, ignore.get, () => false);

  useEffect(() => {
    if (!ready) return;
    let live = true;
    // Enough for the longest range and the one before it.
    listSiteViews(addDaysIso(today, -(2 * RANGES.at(-1)! - 1))).then(
      (r) => live && setRows(r),
      (e) => live && setError(e),
    );
    return () => {
      live = false;
    };
  }, [ready, today]);

  const report = useMemo(() => (rows ? siteReport(rows, today, days) : null), [rows, today, days]);
  if (!ready) return <GateNotice screen={screen} error={gateError} />;

  return (
    <Shell title="Site analytics" crumbs={[{ label: "Site" }]}>
      <header className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-[22px] font-semibold tracking-[-0.02em]">Site analytics</h1>
          <p className="mt-0.5 max-w-2xl text-[13px] text-a-muted">
            Page views on your public site. No cookies, no IP addresses, nothing about who visited: just how many times each page was seen, and which site sent people.
          </p>
        </div>
        <Select aria-label="Range" value={days} onChange={(e) => setDays(Number(e.target.value) as (typeof RANGES)[number])} className="w-auto">
          {RANGES.map((r) => (
            <option key={r} value={r}>
              Last {r} days
            </option>
          ))}
        </Select>
      </header>
      <OsProblem error={error} />
      {!report ? (
        !error && <Skeleton className="h-72" />
      ) : (
        <div className="space-y-5">
          <div className="grid gap-3 sm:grid-cols-3" data-testid="site-stats">
            <Stat label="Views" value={report.total.toLocaleString()} note={change(report.total, report.previous) && `${change(report.total, report.previous)} on the ${days} days before`} />
            <Stat label="A day, on average" value={(Math.round((report.total / days) * 10) / 10).toLocaleString()} />
            <Stat label="Busiest day" value={report.best ? report.best.views.toLocaleString() : "–"} note={report.best ? shortDay(report.best.day) : undefined} />
          </div>

          {report.total === 0 ? (
            <Card>
              <EmptyState icon={<BarChart3 className="size-5" />} title="No views counted yet">
                Views are counted when the site runs with Supabase and someone opens a page. Robots, people who ask browsers not to track them, and you (if you turn that on below) aren’t counted.
              </EmptyState>
            </Card>
          ) : (
            <>
              <Card title="Views per day" description="Days are in UTC.">
                <div data-testid="views-chart">
                  <Columns title="Views per day" valueHeader="Views" data={report.days.map((d) => ({ key: d.day, label: shortDay(d.day), value: d.views, tip: `${shortDay(d.day)}: ${d.views.toLocaleString()} ${d.views === 1 ? "view" : "views"}` }))} />
                </div>
              </Card>
              <div className="grid gap-5 lg:grid-cols-3">
                <Card title="Pages" padded={false}>
                  <div data-testid="top-pages">
                    <Ranking items={report.pages} empty="No pages yet." format={(k) => (k === "(other)" ? <span title="On very busy days, pages past the first 300 are counted together.">Other pages</span> : k)} />
                  </div>
                </Card>
                <Card title="Posts" padded={false}>
                  <div data-testid="top-posts">
                    <Ranking items={report.posts} empty="No post views yet." format={(k) => k.replace(/^\/blog\//, "").replace(/\/$/, "")} />
                  </div>
                </Card>
                <Card title="Where visitors came from" padded={false} description="Visits from search, links and social sites. Direct visits aren’t listed.">
                  <div data-testid="top-referrers">
                    <Ranking items={report.referrers} empty="Everyone came directly so far." />
                  </div>
                </Card>
              </div>
            </>
          )}

          <Card title="Your own visits">
            <label className="flex items-start gap-3 text-[13px]">
              <input type="checkbox" className="mt-0.5 size-4 accent-[var(--a-accent)]" checked={ignored} onChange={(e) => ignore.set(e.target.checked)} data-testid="ignore-me" />
              <span>
                <span className="flex items-center gap-1.5 font-medium">
                  <EyeOff className="size-3.5" /> Don’t count my visits from this browser
                </span>
                <span className="mt-0.5 block text-a-muted">Remembered in this browser only. Turn it on in each browser you use to look at your site.</span>
              </span>
            </label>
          </Card>
        </div>
      )}
    </Shell>
  );
}

function Stat({ label, value, note }: { label: string; value: string; note?: string | false }) {
  return (
    <div className="rounded-xl border border-a-line bg-a-panel px-4 py-3 shadow-a">
      <p className="text-[12px] text-a-muted">{label}</p>
      <p className="mt-0.5 text-[22px] font-semibold tracking-[-0.02em] tabular-nums">{value}</p>
      {note && <p className="text-[12px] text-a-muted">{note}</p>}
    </div>
  );
}
