"use client";

import {
  BookOpen,
  Brain,
  ChevronLeft,
  ChevronRight,
  Compass,
  Flame,
  HeartPulse,
  ListChecks,
  NotebookPen,
  Timer,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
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
import { MOODS } from "@/lib/os/mind";
import { formatMoney } from "@/lib/os/money";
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
import { Button, cx, IconButton, Skeleton, Textarea } from "../admin-ui";
import { GateNotice } from "../screens";
import { useToast } from "../toast";
import { useAdminGate } from "../use-admin-gate";
import { COLOR_CLASS, OsProblem } from "./shared";
import { ReviewFocus } from "./week-goals";

// History needed to review recent weeks; older weeks show what's still within it.
const HISTORY_DAYS = 120;
const optional = <T,>(p: Promise<T>): Promise<T | undefined> =>
  p.catch((e) => (e instanceof OsSetupError ? undefined : Promise.reject(e)));

function Card({
  icon: Icon,
  title,
  href,
  children,
  testid,
}: {
  icon: typeof Timer;
  title: string;
  href: string;
  children: React.ReactNode;
  testid?: string;
}) {
  return (
    <section
      className="rounded-xl border border-a-line bg-a-panel p-4 shadow-a"
      aria-label={title}
      data-testid={testid}
    >
      <h2 className="mb-2 flex items-center gap-1.5 text-[13px] font-medium text-a-muted">
        <Icon className="size-3.5" aria-hidden />
        <Link href={href} className="hover:text-a-text">
          {title}
        </Link>
      </h2>
      {children}
    </section>
  );
}

const Big = ({
  children,
  note,
}: {
  children: React.ReactNode;
  note?: React.ReactNode;
}) => (
  <p className="flex flex-wrap items-baseline gap-x-2">
    <span className="text-[24px] leading-tight font-semibold tracking-[-0.02em] tabular-nums">
      {children}
    </span>
    {note && <span className="text-[12.5px] text-a-muted">{note}</span>}
  </p>
);

/** "+3 on last week", "2 fewer than last week", "same as last week". */
function delta(
  now: number,
  before: number,
  fmt: (n: number) => string = String,
) {
  if (now === before) return "same as last week";
  return now > before
    ? `${fmt(now - before)} more than last week`
    : `${fmt(before - now)} less than last week`;
}

export function ReviewScreen() {
  const { screen, error: gateError } = useAdminGate(["ready"]);
  const [today] = useState(todayIso);
  const [monday, setMonday] = useState(() => weekStart(todayIso()));
  const [input, setInput] = useState<WeekInput | null>(null);
  const [notes, setNotes] = useState<Note[] | undefined>(undefined);
  const [error, setError] = useState<unknown>(null);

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
      ]) => {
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

  return (
    <Shell title="Weekly review" crumbs={[{ label: "Plan" }]} wide>
      <header className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-semibold tracking-[-0.02em]">
            Weekly review
          </h1>
          <p className="mt-0.5 text-[13px] text-a-muted">
            Look back at the week, then decide what matters next.
          </p>
        </div>
        <div className="flex items-center gap-1" role="group" aria-label="Week">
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
      </header>
      <OsProblem error={error} />
      {week && prev && (
        <p
          data-testid="week-sentence"
          className="a-fade mb-4 rounded-xl border border-a-line border-l-[3px] border-l-a-accent bg-a-panel px-4 py-3 text-[15px] leading-relaxed font-medium shadow-a"
        >
          {weekSentence(week, prev, thisWeek)}
        </p>
      )}

      {!week || !prev ? (
        <div className="grid gap-4 md:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-36 rounded-xl" />
          ))}
        </div>
      ) : (
        <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
          <div className="grid items-start gap-4 md:grid-cols-2">
            {week.tasks && prev.tasks && (
              <TasksCard
                w={week}
                before={prev.tasks.done.length}
                thisWeek={thisWeek}
              />
            )}
            {week.focus && prev.focus && (
              <FocusCard w={week} before={prev.focus.minutes} today={today} />
            )}
            {week.habits && week.habits.length > 0 && <HabitsCard w={week} />}
            {week.learning && (
              <Card
                icon={Brain}
                title="Learning"
                href="/admin/learning/"
                testid="review-learning"
              >
                <Big
                  note={
                    week.learning.remembered !== null
                      ? `${Math.round(week.learning.remembered * 100)}% remembered`
                      : undefined
                  }
                >
                  {week.learning.reviews} review
                  {week.learning.reviews === 1 ? "" : "s"}
                </Big>
                <p className="mt-1 text-[12.5px] text-a-muted">
                  {week.learning.minutes
                    ? `${duration(week.learning.minutes)} of study logged`
                    : "No study time logged"}
                </p>
              </Card>
            )}
            {week.money && week.money.length > 0 && (
              <Card
                icon={Wallet}
                title="Money"
                href="/admin/money/"
                testid="review-money"
              >
                <table className="w-full text-[13px] tabular-nums">
                  <thead>
                    <tr className="text-left text-[11.5px] text-a-faint">
                      <th className="font-normal">Currency</th>
                      <th className="text-right font-normal">In</th>
                      <th className="text-right font-normal">Out</th>
                      <th className="text-right font-normal">Net</th>
                    </tr>
                  </thead>
                  <tbody>
                    {week.money.map((m) => (
                      <tr key={m.currency}>
                        <td className="py-0.5 text-a-muted">{m.currency}</td>
                        <td className="text-right text-a-ok">
                          {formatMoney(m.income, m.currency)}
                        </td>
                        <td className="text-right">
                          {formatMoney(m.spending, m.currency)}
                        </td>
                        <td
                          className={cx(
                            "text-right font-medium",
                            m.income - m.spending < 0 && "text-a-bad",
                          )}
                        >
                          {formatMoney(m.income - m.spending, m.currency, {
                            signed: true,
                          })}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="mt-1.5 text-[11.5px] text-a-faint">
                  Transfers between your own accounts aren’t counted.
                </p>
              </Card>
            )}
            {week.library && (
              <Card
                icon={BookOpen}
                title="Library"
                href="/admin/library/"
                testid="review-library"
              >
                {week.library.finished.length + week.library.started.length ===
                0 ? (
                  <p className="text-[13px] text-a-muted">
                    Nothing started or finished.
                  </p>
                ) : (
                  <ul className="space-y-0.5 text-[13px]">
                    {week.library.finished.map((s) => (
                      <li key={s.id}>
                        <span className="text-a-ok">Finished</span> {s.title}
                      </li>
                    ))}
                    {week.library.started.map((s) => (
                      <li key={s.id}>
                        <span className="text-a-muted">Started</span> {s.title}
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            )}
            {week.mind &&
              (week.mind.checkins > 0 ||
                week.mind.good > 0 ||
                week.mind.wins.length > 0) && (
                <Card
                  icon={HeartPulse}
                  title="Mind"
                  href="/admin/mind/"
                  testid="review-mind"
                >
                  {week.mind.average !== null ? (
                    <Big
                      note={`average of ${week.mind.checkins} check-in${week.mind.checkins === 1 ? "" : "s"}`}
                    >
                      {MOODS[Math.round(week.mind.average) - 1].label}
                    </Big>
                  ) : (
                    <p className="text-[13px] text-a-muted">
                      No check-ins this week.
                    </p>
                  )}
                  <ul className="mt-1.5 space-y-0.5 text-[12.5px] text-a-muted">
                    {week.mind.feelings.length > 0 && (
                      <li>Often felt: {week.mind.feelings.join(", ")}</li>
                    )}
                    {week.mind.good > 0 && (
                      <li>
                        {week.mind.good} good thing
                        {week.mind.good === 1 ? "" : "s"} noticed
                      </li>
                    )}
                    {week.mind.lettingGo > 0 && (
                      <li>
                        {week.mind.lettingGo} worr
                        {week.mind.lettingGo === 1 ? "y" : "ies"} let go
                      </li>
                    )}
                    {week.mind.wins.map((w) => (
                      <li key={w.id} className="text-a-text">
                        <span className="text-a-ok">Win</span> {w.text}
                      </li>
                    ))}
                  </ul>
                </Card>
              )}
            {week.identities && week.identities.length > 0 && (
              <Card
                icon={Compass}
                title="Who you want to be"
                href="/admin/mind/values/"
                testid="review-identities"
              >
                <ul className="space-y-1 text-[13px]">
                  {week.identities.map(({ identity, habit }) => (
                    <li key={identity.id}>
                      I’m someone who {identity.statement}
                      {habit && (
                        <span
                          className={cx(
                            "ml-1.5 text-[12px] tabular-nums",
                            habit.goal > 0 && habit.done >= habit.goal
                              ? "text-a-ok"
                              : "text-a-muted",
                          )}
                        >
                          {habit.name} {habit.done}/{habit.goal}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
                <p className="mt-1.5 text-[11.5px] text-a-faint">
                  Did this week look like the person you want to be? A line in
                  the reflection is enough.
                </p>
              </Card>
            )}
          </div>

          {notes !== undefined && (
            <div className="space-y-4 xl:sticky xl:top-16">
              <ReviewFocus
                key={`focus-${monday}`}
                monday={monday}
                notes={notes}
                onSaved={(n) =>
                  setNotes((xs) => [
                    n,
                    ...(xs ?? []).filter((x) => x.id !== n.id),
                  ])
                }
                onError={setError}
              />
              <Reflection
                key={monday}
                monday={monday}
                notes={notes}
                onSaved={(n) =>
                  setNotes((xs) => [
                    n,
                    ...(xs ?? []).filter((x) => x.id !== n.id),
                  ])
                }
                onError={setError}
              />
            </div>
          )}
        </div>
      )}
    </Shell>
  );
}

function TasksCard({
  w,
  before,
  thisWeek,
}: {
  w: WeekReview;
  before: number;
  thisWeek: boolean;
}) {
  const t = w.tasks!;
  return (
    <Card
      icon={ListChecks}
      title="Tasks"
      href="/admin/tasks/"
      testid="review-tasks"
    >
      <Big note={delta(t.done.length, before)}>{t.done.length} done</Big>
      <p className="text-[12.5px] text-a-muted">{t.added} added this week</p>
      {t.done.length > 0 && (
        <ul className="mt-2 space-y-0.5 text-[13px]">
          {t.done.slice(0, 8).map((x) => (
            <li key={x.id} className="truncate">
              ✓ {x.title}
            </li>
          ))}
          {t.done.length > 8 && (
            <li className="text-[12px] text-a-muted">
              and {t.done.length - 8} more
            </li>
          )}
        </ul>
      )}
      {thisWeek && t.carried.length > 0 && (
        <div className="mt-3 border-t border-a-line pt-2">
          <p className="text-[12px] font-medium text-a-bad">
            {t.carried.length} still open and due
          </p>
          <ul className="mt-0.5 space-y-0.5 text-[13px] text-a-muted">
            {t.carried.slice(0, 5).map((x) => (
              <li key={x.id} className="truncate">
                {x.title}
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}

function FocusCard({
  w,
  before,
  today,
}: {
  w: WeekReview;
  before: number;
  today: string;
}) {
  const f = w.focus!;
  const max = Math.max(60, ...f.perDay.map((d) => d.minutes));
  return (
    <Card icon={Timer} title="Focus" href="/admin/focus/" testid="review-focus">
      <Big note={delta(f.minutes, before, (n) => duration(n))}>
        {duration(f.minutes)}
      </Big>
      <p className="text-[12.5px] text-a-muted">
        {f.sessions} session{f.sessions === 1 ? "" : "s"}
      </p>
      <ol
        className="mt-3 flex h-20 items-end gap-[2px] border-b border-a-line"
        aria-label="Focus minutes per day"
      >
        {f.perDay.map((d) => {
          const label = new Date(`${d.day}T00:00`).toLocaleDateString("en-GB", {
            weekday: "short",
          });
          return (
            <li
              key={d.day}
              className="group relative flex h-full flex-1 flex-col justify-end"
              aria-label={`${label}: ${duration(d.minutes)}`}
            >
              <span className="pointer-events-none absolute -top-6 left-1/2 z-10 hidden -translate-x-1/2 rounded bg-a-text px-1.5 py-0.5 text-[11px] whitespace-nowrap text-a-panel group-hover:block">
                {label} · {duration(d.minutes)}
              </span>
              <span
                className={cx(
                  "mx-auto w-full max-w-7 rounded-t-[4px] bg-a-accent",
                  d.day > today && "opacity-0",
                )}
                style={{
                  height: d.minutes
                    ? `max(3px, ${(d.minutes / max) * 100}%)`
                    : 0,
                }}
              />
            </li>
          );
        })}
      </ol>
      <ol className="mt-1 flex gap-[2px]" aria-hidden>
        {f.perDay.map((d) => (
          <li
            key={d.day}
            className={cx(
              "flex-1 text-center text-[10.5px]",
              d.day === today ? "font-semibold text-a-text" : "text-a-faint",
            )}
          >
            {new Date(`${d.day}T00:00`).toLocaleDateString("en-GB", {
              weekday: "narrow",
            })}
          </li>
        ))}
      </ol>
    </Card>
  );
}

function HabitsCard({ w }: { w: WeekReview }) {
  return (
    <Card
      icon={Flame}
      title="Habits"
      href="/admin/habits/"
      testid="review-habits"
    >
      <ul className="space-y-2">
        {w.habits!.map(({ habit, done, goal }) => (
          <li
            key={habit.id}
            className="text-[13px]"
            data-review-habit={habit.name}
          >
            <div className="flex items-center gap-2">
              <span
                className={cx(
                  "size-2 shrink-0 rounded-full",
                  COLOR_CLASS[habit.color],
                )}
              />
              <span className="min-w-0 flex-1 truncate">{habit.name}</span>
              <span
                className={cx(
                  "tabular-nums",
                  goal && done >= goal ? "text-a-ok" : "text-a-muted",
                )}
              >
                {done}/{goal}
              </span>
            </div>
            <div
              className="mt-1 ml-4 h-1 overflow-hidden rounded-full bg-a-sunken"
              aria-hidden
            >
              <div
                className="h-full rounded-full bg-a-accent"
                style={{
                  width: `${goal ? Math.min(100, (done / goal) * 100) : 0}%`,
                }}
              />
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}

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
  const [body, setBody] = useState(existing?.body_md ?? REVIEW_TEMPLATE);
  const [busy, setBusy] = useState(false);
  const dirty = body !== (existing?.body_md ?? REVIEW_TEMPLATE);

  const save = async () => {
    setBusy(true);
    try {
      const saved = existing
        ? await updateRow(
            "notes",
            existing.id,
            { body_md: body },
            existing.updated_at,
          )
        : await insertRow("notes", {
            title: reviewTitle(monday),
            folder: REVIEW_FOLDER,
            body_md: body,
            tags: ["review"],
          });
      onSaved(saved);
      toast({
        tone: "ok",
        title: "Review saved",
        body: `In Notes, under ${REVIEW_FOLDER}.`,
      });
    } catch (e) {
      onError(e);
    }
    setBusy(false);
  };

  return (
    <section
      aria-label="Reflection"
      className="rounded-xl border border-a-line bg-a-panel p-4 shadow-a"
    >
      <h2 className="mb-2 flex items-center gap-1.5 text-[13px] font-medium text-a-muted">
        <NotebookPen className="size-3.5" aria-hidden /> Reflection
        {existing && (
          <span className="ml-auto text-[11.5px] font-normal text-a-faint">
            Saved in Notes
          </span>
        )}
      </h2>
      <Textarea
        id="review-body"
        aria-label="Reflection"
        rows={14}
        value={body}
        onChange={(e) => setBody(e.target.value)}
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === "s") {
            e.preventDefault();
            if (dirty) save();
          }
        }}
        className="font-mono text-[12.5px]"
      />
      <div className="mt-2 flex items-center gap-2">
        <Button busy={busy} disabled={!dirty} onClick={save}>
          {existing ? "Save" : "Save review"}
        </Button>
        {dirty && (
          <span className="text-[12px] text-a-muted">
            Unsaved<span className="pointer-coarse:hidden"> · Ctrl+S</span>
          </span>
        )}
      </div>
    </section>
  );
}
