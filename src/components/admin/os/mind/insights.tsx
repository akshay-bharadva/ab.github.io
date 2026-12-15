"use client";

import { Lightbulb, LineChart } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { listAll, listHabitLogs, listRows } from "@/lib/os/db";
import { addDaysIso } from "@/lib/os/dates";
import { comparisons, MIN_DAYS, MIN_URGES, moodByWeekday, moodSummary, moodTrend, sentence, urgeTimes, type Comparison, type Inputs } from "@/lib/os/insights";
import { dayKey, MOODS } from "@/lib/os/mind";
import { Button, Card, EmptyState, Notice, Select, Skeleton } from "../../admin-ui";
import { Columns, Trend } from "../charts";
import { OsProblem } from "../shared";
import { MindPage } from "./shared";

const RANGES = [30, 90, 180] as const;
const SCALE = MOODS.map((m) => m.label);

export function InsightsScreen() {
  return (
    <MindPage title="Insights" description="How your mood moves over time, and what tends to come with better and harder days. Worked out on this device from what you’ve already logged.">
      {() => <Insights />}
    </MindPage>
  );
}

function Insights() {
  const [data, setData] = useState<Inputs | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [days, setDays] = useState<(typeof RANGES)[number]>(90);
  const [today] = useState(() => dayKey(new Date()));

  useEffect(() => {
    let live = true;
    // Optional pieces: a module that isn't set up yet just leaves its comparisons out.
    const optional = <T,>(p: Promise<T[]>) => p.catch(() => [] as T[]);
    Promise.all([
      listRows("checkins"),
      optional(listAll("habits")),
      optional(listHabitLogs(addDaysIso(today, -(2 * RANGES.at(-1)!)))),
      optional(listRows("focus_sessions")),
      optional(listAll("urges")),
      optional(listRows("urge_logs")),
    ]).then(
      ([checkins, habits, habitLogs, focus, urges, urgeLogs]) => live && setData({ checkins, habits, habitLogs, focus, urges, urgeLogs }),
      (e) => live && setError(e),
    );
    return () => {
      live = false;
    };
  }, [today]);

  const from = addDaysIso(today, -(days - 1));
  const view = useMemo(() => {
    if (!data) return null;
    const inRange = data.checkins.filter((c) => c.day >= from && c.day <= today);
    return {
      inRange,
      summary: moodSummary(data.checkins, today, days),
      trend: moodTrend(data.checkins, today, days).map((p) => ({ day: p.day, value: p.mood, avg: p.avg })),
      weekdays: moodByWeekday(inRange),
      found: comparisons(data, from),
      urges: urgeTimes(data.urgeLogs, data.urges, from),
    };
  }, [data, from, today, days]);

  if (!view) return error ? <OsProblem error={error} /> : <Skeleton className="h-72" />;
  const enough = view.inRange.length >= MIN_DAYS;
  const notable = view.found.filter((c) => c.notable);
  const flat = view.found.filter((c) => !c.notable);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <Select aria-label="Range" value={days} onChange={(e) => setDays(Number(e.target.value) as (typeof RANGES)[number])} className="w-auto">
          {RANGES.map((r) => (
            <option key={r} value={r}>
              Last {r} days
            </option>
          ))}
        </Select>
        <p className="text-[12.5px] text-a-muted" data-testid="checkin-count">
          {view.inRange.length} {view.inRange.length === 1 ? "check-in" : "check-ins"} in this time
        </p>
      </div>

      <Notice tone="accent" title="A pattern, not proof">
        Two things showing up together doesn’t mean one causes the other: a good day might make a walk easier, rather than the other way round. Use these as gentle hints to try things, not as rules.
      </Notice>

      {!enough ? (
        <Card>
          <EmptyState
            icon={<LineChart className="size-5" />}
            title="Not enough check-ins yet"
            action={
              <Link href="/admin/mind/">
                <Button size="sm">Check in today</Button>
              </Link>
            }
          >
            Insights appear after {MIN_DAYS} check-ins in the chosen time; you have {view.inRange.length}. A short daily check-in is enough.
          </EmptyState>
        </Card>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-3" data-testid="mood-stats">
            <Stat label="Average mood" value={view.summary.mood === null ? "–" : String(view.summary.mood)} note={view.summary.mood === null ? undefined : SCALE[Math.round(view.summary.mood) - 1]} />
            <Stat
              label={`The ${days} days before`}
              value={view.summary.previous === null ? "–" : String(view.summary.previous)}
              note={view.summary.previous === null ? "Not enough check-ins" : view.summary.mood !== null ? trendWords(view.summary.mood - view.summary.previous) : undefined}
            />
            <Stat label="Days checked in" value={`${view.inRange.length} of ${days}`} />
          </div>

          <Card title="Mood over time" description="Each check-in, and the average of the past 7 days (shown once 4 of the 7 have a check-in).">
            <div data-testid="mood-trend">
              <Trend title="Mood over time" data={view.trend} scale={SCALE} />
            </div>
          </Card>

          <div className="grid gap-5 lg:grid-cols-2">
            <Card title="Days with and without" description="Your average mood on days you did something, against the other days. Each side needs 5 days or more.">
              <div className="space-y-3" data-testid="comparisons">
                {notable.length === 0 && <p className="text-[13px] text-a-muted">No clear differences yet. That’s a finding too: keep logging, and check back in a few weeks.</p>}
                {notable.map((c) => (
                  <Finding key={c.id} c={c} />
                ))}
                {flat.length > 0 && (
                  <p className="border-t border-a-line pt-3 text-[12.5px] text-a-muted" data-testid="no-difference">
                    No clear difference: {flat.map((c) => c.label).join(", ")}.
                  </p>
                )}
              </div>
            </Card>
            <Card title="Mood by day of the week">
              <Columns title="Average mood by weekday" valueHeader="Average mood" height={120} data={view.weekdays.map((w) => ({ key: w.day, label: w.day, value: w.mood ?? 0, tip: w.mood === null ? `${w.day}: no check-ins` : `${w.day}: ${w.mood} average over ${w.n} ${w.n === 1 ? "day" : "days"}` }))} />
            </Card>
          </div>
        </>
      )}

      <Card title="When urges come" description="From the Urges log, by the time of day you logged them.">
        {view.urges.total < MIN_URGES ? (
          <p className="text-[13px] text-a-muted" data-testid="urge-times">
            Shown after {MIN_URGES} logged urges in this time; there {view.urges.total === 1 ? "is" : "are"} {view.urges.total}.{" "}
            <Link href="/admin/mind/urges/" className="text-a-accent hover:underline">
              Open Urges
            </Link>
          </p>
        ) : (
          <div className="grid gap-5 md:grid-cols-2" data-testid="urge-times">
            <div>
              {view.urges.peak && (
                <p className="mb-3 flex items-start gap-2 text-[13px]">
                  <Lightbulb className="mt-0.5 size-4 shrink-0 text-a-warn" />
                  <span>
                    Most come in the <strong className="font-medium">{view.urges.peak.toLowerCase()}</strong>. An if-then plan for that time can help: “If it’s evening and the urge comes, then I…”
                  </span>
                </p>
              )}
              <Columns
                title="Urges by time of day"
                valueHeader="Urges"
                height={120}
                data={view.urges.bands.map((b) => ({ key: b.id, label: b.label, value: b.count, tip: `${b.label} (${b.hours}): ${b.count} ${b.count === 1 ? "urge" : "urges"}, acted on ${b.acted}` }))}
              />
            </div>
            <Columns title="Urges by weekday" valueHeader="Urges" height={120} data={view.urges.weekdays.map((w) => ({ key: w.day, label: w.day, value: w.count, tip: `${w.day}: ${w.count} ${w.count === 1 ? "urge" : "urges"}` }))} />
          </div>
        )}
      </Card>
    </div>
  );
}

function trendWords(d: number) {
  if (Math.abs(d) < 0.2) return "About the same as now";
  return d > 0 ? `You’re up ${Math.round(d * 10) / 10} since then` : `You’re down ${Math.round(-d * 10) / 10} since then`;
}

function Finding({ c }: { c: Comparison }) {
  const pct = (m: number) => `${((m - 1) / 4) * 100}%`;
  return (
    <div data-finding={c.label}>
      <p className="text-[13px]">{sentence(c)}</p>
      <div className="mt-1.5 space-y-1 text-[11.5px] text-a-muted" aria-hidden>
        {(
          [
            ["With", c.with],
            ["Without", c.without],
          ] as const
        ).map(([k, s]) => (
          <div key={k} className="flex items-center gap-2">
            <span className="w-14 shrink-0">{k}</span>
            <div className="h-1.5 flex-1 rounded-full bg-a-sunken">
              <div className={k === "With" ? "h-1.5 rounded-full bg-a-accent" : "h-1.5 rounded-full bg-a-faint"} style={{ width: pct(s.mood) }} />
            </div>
            <span className="w-24 shrink-0 text-right tabular-nums">
              {s.mood} · {s.n} days
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="rounded-xl border border-a-line bg-a-panel px-4 py-3 shadow-a">
      <p className="text-[12px] text-a-muted">{label}</p>
      <p className="mt-0.5 text-[22px] font-semibold tracking-[-0.02em] tabular-nums">{value}</p>
      {note && <p className="text-[12px] text-a-muted">{note}</p>}
    </div>
  );
}
