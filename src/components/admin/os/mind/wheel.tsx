"use client";

import { Target } from "lucide-react";
import { useEffect, useState } from "react";
import { insertRow, listAll, listRows, saveLifeRatings, updateRow, type Note } from "@/lib/os/db";
import { weekStart } from "@/lib/os/habits";
import { dayKey } from "@/lib/os/mind";
import { appendGoal, findGoals, goalsNote, MAX_GOALS, parseGoals } from "@/lib/os/week-goals";
import { AREAS, changes, daysSince, lowest, snapshots, wedgePath, type LifeRating, type Snapshot } from "@/lib/os/wheel";
import { Button, cx, Skeleton } from "../../admin-ui";
import { useToast } from "../../toast";
import { OsProblem } from "../shared";
import { MindPage } from "./shared";

export function WheelScreen() {
  return (
    <MindPage title="Life wheel" description="Every few weeks, rate the areas of your life from 1 to 10. Not to grade yourself: to see where you are, what moved, and where a small step would help most.">
      {() => <Wheel />}
    </MindPage>
  );
}

const shortDate = (day: string) => new Date(`${day}T00:00`).toLocaleDateString("en-CA", { month: "short", day: "numeric", year: "numeric" });

function Wheel() {
  const [rows, setRows] = useState<LifeRating[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [today] = useState(() => dayKey(new Date()));

  useEffect(() => {
    let live = true;
    listRows("life_ratings").then(
      (r) => live && setRows(r),
      (e) => live && setError(e),
    );
    return () => {
      live = false;
    };
  }, []);

  if (rows === null) return error ? <OsProblem error={error} /> : <Skeleton className="h-80" />;

  const all = snapshots(rows);
  const todays = all.find((s) => s.day === today);
  const latest = all[0];
  // The time before the one shown: before today's if you rated today.
  const before = all[1];

  const saved = (fresh: LifeRating[]) => setRows((rs) => [...(rs ?? []).filter((r) => !fresh.some((f) => f.day === r.day && f.area === r.area)), ...fresh]);

  return (
    <div className="grid gap-x-8 gap-y-6 lg:grid-cols-12">
      <OsProblem error={error} />
      <Rate key={todays ? "update" : "new"} today={today} todays={todays} last={latest} onSaved={saved} onError={setError} />
      <div className="flex min-w-0 flex-col gap-6 lg:col-span-5">
        <WheelChart now={latest} before={before} />
        {latest && <StartHere now={latest} before={before} today={today} onError={setError} />}
      </div>
      {all.length > 0 && <History all={all} />}
    </div>
  );
}

/** One row per area, a 1–10 scale each; filled with today's ratings when you've rated already. */
function Rate({ today, todays, last, onSaved, onError }: { today: string; todays?: Snapshot; last?: Snapshot; onSaved: (r: LifeRating[]) => void; onError: (e: unknown) => void }) {
  const [scores, setScores] = useState<Partial<Record<string, number>>>(() => ({ ...(todays?.scores ?? {}) }));
  const [busy, setBusy] = useState(false);
  const { toast } = useToast();
  const count = Object.keys(scores).length;
  const save = async () => {
    setBusy(true);
    try {
      const fresh = await saveLifeRatings(Object.entries(scores).map(([area, score]) => ({ day: today, area, score: score! })));
      onSaved(fresh);
      toast({ tone: "ok", title: todays ? "Ratings updated" : "Ratings saved", body: count < AREAS.length ? `${count} of ${AREAS.length} areas rated.` : undefined });
    } catch (e) {
      onError(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section aria-label="Rate your life" className="a-card min-w-0 p-6 lg:col-span-7">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="a-h2">{todays ? "Today’s ratings" : "How is each area, right now?"}</h2>
        {last && !todays && <p className="text-[12.5px] text-a-muted">Last time: {shortDate(last.day)}</p>}
      </div>
      <p className="mt-1 text-[13px] text-a-muted">1 is “really struggling”, 10 is “couldn’t be better”. Go with your first answer; skip any that don’t fit.</p>
      <ul className="mt-5 divide-y divide-a-line border-y border-a-line">
        {AREAS.map((a) => {
          const prev = last?.day !== today ? last?.scores[a.key] : undefined;
          return (
            <li key={a.key} className="grid gap-x-4 gap-y-2 py-3 sm:grid-cols-[minmax(0,180px)_minmax(0,1fr)] sm:items-center" data-area={a.key}>
              <div className="min-w-0">
                <p className="text-[14px] font-medium">{a.key}</p>
                <p className="truncate text-[12px] text-a-muted">{a.hint}</p>
              </div>
              <div role="radiogroup" aria-label={a.key} className="grid grid-cols-10 gap-1">
                {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => {
                  const on = scores[a.key] === n;
                  return (
                    <button
                      key={n}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      aria-label={`${a.key}: ${n}`}
                      onClick={() => setScores((s) => ({ ...s, [a.key]: n }))}
                      className={cx(
                        "relative h-8 rounded-md text-[12.5px] tabular-nums transition-colors pointer-coarse:h-10",
                        on ? "bg-a-text font-semibold text-a-bg" : (scores[a.key] ?? 0) > n ? "bg-a-hover text-a-text" : "border border-a-line text-a-muted hover:border-a-line-strong hover:text-a-text",
                      )}
                    >
                      {n}
                      {prev === n && !on && <span className="absolute inset-x-2 -bottom-0.5 h-0.5 rounded-full bg-a-accent" title="Last time" aria-hidden />}
                    </button>
                  );
                })}
              </div>
            </li>
          );
        })}
      </ul>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button onClick={save} busy={busy} disabled={!count}>
          {todays ? "Update ratings" : "Save ratings"}
        </Button>
        <span className="text-[12.5px] text-a-muted">
          {count} of {AREAS.length} rated{last && last.day !== today ? " · the blue line marks last time" : ""}
        </span>
      </div>
    </section>
  );
}

/** The wheel: each area a wedge as long as its score, last time as a dashed outline. */
function WheelChart({ now, before }: { now?: Snapshot; before?: Snapshot }) {
  const size = 320;
  const c = size / 2;
  const R = 118;
  const n = AREAS.length;
  const label = now ? `Life wheel for ${shortDate(now.day)}: ${AREAS.map((a) => `${a.key} ${now.scores[a.key] ?? "not rated"}`).join(", ")}` : "Life wheel, not rated yet";
  return (
    <section aria-label="Your wheel" className="a-card min-w-0 p-6">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="a-h2">The wheel</h2>
        {now && (
          <p className="text-[12.5px] text-a-muted">
            Average <span className="a-serif text-[22px] text-a-text tabular-nums">{now.average}</span>
          </p>
        )}
      </div>
      <svg viewBox={`-40 0 ${size + 80} ${size}`} className="mx-auto mt-2 w-full max-w-[400px]" role="img" aria-label={label} data-testid="wheel">
        {[2, 4, 6, 8, 10].map((s) => (
          <circle key={s} cx={c} cy={c} r={(s / 10) * R} fill="none" stroke="var(--a-line)" strokeDasharray={s === 10 ? undefined : "2 4"} />
        ))}
        {now &&
          AREAS.map((a, i) => {
            const s = now.scores[a.key];
            return s ? <path key={a.key} d={wedgePath(i, n, (s / 10) * R, c, c)} fill="var(--a-text)" opacity={0.18 + (s / 10) * 0.62} /> : null;
          })}
        {before &&
          AREAS.map((a, i) => {
            const s = before.scores[a.key];
            return s ? <path key={`b-${a.key}`} d={wedgePath(i, n, (s / 10) * R, c, c)} fill="none" stroke="var(--a-accent)" strokeWidth="1.5" strokeDasharray="4 3" /> : null;
          })}
        {AREAS.map((a, i) => {
          const angle = (((i + 0.5) * 360) / n - 90) * (Math.PI / 180);
          const x = c + (R + 22) * Math.cos(angle);
          const y = c + (R + 22) * Math.sin(angle);
          const s = now?.scores[a.key];
          return (
            <text key={a.key} x={x} y={y} textAnchor={Math.abs(Math.cos(angle)) < 0.3 ? "middle" : Math.cos(angle) > 0 ? "start" : "end"} dominantBaseline="middle" fontSize="11.5" fill="var(--a-muted)">
              {a.key}
              {s ? ` ${s}` : ""}
            </text>
          );
        })}
      </svg>
      {before && (
        <p className="mt-2 flex items-center justify-center gap-2 text-[12px] text-a-muted">
          <span className="inline-block h-0 w-5 border-t-[1.5px] border-dashed border-a-accent" aria-hidden /> {shortDate(before.day)}
        </p>
      )}
      {!now && <p className="mt-2 text-center text-[13px] text-a-muted">Rate the areas to draw your wheel.</p>}
    </section>
  );
}

/** Where to start: the lowest areas, what moved since last time, and a way to make it this week's goal. */
function StartHere({ now, before, today, onError }: { now: Snapshot; before?: Snapshot; today: string; onError: (e: unknown) => void }) {
  const low = lowest(now);
  const moved = changes(now, before);
  const [added, setAdded] = useState<string[]>([]);
  const { toast } = useToast();
  const ago = daysSince(now.day, today);

  const makeGoal = async (area: string) => {
    const monday = weekStart(today);
    const text = `One small step for ${area.toLowerCase()}`;
    try {
      const notes = (await listAll("notes")) as Note[];
      const note = findGoals(notes, monday);
      if (note && parseGoals(note.body_md).length >= MAX_GOALS) {
        toast({ tone: "info", title: "This week already has five goals", body: "Swap one out on Today or in the weekly review." });
        return;
      }
      if (note) await updateRow("notes", note.id, { body_md: appendGoal(note.body_md, text) });
      else await insertRow("notes", goalsNote(monday, [{ text, done: false }]));
      setAdded((xs) => [...xs, area]);
      toast({ tone: "ok", title: "Added to this week’s goals", body: "It shows on Today. Rename it to the step you have in mind." });
    } catch (e) {
      onError(e);
    }
  };

  return (
    <section aria-label="Start here" className="min-w-0" data-testid="wheel-start">
      <h2 className="a-label flex items-center gap-2">
        Start here <span className="h-px flex-1 bg-a-line" />
      </h2>
      {ago > 42 && <p className="mt-3 text-[13px] text-a-muted">Your last ratings are {ago} days old. Worth a fresh look?</p>}
      {low.length > 0 && (
        <ul className="mt-3 space-y-2">
          {low.map((l) => (
            <li key={l.area} className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="a-serif text-[26px] leading-none tabular-nums">{l.score}</span>
              <span className="min-w-0 flex-1 text-[14px]">
                <span className="font-medium">{l.area}</span> <span className="text-a-muted">is lowest right now.</span>
              </span>
              <Button size="sm" variant="secondary" icon={<Target className="size-3.5" />} disabled={added.includes(l.area)} reason="Already a goal" onClick={() => makeGoal(l.area)}>
                {added.includes(l.area) ? "Added" : `Make ${l.area} a goal this week`}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {moved.length > 0 && (
        <p className="mt-4 text-[13px] text-a-muted" data-testid="wheel-moved">
          Since {shortDate(before!.day)}:{" "}
          {moved.map((m, i) => (
            <span key={m.area}>
              {i > 0 && ", "}
              <span className={cx("font-medium", m.to > m.from ? "text-a-ok" : "text-a-bad")}>
                {m.area} {m.from} → {m.to}
              </span>
            </span>
          ))}
          .
        </p>
      )}
    </section>
  );
}

/** Every time you rated, oldest to newest, one row per area: the time axis of the wheel. */
function History({ all }: { all: Snapshot[] }) {
  const days = [...all].reverse().slice(-12);
  const cols = { gridTemplateColumns: `minmax(80px,140px) repeat(${days.length}, minmax(48px, 1fr))` };
  return (
    <section aria-label="Over time" className="a-card min-w-0 overflow-x-auto px-6 pt-5 pb-4 lg:col-span-12" data-testid="wheel-history">
      <h2 className="a-h2">Over time</h2>
      <div className="mt-4 text-[13px]" style={{ minWidth: 140 + days.length * 52 }}>
        <div className="grid text-[11.5px] text-a-muted" style={cols}>
          <span />
          {days.map((d) => (
            <span key={d.day} className="pb-2 text-center tabular-nums">
              {new Date(`${d.day}T00:00`).toLocaleDateString("en-CA", { month: "short", day: "numeric" })}
            </span>
          ))}
        </div>
        {AREAS.map((a) => (
          <div key={a.key} className="grid items-center border-t border-a-line" style={cols}>
            <span className="truncate pr-3">{a.key}</span>
            {days.map((d) => {
              const s = d.scores[a.key];
              return (
                <span key={d.day} className="flex h-9 items-center justify-center border-l border-a-line">
                  {s ? (
                    <span className="flex size-7 items-center justify-center rounded-md text-[12px] font-semibold tabular-nums" style={{ background: `color-mix(in oklch, var(--a-text) ${Math.round(s * 7)}%, transparent)`, color: s >= 7 ? "var(--a-bg)" : "var(--a-text)" }}>
                      {s}
                    </span>
                  ) : (
                    <span className="text-a-faint">·</span>
                  )}
                </span>
              );
            })}
          </div>
        ))}
        <div className="grid items-center border-t border-a-line-strong" style={cols}>
          <span className="pr-3 font-medium">Average</span>
          {days.map((d) => (
            <span key={d.day} className="a-serif flex h-10 items-center justify-center border-l border-a-line text-[20px] tabular-nums">
              {d.average || "–"}
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}
