"use client";
// A week's focus goals: tick them off on Today, set the next week's in the
// weekly review. Each week's goals live in one checklist note.
import { Plus, Target, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { todayIso } from "@/lib/os/dates";
import { insertRow, listAll, OsSetupError, updateRow, type Note } from "@/lib/os/db";
import { weekStart } from "@/lib/os/habits";
import { findGoals, formatGoals, goalsNote, MAX_GOALS, nextWeek, parseGoals, setGoalDone, type Goal } from "@/lib/os/week-goals";
import { Button, cx, Input } from "../admin-ui";
import { useCheer } from "./cheer";
import { OsProblem } from "./shared";

/** The goals as ticks. Saving a tick rewrites only that checklist line. */
export function GoalTicks({ note, onSaved, onError }: { note: Note; onSaved: (n: Note) => void; onError: (e: unknown) => void }) {
  const goals = parseGoals(note.body_md);
  const cheer = useCheer();
  const tick = async (i: number) => {
    const done = !goals[i].done;
    const optimistic = { ...note, body_md: setGoalDone(note.body_md, i, done) };
    onSaved(optimistic);
    if (done && goals.filter((g) => !g.done).length === 1) cheer({ title: "Every goal for the week done", body: "That’s the week you planned. Well done." });
    try {
      onSaved(await updateRow("notes", note.id, { body_md: optimistic.body_md }));
    } catch (e) {
      onSaved(note);
      onError(e);
    }
  };
  return (
    <ul className="space-y-1" aria-label="Focus goals">
      {goals.map((g, i) => (
        <li key={i} className="flex items-start gap-2.5 py-1 text-[14px]" data-goal={g.text}>
          <input type="checkbox" checked={g.done} onChange={() => tick(i)} aria-label={g.text} className="mt-0.5 size-4 shrink-0 accent-[var(--a-accent)]" />
          <span className={cx("min-w-0", g.done && "text-a-muted line-through decoration-a-faint")}>{g.text}</span>
        </li>
      ))}
    </ul>
  );
}

/** Three to five lines; saves (or rewrites) that week's note. */
export function GoalEditor({ monday, note, suggest = [], onSaved, onError, onCancel }: { monday: string; note?: Note; suggest?: string[]; onSaved: (n: Note) => void; onError: (e: unknown) => void; onCancel?: () => void }) {
  const start = note ? parseGoals(note.body_md) : suggest.map((text) => ({ text, done: false }));
  const [goals, setGoals] = useState<Goal[]>(() => (start.length >= 3 ? start : [...start, ...Array.from({ length: 3 - start.length }, () => ({ text: "", done: false }))]).slice(0, MAX_GOALS));
  const [busy, setBusy] = useState(false);
  const filled = goals.filter((g) => g.text.trim());

  const save = async () => {
    setBusy(true);
    try {
      const made = goalsNote(monday, goals);
      // Keep anything else written in the note; replace only its checklist.
      const saved = note
        ? await updateRow("notes", note.id, { body_md: [note.body_md.split("\n").filter((l) => !/^\s*[-*]\s+\[( |x|X)\]\s+/.test(l)).join("\n").trim(), formatGoals(goals)].filter(Boolean).join("\n\n") })
        : await insertRow("notes", made);
      onSaved(saved);
    } catch (e) {
      onError(e);
    }
    setBusy(false);
  };

  return (
    <div className="space-y-1.5" data-testid="goal-editor">
      {goals.map((g, i) => (
        <div key={i} className="flex items-center gap-1.5">
          <span className="w-4 shrink-0 text-right text-[12px] text-a-faint tabular-nums">{i + 1}</span>
          <Input value={g.text} maxLength={200} aria-label={`Goal ${i + 1}`} placeholder={["The one that matters most", "Another that would make the week good", "One for you, not for work", "", ""][i]} onChange={(e) => setGoals((xs) => xs.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))} />
          {goals.length > 1 && (
            <button type="button" aria-label={`Remove goal ${i + 1}`} onClick={() => setGoals((xs) => xs.filter((_, j) => j !== i))} className="flex size-7 shrink-0 items-center justify-center rounded text-a-faint hover:bg-a-hover hover:text-a-text">
              <X className="size-3.5" />
            </button>
          )}
        </div>
      ))}
      <div className="flex flex-wrap items-center gap-2 pt-1">
        <Button size="sm" onClick={save} busy={busy} disabled={filled.length === 0}>
          Save goals
        </Button>
        {goals.length < MAX_GOALS && (
          <Button size="sm" variant="ghost" onClick={() => setGoals((xs) => [...xs, { text: "", done: false }])}>
            <Plus className="size-3.5" /> Add one
          </Button>
        )}
        {onCancel && (
          <Button size="sm" variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        )}
        <span className="text-[12px] text-a-faint">Three to five is plenty.</span>
      </div>
    </div>
  );
}

/** On Today: this week's goals to tick, or a nudge to set them. */
export function WeekFocus({ version = 0 }: { version?: number }) {
  const [monday] = useState(() => weekStart(todayIso()));
  const [notes, setNotes] = useState<Note[] | null | undefined>(undefined);
  const [error, setError] = useState<unknown>(null);
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    listAll("notes").then(setNotes, (e) => {
      if (!(e instanceof OsSetupError)) setError(e);
      setNotes(null);
    });
  }, [version]);

  if (notes === undefined || (notes === null && !error)) return null;
  const note = notes ? findGoals(notes, monday) : undefined;
  const goals = note ? parseGoals(note.body_md) : [];
  const put = (n: Note) => setNotes((ns) => (ns ? [...ns.filter((x) => x.id !== n.id), n] : [n]));

  return (
    <section aria-label="This week’s goals" data-testid="week-focus" className="mb-4 a-card p-6">
      <div className="mb-3 flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="a-title">This week’s goals</h2>
          {goals.length > 0 && !editing && (
            <p className="mt-0.5 text-[12.5px] text-a-muted tabular-nums">
              {goals.filter((g) => g.done).length} of {goals.length} done
            </p>
          )}
        </div>
        {goals.length > 0 && !editing && (
          <button type="button" onClick={() => setEditing(true)} className="rounded-full border border-a-line px-3 py-1 text-[12.5px] text-a-muted hover:bg-a-hover hover:text-a-text">
            Edit
          </button>
        )}
      </div>
      <OsProblem error={error} />
      {editing || (!note && notes) ? (
        editing ? (
          <GoalEditor monday={monday} note={note} onSaved={(n) => {
            put(n);
            setEditing(false);
          }} onError={setError} onCancel={() => setEditing(false)} />
        ) : (
          <p className="text-[13px] text-a-muted">
            No goals set for this week.{" "}
            <button type="button" onClick={() => setEditing(true)} className="font-medium text-a-accent hover:underline">
              Pick three things that would make it a good week
            </button>
            , or do it in the{" "}
            <Link href="/admin/review/" className="underline-offset-2 hover:text-a-text hover:underline">
              weekly review
            </Link>
            .
          </p>
        )
      ) : note && goals.length === 0 ? (
        <p className="text-[13px] text-a-muted">The note for this week has no checklist yet.</p>
      ) : note ? (
        <GoalTicks note={note} onSaved={put} onError={setError} />
      ) : null}
    </section>
  );
}

/** In the weekly review: how the reviewed week's goals went, and the next week's to set. */
export function ReviewFocus({ monday, notes, onSaved, onError }: { monday: string; notes: Note[]; onSaved: (n: Note) => void; onError: (e: unknown) => void }) {
  const next = nextWeek(monday);
  const these = findGoals(notes, monday);
  const upcoming = findGoals(notes, next);
  const [editing, setEditing] = useState(!upcoming);
  const theseGoals = these ? parseGoals(these.body_md) : [];
  const carry = theseGoals.filter((g) => !g.done).map((g) => g.text);

  return (
    <section aria-label="Week goals" data-testid="review-week-focus" className="grid gap-6 md:grid-cols-2">
      <div>
        <h3 className="mb-2 flex items-center gap-1.5 a-label">
          <Target className="size-3.5" aria-hidden /> This week’s goals
          {theseGoals.length > 0 && (
            <span className="ml-auto font-normal tracking-normal normal-case tabular-nums">
              {theseGoals.filter((g) => g.done).length} of {theseGoals.length} done
            </span>
          )}
        </h3>
        {these && theseGoals.length ? <GoalTicks note={these} onSaved={onSaved} onError={onError} /> : <p className="text-[13px] text-a-muted">No goals were set for this week.</p>}
      </div>
      <div>
        <h3 className="mb-2 flex items-center gap-1.5 a-label">
          <Target className="size-3.5" aria-hidden /> Next week’s goals
          {upcoming && !editing && (
            <button type="button" onClick={() => setEditing(true)} className="ml-auto font-normal tracking-normal normal-case hover:text-a-text">
              Edit
            </button>
          )}
        </h3>
        {editing ? (
          <>
            {!upcoming && carry.length > 0 && <p className="mb-1.5 text-[12px] text-a-muted">Filled in with what’s still open from this week. Keep it, change it, or start fresh.</p>}
            <GoalEditor
              monday={next}
              note={upcoming}
              suggest={carry}
              onSaved={(n) => {
                onSaved(n);
                setEditing(false);
              }}
              onError={onError}
              onCancel={upcoming ? () => setEditing(false) : undefined}
            />
          </>
        ) : (
          <ul className="space-y-0.5 text-[13px]" data-testid="next-focus">
            {parseGoals(upcoming!.body_md).map((g, i) => (
              <li key={i} className="flex gap-2">
                <span className="w-4 shrink-0 text-right text-a-faint tabular-nums">{i + 1}</span>
                {g.text}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
