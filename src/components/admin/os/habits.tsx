"use client";

import { Archive, Check, Flame, Minus, Plus, Trash2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { allDoneCheer, streakCheer } from "@/lib/os/cheer";
import { addDaysIso, todayIso } from "@/lib/os/dates";
import { COLORS, deleteRow, insertRow, listAll, listHabitLogs, setHabitLog, updateRow, type Color } from "@/lib/os/db";
import { daysOf, dueToday, heatmap, isDone, streak, streakLabel, successRate, thisWeekCount, type Habit, type HabitLog } from "@/lib/os/habits";
import { Shell } from "../admin-shell";
import { Button, cx, Drawer, DrawerActions, DrawerHead, EmptyState, ErrorText, Field, IconButton, Input, Select, Skeleton, useDrawerDirty } from "../admin-ui";
import { GateNotice } from "../screens";
import { useToast } from "../toast";
import { useAdminGate } from "../use-admin-gate";
import { Burst, ProgressRing, useCheer } from "./cheer";
import { COLOR_CLASS, OsProblem } from "./shared";

const HISTORY_DAYS = 400;
const LEVEL_OPACITY = ["", "opacity-30", "opacity-55", "opacity-80", "opacity-100"];
const dayLabel = (day: string, style: "short" | "long" = "short") => {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-GB", style === "short" ? { weekday: "narrow" } : { weekday: "long", day: "numeric", month: "long" });
};
const cadenceLabel = (h: Habit) => (h.cadence === "daily" ? "Every day" : `${h.times_per_week}× a week`);

export function HabitsScreen() {
  const { screen, error: gateError } = useAdminGate(["ready"]);
  const { toast } = useToast();
  const cheer = useCheer();
  const [habits, setHabits] = useState<Habit[] | null>(null);
  const [logs, setLogs] = useState<HabitLog[]>([]);
  const [error, setError] = useState<unknown>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [today, setToday] = useState(todayIso);

  useEffect(() => {
    if (screen !== "ready") return;
    Promise.all([listAll("habits"), listHabitLogs(addDaysIso(todayIso(), -HISTORY_DAYS))]).then(([h, l]) => {
      setHabits(h.sort((a, b) => a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at)));
      setLogs(l);
    }, setError);
  }, [screen]);
  useEffect(() => {
    const id = setInterval(() => setToday(todayIso()), 60_000);
    return () => clearInterval(id);
  }, []);

  /** Optimistic: the tick shows at once, and goes back if the save fails. */
  const setValue = useCallback(async (habit: Habit, day: string, value: number) => {
    let before: HabitLog[] = [];
    setLogs((ls) => {
      before = ls;
      const rest = ls.filter((l) => !(l.habit_id === habit.id && l.day === day));
      return value > 0 ? [...rest, { id: `tmp-${day}`, habit_id: habit.id, day, value, created_at: "", updated_at: "" }] : rest;
    });
    try {
      const saved = await setHabitLog(habit.id, day, value);
      if (saved) setLogs((ls) => ls.map((l) => (l.habit_id === habit.id && l.day === day ? saved : l)));
    } catch (e) {
      setLogs(before);
      setError(e);
    }
  }, []);

  if (screen !== "ready") return <GateNotice screen={screen} error={gateError} />;

  const byHabit = new Map((habits ?? []).map((h) => [h.id, daysOf(h.id, logs)]));
  const doneToday = (habits ?? []).filter((h) => !dueToday(h, byHabit.get(h.id)!, today)).length;
  const open = habits?.find((h) => h.id === openId) ?? null;

  /** Saves a day, and cheers a milestone, a new best, or the last habit of the day. */
  const record = (habit: Habit, day: string, value: number) => {
    const days = byHabit.get(habit.id)!;
    const next = new Map(days);
    if (value > 0) next.set(day, value);
    else next.delete(day);
    const list = habits ?? [];
    const left = (d: (h: Habit) => Map<string, number>) => list.filter((h) => dueToday(h, d(h), today)).length;
    const before = left((h) => byHabit.get(h.id)!);
    const after = left((h) => (h.id === habit.id ? next : byHabit.get(h.id)!));
    if (before > 0 && after === 0) cheer(allDoneCheer(list.length));
    else {
      const s = streak(habit, days, today);
      cheer(streakCheer(habit.name, s, streak(habit, next, today), s.unit));
    }
    setValue(habit, day, value);
  };

  return (
    <Shell title="Habits" crumbs={[{ label: "Plan" }]} wide>
      <div className={"grid items-start gap-6"}>
        <div className="min-w-0">
          <header className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div className="flex items-center gap-3">
              {habits && habits.length > 0 && <ProgressRing done={doneToday} total={habits.length} />}
              <div>
              <h1 className="a-h1">Habits</h1>
              <p className="mt-0.5 text-[13px] text-a-muted" aria-live="polite">
                {dayLabel(today, "long")}
                {habits && habits.length > 0 && (doneToday === habits.length ? " · All done for today" : ` · ${doneToday} of ${habits.length} done`)}
              </p>
              </div>
            </div>
            <Button icon={<Plus className="size-3.5" />} onClick={() => setAdding((a) => !a)}>
              New habit
            </Button>
          </header>
          <OsProblem error={error} />

          {adding && (
            <Drawer label="New habit" onClose={() => setAdding(false)}>
            <DrawerHead title="New habit" onClose={() => setAdding(false)} />
            <div className="p-4">
            <HabitForm
              submitLabel="Create habit"
              onCancel={() => setAdding(false)}
              onSubmit={async (values) => {
                try {
                  const created = await insertRow("habits", { ...values, sort_order: habits?.length ?? 0 } as Partial<Habit> as never);
                  setHabits((hs) => [...(hs ?? []), created as unknown as Habit]);
                  setAdding(false);
                } catch (e) {
                  setError(e);
                }
              }}
            />
            </div>
            </Drawer>
          )}

          {!habits ? (
            <div className="space-y-2">
              <Skeleton className="h-20 rounded-xl" />
              <Skeleton className="h-20 rounded-xl" />
            </div>
          ) : habits.length === 0 && !adding ? (
            <EmptyState
              icon={<Flame className="size-5" />}
              title="No habits yet"
              action={
                <Button variant="secondary" icon={<Plus className="size-3.5" />} onClick={() => setAdding(true)}>
                  Add your first habit
                </Button>
              }
            >
              Something small you want to do every day, or a few times a week.
            </EmptyState>
          ) : (
            <ul className="a-card divide-y divide-a-line overflow-x-auto">
              <WeekHeader today={today} />
              {habits.map((h) => (
                <HabitRow key={h.id} habit={h} days={byHabit.get(h.id)!} today={today} selected={h.id === openId} onOpen={() => setOpenId(h.id === openId ? null : h.id)} onSet={(day, v) => record(h, day, v)} />
              ))}
            </ul>
          )}
        </div>

        {open && (
          <HabitPanel
            key={open.id}
            habit={open}
            days={byHabit.get(open.id)!}
            today={today}
            onClose={() => setOpenId(null)}
            onSaved={(saved) => setHabits((hs) => hs?.map((h) => (h.id === saved.id ? saved : h)) ?? null)}
            onRemoved={(id, how) => {
              setOpenId(null);
              setHabits((hs) => hs?.filter((h) => h.id !== id) ?? null);
              toast({ tone: "ok", title: how === "archived" ? "Habit archived" : "Habit deleted", body: how === "archived" ? "Its history is kept in the database and in backups." : undefined });
            }}
            onError={setError}
          />
        )}
      </div>
    </Shell>
  );
}

function HabitRow({ habit, days, today, selected, onOpen, onSet }: { habit: Habit; days: Map<string, number>; today: string; selected: boolean; onOpen: () => void; onSet: (day: string, value: number) => void }) {
  const value = days.get(today) ?? 0;
  const done = isDone(habit, days, today);
  const s = streak(habit, days, today);
  const finished = !dueToday(habit, days, today);
  const week = Array.from({ length: 7 }, (_, i) => addDaysIso(today, i - 6));
  // Bumped each time today gets done here, to play the burst once.
  const [pop, setPop] = useState(0);
  const color = COLOR_CLASS[habit.color].replace(/^bg-(\S+).*$/, "var(--color-$1)");
  const set = (day: string, v: number) => {
    if (day === today && v >= habit.target && !done) setPop((p) => p + 1);
    onSet(day, v);
  };

  return (
    <li data-habit={habit.name} className={cx(ROW, "py-3", selected && "bg-a-sunken")}>
      <div className="flex items-center justify-center">
      {habit.target === 1 ? (
        <button
          type="button"
          aria-pressed={done}
          aria-label={done ? `Undo “${habit.name}” for today` : `Done “${habit.name}” today`}
          onClick={() => set(today, done ? 0 : 1)}
          className={cx(
            "relative flex size-9 shrink-0 items-center justify-center rounded-full border-2 transition-colors",
            done ? cx(COLOR_CLASS[habit.color], "border-transparent text-zinc-950") : "border-dashed border-a-line-strong text-transparent hover:text-a-faint",
          )}
        >
          <Check key={pop} className={cx("size-4", pop > 0 && done && "a-tick")} strokeWidth={3} />
          {pop > 0 && done && <Burst key={`b${pop}`} color={color} />}
        </button>
      ) : (
        <div className="relative flex shrink-0 items-center gap-1" role="group" aria-label={`${habit.name} today`}>
          {pop > 0 && done && <Burst key={`b${pop}`} color={color} />}
          <IconButton label={`One less ${habit.unit || "time"}`} disabled={value === 0} onClick={() => set(today, value - 1)}>
            <Minus className="size-4" />
          </IconButton>
          <span className={cx("min-w-9 text-center text-[13px] tabular-nums", done && "font-semibold text-a-ok")} aria-live="polite">
            {value}/{habit.target}
          </span>
          <IconButton label={`One more ${habit.unit || "time"}`} onClick={() => set(today, value + 1)}>
            <Plus className="size-4" />
          </IconButton>
        </div>
      )}

      </div>

      <button type="button" onClick={onOpen} aria-expanded={selected} className="min-w-0 text-left">
        <span className={cx("flex items-center gap-2 text-[14.5px] font-medium", finished && !done && "text-a-muted")}>
          <span className={cx("size-2 shrink-0 rounded-full", COLOR_CLASS[habit.color])} aria-hidden />
          <span className="truncate">{habit.name}</span>
        </span>
        <span className="mt-0.5 block truncate text-[12px] text-a-muted">
          {cadenceLabel(habit)}
          {habit.target > 1 && ` · ${habit.target} ${habit.unit}`.trimEnd()}
          {habit.cadence === "weekly" && ` · ${thisWeekCount(habit, days, today)} of ${habit.times_per_week} this week`}
        </span>
      </button>

      <ol className="contents" aria-label="Last 7 days">
        {week.map((day) => {
          const on = isDone(habit, days, day);
          const partial = !on && (days.get(day) ?? 0) > 0;
          return (
            <li key={day} className="flex justify-center">
              <button
                type="button"
                aria-pressed={on}
                aria-label={`${habit.name} on ${dayLabel(day, "long")}${on ? ", done" : ""}`}
                title={dayLabel(day, "long")}
                onClick={() => set(day, on ? 0 : habit.target)}
                className={cx(
                  "flex size-7 items-center justify-center rounded-md text-[10px] font-semibold text-transparent transition-colors",
                  on ? COLOR_CLASS[habit.color] : partial ? cx(COLOR_CLASS[habit.color], "opacity-40") : day === today
                      ? "border border-a-accent bg-a-accent-soft hover:bg-a-accent-soft/70" // today, marked inside the box
                      : "border border-a-line-strong hover:bg-a-hover",
                )}
              >
                {dayLabel(day)}
              </button>
            </li>
          );
        })}
      </ol>

      <span className={cx("inline-flex items-center justify-end gap-1 text-[12.5px] font-medium tabular-nums", s.current > 0 ? "text-a-text" : "text-a-faint")} title={`Best: ${s.best} ${s.unit}s`}>
        <Flame className={cx("size-3.5", s.current > 0 ? "text-orange-500" : "")} />
        {streakLabel(s)}
      </span>
    </li>
  );
}

// One grid for the header and every row, so the seven days line up as columns.
// The name gets room first: on a phone, today's button and the name show, and the week scrolls in.
const ROW = "grid min-w-[700px] grid-cols-[104px_minmax(190px,1fr)_repeat(7,40px)_84px] items-center gap-x-1 px-4";

/** The days across the top of the habit list, today marked. */
function WeekHeader({ today }: { today: string }) {
  const week = Array.from({ length: 7 }, (_, i) => addDaysIso(today, i - 6));
  return (
    <li className={cx(ROW, "py-2 text-[11px] text-a-muted")} aria-hidden>
      <span>Today</span>
      <span>Habit</span>
      {week.map((d) => (
        <span key={d} className={cx("text-center tabular-nums", d === today && "font-semibold text-a-accent")}>
          {dayLabel(d)} {Number(d.slice(8))}
        </span>
      ))}
      <span className="text-right">Streak</span>
    </li>
  );
}

type FormValues = Pick<Habit, "name" | "color" | "cadence" | "times_per_week" | "target" | "unit">;

function HabitForm({ initial, submitLabel, onSubmit, onCancel }: { initial?: FormValues; submitLabel: string; onSubmit: (v: FormValues) => Promise<void>; onCancel?: () => void }) {
  const [start] = useState<FormValues>(() => {
    const x = initial ?? { name: "", color: "green", cadence: "daily", times_per_week: 3, target: 1, unit: "" };
    return { name: x.name, color: x.color, cadence: x.cadence, times_per_week: x.times_per_week, target: x.target, unit: x.unit };
  });
  const [v, setV] = useState<FormValues>(start);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const dirty = (Object.keys(start) as (keyof FormValues)[]).some((k) => v[k] !== start[k]);
  useDrawerDirty(dirty && !busy);
  const set = (patch: Partial<FormValues>) => {
    setProblem(null);
    setV((x) => ({ ...x, ...patch }));
  };
  return (
    <form
      className="space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!v.name.trim()) return setProblem("Give the habit a name first.");
        setBusy(true);
        await onSubmit({ ...v, name: v.name.trim(), unit: v.target > 1 ? v.unit.trim() : "" });
        setBusy(false);
      }}
    >
      <Field id={initial ? "habit-edit-name" : "habit-name"} label="Habit">
        <Input id={initial ? "habit-edit-name" : "habit-name"} autoFocus={!initial} value={v.name} placeholder="Read 20 pages" maxLength={80} onChange={(e) => set({ name: e.target.value })} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field id="habit-cadence" label="How often">
          <Select id="habit-cadence" value={v.cadence} onChange={(e) => set({ cadence: e.target.value as Habit["cadence"] })}>
            <option value="daily">Every day</option>
            <option value="weekly">Some days a week</option>
          </Select>
        </Field>
        {v.cadence === "weekly" ? (
          <Field id="habit-tpw" label="Days a week">
            <Input id="habit-tpw" type="number" min={1} max={7} value={v.times_per_week} onChange={(e) => set({ times_per_week: Math.min(7, Math.max(1, Number(e.target.value) || 1)) })} />
          </Field>
        ) : (
          <span />
        )}
        <Field id="habit-target" label="Each day counts at" hint="1 for a simple yes/no.">
          <Input id="habit-target" type="number" min={1} max={1000} value={v.target} onChange={(e) => set({ target: Math.min(1000, Math.max(1, Number(e.target.value) || 1)) })} />
        </Field>
        <Field id="habit-unit" label="Unit">
          <Input id="habit-unit" value={v.unit} disabled={v.target === 1} placeholder={v.target === 1 ? "—" : "glasses"} maxLength={20} onChange={(e) => set({ unit: e.target.value })} />
        </Field>
      </div>
      <div role="radiogroup" aria-label="Colour" className="flex flex-wrap gap-1.5">
        {COLORS.map((c) => (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={v.color === c}
            aria-label={c}
            onClick={() => set({ color: c as Color })}
            className={cx("size-6 rounded-full ring-offset-2 ring-offset-a-panel aria-checked:ring-2 aria-checked:ring-a-text", COLOR_CLASS[c])}
          />
        ))}
      </div>
      {problem && <ErrorText>{problem}</ErrorText>}
      <DrawerActions dirty={dirty && !!initial}>
        <Button type="submit" busy={busy}>
          {submitLabel}
        </Button>
        {onCancel && (
          <Button type="button" variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        )}
      </DrawerActions>
    </form>
  );
}

function HabitPanel({
  habit,
  days,
  today,
  onClose,
  onSaved,
  onRemoved,
  onError,
}: {
  habit: Habit;
  days: Map<string, number>;
  today: string;
  onClose: () => void;
  onSaved: (h: Habit) => void;
  onRemoved: (id: string, how: "archived" | "deleted") => void;
  onError: (e: unknown) => void;
}) {
  const [confirm, setConfirm] = useState(false);
  const s = streak(habit, days, today);
  const rate = successRate(habit, days, today);
  const cols = useMemo(() => heatmap(habit, days, today, 26), [habit, days, today]);
  const total = [...days.values()].filter((v) => v >= habit.target).length;

  return (
    <Drawer label={`${habit.name} details`} onClose={onClose}>
      <DrawerHead
        title={
          <span className="flex items-center gap-2">
            <span className={cx("size-2.5 shrink-0 rounded-full", COLOR_CLASS[habit.color])} />
            <span className="truncate">{habit.name}</span>
          </span>
        }
        closeLabel="Close details"
        onClose={onClose}
      />
      <div className="space-y-5 p-4">
        <dl className="grid grid-cols-3 gap-2 text-center">
          {[
            ["Current", streakLabel(s)],
            ["Best", streakLabel({ ...s, current: s.best })],
            [habit.cadence === "daily" ? "Last 30 days" : "Last 8 weeks", `${Math.round(rate * 100)}%`],
          ].map(([label, value]) => (
            <div key={label} className="rounded-lg bg-a-sunken px-2 py-2.5">
              <dt className="text-[11.5px] text-a-muted">{label}</dt>
              <dd className="mt-0.5 text-[16px] font-semibold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>

        <figure>
          <figcaption className="mb-2 flex justify-between text-[12px] text-a-muted">
            <span>Last 6 months</span>
            <span>{total} days done</span>
          </figcaption>
          <div className="flex gap-[3px]" role="img" aria-label={`${habit.name}: ${total} days done in the last six months`} data-testid="heatmap">
            {cols.map((col) => (
              <div key={col[0].day} className="flex flex-col gap-[3px]">
                {col.map((c) => (
                  <span
                    key={c.day}
                    title={c.future ? undefined : `${dayLabel(c.day, "long")}: ${c.value ? `${c.value}${habit.target > 1 ? ` ${habit.unit}` : ""}` : "not done"}`}
                    data-level={c.level}
                    className={cx("size-[11px] rounded-[3px]", c.future ? "bg-transparent" : c.level === 0 ? "bg-a-sunken" : cx(COLOR_CLASS[habit.color], LEVEL_OPACITY[c.level]))}
                  />
                ))}
              </div>
            ))}
          </div>
        </figure>

        <div className="border-t border-a-line pt-4">
          <HabitForm
            key={habit.updated_at}
            initial={habit}
            submitLabel="Save changes"
            onSubmit={async (values) => {
              try {
                onSaved((await updateRow("habits", habit.id, values as never)) as unknown as Habit);
              } catch (e) {
                onError(e);
              }
            }}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-a-line pt-3">
          <Button
            variant="secondary"
            size="sm"
            icon={<Archive className="size-3.5" />}
            onClick={async () => {
              try {
                await updateRow("habits", habit.id, { archived_at: new Date().toISOString() } as never);
                onRemoved(habit.id, "archived");
              } catch (e) {
                onError(e);
              }
            }}
          >
            Archive
          </Button>
          {confirm ? (
            <>
              <Button
                variant="danger"
                size="sm"
                onClick={async () => {
                  try {
                    await deleteRow("habits", habit.id);
                    onRemoved(habit.id, "deleted");
                  } catch (e) {
                    onError(e);
                  }
                }}
              >
                Delete with history
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setConfirm(false)}>
                Keep
              </Button>
            </>
          ) : (
            <Button variant="ghost" size="sm" icon={<Trash2 className="size-3.5" />} onClick={() => setConfirm(true)}>
              Delete…
            </Button>
          )}
        </div>
      </div>
    </Drawer>
  );
}
