"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { Fragment, useEffect, useMemo, useState } from "react";
import { addDaysIso, todayIso } from "@/lib/os/dates";
import {
  insertRow,
  listAll,
  listHabitLogs,
  listRows,
  OsSetupError,
  updateRow,
  type Note,
} from "@/lib/os/db";
import { duration } from "@/lib/os/focus";
import { weekStart } from "@/lib/os/habits";
import {
  findReview,
  REVIEW_FOLDER,
  REVIEW_TEMPLATE,
  reviewTitle,
  weekLabel,
  weekSentence,
  weekReview,
  type WeekInput,
  type WeekReview,
} from "@/lib/os/weekly";
import { Shell } from "../admin-shell";
import {
  Button,
  cx,
  IconButton,
  PageHead,
  Skeleton,
  Textarea,
} from "../admin-ui";
import { GateNotice } from "../screens";
import { useToast } from "../toast";
import { useAdminGate } from "../use-admin-gate";
import { COLOR_CLASS, OsProblem } from "./shared";
import { ReviewFocus } from "./week-goals";
import { daysSince, lowest, snapshots, type LifeRating } from "@/lib/os/wheel";
import { ledgerRows, type LedgerRow, type WheelSummary } from "@/lib/os/review-ledger";
import { joinReflection, REFLECTION_FIELDS, splitReflection, type ReflectionParts } from "@/lib/os/review-note";

// History needed to review recent weeks; older weeks show what's still within it.
const HISTORY_DAYS = 120;
const optional = <T,>(p: Promise<T>): Promise<T | undefined> =>
  p.catch((e) => (e instanceof OsSetupError ? undefined : Promise.reject(e)));

export function ReviewScreen() {
  const { screen, error: gateError } = useAdminGate(["ready"]);
  const [today] = useState(todayIso);
  const [monday, setMonday] = useState(() => weekStart(todayIso()));
  const [input, setInput] = useState<WeekInput | null>(null);
  const [notes, setNotes] = useState<Note[] | undefined>(undefined);
  const [error, setError] = useState<unknown>(null);
  const [ratings, setRatings] = useState<LifeRating[] | undefined>(undefined);

  useEffect(() => {
    if (screen !== "ready") return;
    Promise.all([
      optional(listAll("tasks")),
      optional(listAll("habits")),
      optional(listHabitLogs(addDaysIso(today, -HISTORY_DAYS))),
      optional(listRows("focus_sessions")),
      optional(listAll("accounts")),
      optional(listRows("transactions")),
      optional(listRows("reviews")),
      optional(listRows("study_sessions")),
      optional(listAll("sources")),
      optional(listAll("notes")),
      optional(listRows("checkins")),
      optional(listRows("good_things")),
      optional(listRows("worries")),
      optional(listAll("identities")),
      optional(listAll("life_values")),
      optional(listRows("life_ratings")),
    ]).then(
      ([
        tasks,
        habits,
        logs,
        focus,
        accounts,
        txns,
        reviews,
        sessions,
        library,
        n,
        checkins,
        good,
        worries,
        identities,
        values,
        ratings,
      ]) => {
        setRatings(ratings);
        setInput({
          tasks,
          habits: habits && logs ? { habits, logs } : undefined,
          focus,
          money: accounts && txns ? { accounts, txns } : undefined,
          learning: reviews && sessions ? { reviews, sessions } : undefined,
          library,
          mind: checkins ? { checkins, good, worries } : undefined,
          self:
            identities && values && identities.length > 0
              ? { identities, values }
              : undefined,
        });
        setNotes(n ?? []);
      },
      setError,
    );
  }, [screen, today]);

  const week = useMemo(
    () => (input ? weekReview(input, monday, today) : null),
    [input, monday, today],
  );
  const prev = useMemo(
    () => (input ? weekReview(input, addDaysIso(monday, -7), today) : null),
    [input, monday, today],
  );

  if (screen !== "ready")
    return <GateNotice screen={screen} error={gateError} />;
  const thisWeek = monday === weekStart(today);
  const saved = (n: Note) => setNotes((xs) => [n, ...(xs ?? []).filter((x) => x.id !== n.id)]);

  return (
    <Shell title="Weekly review" crumbs={[{ label: "Plan" }]} wide>
      <PageHead
        title="Weekly review"
        lede="Look back at the week, then decide what matters next."
        actions={
          <>
            <div
              className="flex items-center gap-1"
              role="group"
              aria-label="Week"
            >
              <IconButton
                label="Previous week"
                onClick={() => setMonday((m) => addDaysIso(m, -7))}
              >
                <ChevronLeft className="size-4" />
              </IconButton>
              <span
                className="min-w-44 text-center text-[13.5px] font-medium tabular-nums"
                data-testid="week-label"
              >
                {weekLabel(monday)}
              </span>
              <IconButton
                label="Next week"
                onClick={() => setMonday((m) => addDaysIso(m, 7))}
                disabled={thisWeek}
                reason="This is the current week"
              >
                <ChevronRight className="size-4" />
              </IconButton>
              {!thisWeek && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setMonday(weekStart(today))}
                >
                  This week
                </Button>
              )}
            </div>
          </>
        }
      />
      <OsProblem error={error} />
      {week && prev && (
        <p
          data-testid="week-sentence"
          className="a-fade a-serif mb-6 border-y border-a-line py-5 text-pretty text-[clamp(22px,1.2vw+12px,30px)] leading-snug"
        >
          {weekSentence(week, prev, thisWeek)}
        </p>
      )}
      {week && <WeekAxis w={week} today={today} />}

      {!week || !prev ? (
        <div className="space-y-4" aria-hidden>
          <div className="a-card space-y-2 p-6">
            {Array.from({ length: 8 }, (_, i) => (
              <Skeleton key={i} className="h-[52px] rounded-lg" />
            ))}
          </div>
          <div className="a-card space-y-2 p-6">
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} className="h-[52px] rounded-lg" />
            ))}
          </div>
        </div>
      ) : (
        <>
          <Ledger rows={ledgerRows(week, prev, { thisWeek, wheel: wheelSummary(ratings, today) })} />
          {notes !== undefined && (
            <section aria-labelledby="close-week" className="a-card mt-4 p-6">
              <h2 id="close-week" className="a-h2 mb-2">
                Close the week
              </h2>
              <div className={cx("border-t border-a-line py-4", ROW)}>
                <span className="mb-2 block text-[14px] font-medium md:mb-0 md:pt-0.5">Goals</span>
                <ReviewFocus
                  key={`focus-${monday}`}
                  monday={monday}
                  notes={notes}
                  onSaved={saved}
                  onError={setError}
                />
              </div>
              <Reflection key={monday} monday={monday} notes={notes} onSaved={saved} onError={setError} />
            </section>
          )}
        </>
      )}
    </Shell>
  );
}

/** Label column, then content: the shape every row below the grid shares. */
const ROW = "md:grid md:grid-cols-[180px_minmax(0,1fr)] md:items-start md:gap-x-4";
const LEDGER = "md:grid md:grid-cols-[180px_150px_130px_minmax(0,1fr)] md:items-center md:gap-x-4";

/** The life wheel for the By area row: undefined when it isn't set up, null when never rated. */
function wheelSummary(ratings: LifeRating[] | undefined, today: string): WheelSummary | null | undefined {
  if (!ratings) return undefined;
  const latest = snapshots(ratings)[0];
  return latest ? { average: latest.average, ago: daysSince(latest.day, today), lowest: lowest(latest) } : null;
}

/** One table, a row per area: the grid's look carried on below it. */
function Ledger({ rows }: { rows: LedgerRow[] }) {
  if (rows.length === 0) return null;
  return (
    <section aria-labelledby="by-area" className="a-card mt-4 p-6 pb-2">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="by-area" className="a-h2">
          By area
        </h2>
        <span className="text-[12.5px] text-a-muted">Each area opens its page</span>
      </div>
      <div aria-hidden className={cx("hidden min-h-8 text-[12px] text-a-muted md:grid", LEDGER)}>
        <span>Area</span>
        <span>This week</span>
        <span>Last week</span>
        <span>What happened</span>
      </div>
      <ul>
        {rows.map((r) => (
          <li
            key={r.key}
            data-testid={r.testid}
            data-quiet={String(r.quiet)}
            className={cx("border-t border-a-line py-3 md:min-h-[52px] md:py-2.5", LEDGER)}
          >
            <div className="flex items-baseline justify-between gap-3 md:contents">
              <Link href={r.href} className={cx("text-[14px] hover:underline", r.quiet ? "text-a-muted" : "font-medium")}>
                {r.name}
              </Link>
              <span className={r.quiet ? "text-[14px] text-a-faint" : cx("a-serif text-[22px] leading-tight tabular-nums", r.tone === "bad" && "text-a-bad", r.tone === "ok" && "text-a-ok")}>
                <span className="sr-only">This week: </span>
                {r.now}
              </span>
            </div>
            <span className="hidden text-[13.5px] text-a-muted tabular-nums md:block">
              <span className="sr-only">Last week: </span>
              {r.before}
            </span>
            <div className={cx("mt-1 text-[13.5px] [overflow-wrap:anywhere] md:mt-0", r.quiet && "text-a-muted")}>
              <p>
                {r.details.map((d, i) => (
                  <Fragment key={i}>
                    {i > 0 && (
                      <span aria-hidden className="mx-1.5 text-a-faint">
                        ·
                      </span>
                    )}
                    <span>{d}</span>
                  </Fragment>
                ))}
                {r.link && (
                  <>
                    {" "}
                    <Link href={r.link.href} className="text-a-accent underline decoration-a-accent/40 underline-offset-2 hover:decoration-a-accent">
                      {r.link.label}
                    </Link>
                  </>
                )}
              </p>
              {r.alert && <p className="mt-0.5 text-[13px] text-a-bad">{r.alert}</p>}
              {r.hint && <p className="mt-0.5 text-[12.5px] text-a-muted">{r.hint}</p>}
              <p className="mt-1 text-[12.5px] text-a-muted md:hidden">Last week: {r.before}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** What went well, what didn't, anything else: one note in Reviews, three fields. */
function Reflection({
  monday,
  notes,
  onSaved,
  onError,
}: {
  monday: string;
  notes: Note[];
  onSaved: (n: Note) => void;
  onError: (e: unknown) => void;
}) {
  const { toast } = useToast();
  const existing = findReview(notes, monday);
  const start = splitReflection(existing?.body_md ?? REVIEW_TEMPLATE);
  const [parts, setParts] = useState<ReflectionParts>(start);
  const [busy, setBusy] = useState(false);
  const dirty = joinReflection(parts) !== joinReflection(start);

  const save = async () => {
    setBusy(true);
    const body = joinReflection(parts);
    try {
      const saved = existing
        ? await updateRow("notes", existing.id, { body_md: body }, existing.updated_at)
        : await insertRow("notes", { title: reviewTitle(monday), folder: REVIEW_FOLDER, body_md: body, tags: ["review"] });
      onSaved(saved);
      // Show what was stored, so the fields and "Unsaved" agree with it.
      setParts(splitReflection(body));
      toast({ tone: "ok", title: "Review saved", body: `In Notes, under ${REVIEW_FOLDER}.` });
    } catch (e) {
      onError(e);
    }
    setBusy(false);
  };

  return (
    <div aria-label="Reflection" role="group">
      {REFLECTION_FIELDS.map((f) => (
        <div key={f.key} className={cx("border-t border-a-line py-3", ROW)}>
          <label htmlFor={f.id} className="mb-1.5 block text-[14px] font-medium md:mb-0 md:pt-2">
            {f.label}
          </label>
          <Textarea
            id={f.id}
            rows={3}
            value={parts[f.key]}
            onChange={(e) => setParts((p) => ({ ...p, [f.key]: e.target.value }))}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === "s") {
                e.preventDefault();
                if (dirty) save();
              }
            }}
          />
        </div>
      ))}
      <div className={cx("border-t border-a-line pt-4", ROW)}>
        <span className="hidden md:block" />
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <Button busy={busy} disabled={!dirty} onClick={save}>
            {existing ? "Save" : "Save review"}
          </Button>
          {dirty ? (
            <span className="text-[12.5px] text-a-muted">
              Unsaved<span className="pointer-coarse:hidden"> · Ctrl+S</span>
            </span>
          ) : (
            existing && <span className="text-[12.5px] text-a-muted">Saved in Notes as “{existing.title}”</span>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * The week as an axis: seven day columns, one row per area. Tasks finished
 * and focus minutes per day, and each habit's days. Today's column is marked
 * and days still to come are faint.
 */
function WeekAxis({ w, today }: { w: WeekReview; today: string }) {
  const tasksPerDay = w.days.map(
    (d) =>
      (w.tasks?.done ?? []).filter(
        (t) => t.completed_at && isoOf(t.completed_at) === d,
      ).length,
  );
  const focus = w.focus?.perDay.map((p) => p.minutes) ?? [];
  const peak = Math.max(1, ...focus);
  const cols =
    "grid grid-cols-[minmax(96px,160px)_repeat(7,minmax(36px,1fr))] items-center";
  const day = (d: string, child: React.ReactNode, key: string) => (
    <div
      key={key}
      className={cx(
        "flex h-11 items-center justify-center border-l border-a-line",
        d === today && "bg-a-accent-soft/60",
        d > today && "opacity-40",
      )}
    >
      {child}
    </div>
  );
  return (
    <section
      aria-label="The week, day by day"
      className="a-card mb-6 overflow-x-auto px-6 pt-5 pb-4"
    >
      <h2 className="a-h2">The week, day by day</h2>
      <div className="mt-4 min-w-[560px] text-[13px]">
        <div className={cx(cols, "text-[11.5px] text-a-muted")}>
          <span />
          {w.days.map((d) => (
            <span
              key={d}
              className={cx(
                "pb-2 text-center tabular-nums",
                d === today && "font-semibold text-a-accent",
              )}
            >
              {new Date(`${d}T00:00`).toLocaleDateString("en-CA", {
                weekday: "short",
              })}{" "}
              {Number(d.slice(8))}
            </span>
          ))}
        </div>
        {w.tasks && (
          <div className={cx(cols, "border-t border-a-line")}>
            <span className="truncate pr-3 font-medium">Tasks done</span>
            {w.days.map((d, i) =>
              day(
                d,
                tasksPerDay[i] ? (
                  <span className="a-serif text-[22px] leading-none tabular-nums">
                    {tasksPerDay[i]}
                  </span>
                ) : (
                  <span className="text-a-faint">·</span>
                ),
                d,
              ),
            )}
          </div>
        )}
        {w.focus && (
          <div className={cx(cols, "border-t border-a-line")}>
            <span className="truncate pr-3 font-medium">Focus</span>
            {w.days.map((d, i) =>
              day(
                d,
                focus[i] ? (
                  <span
                    className="flex h-full w-full flex-col items-center justify-end gap-0.5 py-1"
                    title={duration(focus[i])}
                  >
                    <span
                      className="w-3 rounded-t-[3px] bg-a-text"
                      style={{
                        height: `${Math.max(10, (focus[i] / peak) * 60)}%`,
                      }}
                    />
                    <span className="text-[10.5px] text-a-muted tabular-nums">
                      {duration(focus[i])}
                    </span>
                  </span>
                ) : (
                  <span className="text-a-faint">·</span>
                ),
                d,
              ),
            )}
          </div>
        )}
        {(w.habits ?? []).map((h) => (
          <div key={h.habit.id} className={cx(cols, "border-t border-a-line")}>
            <span className="flex min-w-0 items-center gap-2 pr-3">
              <span
                className={cx(
                  "size-2 shrink-0 rounded-full",
                  COLOR_CLASS[h.habit.color],
                )}
                aria-hidden
              />
              <span className="truncate">{h.habit.name}</span>
            </span>
            {w.days.map((d, i) =>
              day(
                d,
                <span
                  role="img"
                  aria-label={`${h.habit.name} on ${d}: ${h.byDay[i] ? "done" : "not done"}`}
                  className={cx(
                    "size-5 rounded-[5px]",
                    h.byDay[i]
                      ? COLOR_CLASS[h.habit.color]
                      : "border border-a-line-strong",
                  )}
                />,
                d,
              ),
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

const isoOf = (ts: string) => {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
