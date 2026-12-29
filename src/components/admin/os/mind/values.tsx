"use client";

import { Compass, Plus, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { addDaysIso } from "@/lib/os/dates";
import { deleteRow, insertRow, listAll, listHabitLogs, OsSetupError } from "@/lib/os/db";
import type { Habit, HabitLog } from "@/lib/os/habits";
import { dayKey } from "@/lib/os/mind";
import { STARTER_VALUES, type Identity, type LifeValue } from "@/lib/os/self";
import { weekReview } from "@/lib/os/weekly";
import { Button, Card, cx, Field, IconButton, Input, Select, Skeleton, Textarea } from "../../admin-ui";
import { OsProblem } from "../shared";
import { MindPage } from "./shared";

export function ValuesScreen() {
  return (
    <MindPage title="Best version" description="Not a perfect you: the person you want to be on an ordinary day. Name what matters to you, then who you are when you live by it, and tie it to a habit if you like.">
      {() => <Values />}
    </MindPage>
  );
}

const optional = <T,>(p: Promise<T>): Promise<T | undefined> => p.catch((e) => (e instanceof OsSetupError ? undefined : Promise.reject(e)));

function Values() {
  const [values, setValues] = useState<LifeValue[] | null>(null);
  const [identities, setIdentities] = useState<Identity[]>([]);
  const [habits, setHabits] = useState<{ habits: Habit[]; logs: HabitLog[] } | undefined>(undefined);
  const [error, setError] = useState<unknown>(null);
  const [today] = useState(() => dayKey(new Date()));

  useEffect(() => {
    let live = true;
    Promise.all([listAll("life_values"), listAll("identities"), optional(listAll("habits")), optional(listHabitLogs(addDaysIso(today, -8)))]).then(([v, i, h, l]) => {
      if (!live) return;
      setValues(v.sort((a, b) => a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at)));
      setIdentities(i.sort((a, b) => a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at)));
      setHabits(h && l ? { habits: h, logs: l } : undefined);
    }, (e) => live && setError(e));
    return () => {
      live = false;
    };
  }, [today]);

  const rows = useMemo(() => weekReview({ habits, self: { identities, values: values ?? [] } }, today, today).identities ?? [], [habits, identities, values, today]);

  if (values === null) return error ? <OsProblem error={error} /> : <Skeleton className="h-60" />;

  const addValue = async (name: string, why = "") => {
    try {
      const v = (await insertRow("life_values", { name, why, sort_order: values.length })) as LifeValue;
      setValues((xs) => [...(xs ?? []), v]);
      return true;
    } catch (e) {
      setError(e);
      return false;
    }
  };

  return (
    <div className="space-y-4">
      <OsProblem error={error} />
      <Card title="What matters to you" description="A few values, in your own words. Two to five is plenty.">
        {values.length > 0 && (
          <ul className="mb-4 grid gap-2 sm:grid-cols-2" data-testid="values">
            {values.map((v) => (
              <li key={v.id} className="flex items-start gap-2 rounded-lg border border-a-line px-3 py-2">
                <Compass className="mt-0.5 size-4 shrink-0 text-a-accent" aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="text-[13.5px] font-medium">{v.name}</p>
                  {v.why && <p className="text-[12.5px] text-a-muted">{v.why}</p>}
                </div>
                <IconButton
                  label={`Remove ${v.name}`}
                  onClick={async () => {
                    setValues((xs) => xs?.filter((x) => x.id !== v.id) ?? null);
                    setIdentities((xs) => xs.map((i) => (i.value_id === v.id ? { ...i, value_id: null } : i)));
                    try {
                      await deleteRow("life_values", v.id);
                    } catch (e) {
                      setValues((xs) => [...(xs ?? []), v]);
                      setError(e);
                    }
                  }}
                >
                  <Trash2 className="size-3.5" />
                </IconButton>
              </li>
            ))}
          </ul>
        )}
        <AddValue onAdd={addValue} />
        {values.length < 5 && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[12px] text-a-muted">
            <span>Ideas:</span>
            {STARTER_VALUES.filter((s) => !values.some((v) => v.name.toLowerCase() === s.toLowerCase())).map((s) => (
              <button key={s} type="button" onClick={() => addValue(s)} className="h-7 rounded-full border border-a-line px-2.5 text-[12px] hover:bg-a-hover pointer-coarse:h-9">
                + {s}
              </button>
            ))}
          </div>
        )}
      </Card>

      <Card title="Who you want to be" description="“I’m someone who…” Small, concrete and true on a good day. The Weekly review asks how your week matched.">
        {rows.length > 0 && (
          <ul className="mb-4 space-y-2" data-testid="identities">
            {rows.map(({ identity, value, habit }) => (
              <li key={identity.id} className="flex items-center gap-3 rounded-lg border border-a-line px-3 py-2">
                <div className="min-w-0 flex-1">
                  <p className="text-[14px]">
                    <span className="text-a-muted">I’m someone who </span>
                    {identity.statement}
                  </p>
                  <p className="text-[12px] text-a-muted">
                    {value && <span className="mr-2 rounded bg-a-accent-soft px-1.5 py-0.5 text-a-accent">{value}</span>}
                    {habit && (
                      <span className={cx(habit.done >= habit.goal && habit.goal > 0 && "text-a-ok")}>
                        {habit.name}: {habit.done}/{habit.goal} this week
                      </span>
                    )}
                  </p>
                </div>
                <IconButton
                  label="Delete"
                  onClick={async () => {
                    setIdentities((xs) => xs.filter((x) => x.id !== identity.id));
                    try {
                      await deleteRow("identities", identity.id);
                    } catch (e) {
                      setIdentities((xs) => [...xs, identity]);
                      setError(e);
                    }
                  }}
                >
                  <Trash2 className="size-3.5" />
                </IconButton>
              </li>
            ))}
          </ul>
        )}
        <AddIdentity
          values={values}
          habits={habits?.habits ?? []}
          onAdd={async (row) => {
            try {
              const i = (await insertRow("identities", { ...row, sort_order: identities.length })) as Identity;
              setIdentities((xs) => [...xs, i]);
              return true;
            } catch (e) {
              setError(e);
              return false;
            }
          }}
        />
      </Card>
    </div>
  );
}

function AddValue({ onAdd }: { onAdd: (name: string, why: string) => Promise<boolean> }) {
  const [name, setName] = useState("");
  const [why, setWhy] = useState("");
  return (
    <form
      className="grid gap-2 sm:grid-cols-[12rem_1fr_auto] sm:items-end"
      aria-label="Add a value"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!name.trim()) return;
        if (await onAdd(name.trim(), why.trim())) {
          setName("");
          setWhy("");
        }
      }}
    >
      <Field id="v-name" label="A value">
        <Input id="v-name" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="Kindness" />
      </Field>
      <Field id="v-why" label="Why it matters to you" aside="Optional">
        <Textarea id="v-why" rows={1} maxLength={1000} value={why} onChange={(e) => setWhy(e.target.value)} />
      </Field>
      <Button type="submit" variant="secondary" disabled={!name.trim()} reason="Name the value first" icon={<Plus className="size-3.5" />}>
        Add
      </Button>
    </form>
  );
}

function AddIdentity({ values, habits, onAdd }: { values: LifeValue[]; habits: Habit[]; onAdd: (row: Pick<Identity, "statement" | "value_id" | "habit_id">) => Promise<boolean> }) {
  const [statement, setStatement] = useState("");
  const [valueId, setValueId] = useState("");
  const [habitId, setHabitId] = useState("");
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      aria-label="Add who you want to be"
      onSubmit={async (e) => {
        e.preventDefault();
        const s = statement.trim().replace(/^i'?’?m someone who\s+/i, "");
        if (!s) return;
        if (await onAdd({ statement: s, value_id: valueId || null, habit_id: habitId || null })) {
          setStatement("");
          setHabitId("");
        }
      }}
    >
      <div className="min-w-56 flex-1">
        <Field id="i-statement" label="I’m someone who…">
          <Input id="i-statement" value={statement} maxLength={200} onChange={(e) => setStatement(e.target.value)} placeholder="keeps promises to myself" />
        </Field>
      </div>
      {values.length > 0 && (
        <Field id="i-value" label="Value">
          <Select id="i-value" value={valueId} onChange={(e) => setValueId(e.target.value)} className="w-36">
            <option value="">None</option>
            {values.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name}
              </option>
            ))}
          </Select>
        </Field>
      )}
      {habits.length > 0 && (
        <Field id="i-habit" label="Shown by the habit">
          <Select id="i-habit" value={habitId} onChange={(e) => setHabitId(e.target.value)} className="w-40">
            <option value="">None</option>
            {habits.map((h) => (
              <option key={h.id} value={h.id}>
                {h.name}
              </option>
            ))}
          </Select>
        </Field>
      )}
      <Button type="submit" variant="secondary" disabled={!statement.trim()} reason="Write the statement first" icon={<Plus className="size-3.5" />}>
        Add
      </Button>
    </form>
  );
}
