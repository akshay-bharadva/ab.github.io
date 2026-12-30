"use client";

import { CalendarDays, ChevronLeft, ChevronRight, MapPin, Plus, Repeat, SquareCheckBig, Trash2 } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  expand,
  formatRule,
  hhmm,
  layoutDay,
  monthGrid,
  onDay,
  parseRule,
  ruleLabel,
  toTimestamp,
  WEEKDAYS,
  weekdayOf,
  weekDays,
  type CalEvent,
  type Calendar,
  type EventException,
  type Freq,
  type Occurrence,
  type Rule,
  type Weekday,
} from "@/lib/os/calendar";
import { addDaysIso, daysBetween, isoDay, todayIso } from "@/lib/os/dates";
import { COLORS, deleteRow, insertRow, listAll, listRows, updateRow, type Color, type Task } from "@/lib/os/db";
import { isOpen } from "@/lib/os/tasks";
import { Shell } from "../admin-shell";
import { Button, cx, Drawer, DrawerActions, DrawerHead, ErrorText, Field, IconButton, Input, Select, Skeleton, Textarea, Toggle } from "../admin-ui";
import { GateNotice } from "../screens";
import { useToast } from "../toast";
import { useAdminGate } from "../use-admin-gate";
import { COLOR_CLASS, OsProblem } from "./shared";

type View = "week" | "month" | "agenda";
const HOUR_PX = 48;
const AGENDA_DAYS = 42;

const asDate = (day: string) => {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const fmt = (day: string, o: Intl.DateTimeFormatOptions) => asDate(day).toLocaleDateString("en-GB", o);
const isTyping = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName));

/** What the side panel is editing: a new event (with defaults) or an occurrence of an existing one. */
type Selection = { kind: "new"; day: string; time: string | null } | { kind: "edit"; occ: Occurrence };

export function CalendarScreen() {
  const { screen, error: gateError } = useAdminGate(["ready"]);
  const { toast } = useToast();
  const [calendars, setCalendars] = useState<Calendar[] | null>(null);
  const [events, setEvents] = useState<CalEvent[]>([]);
  const [skips, setSkips] = useState<EventException[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [showTasks, setShowTasks] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [view, setView] = useState<View>("week");
  const [anchor, setAnchor] = useState(todayIso);
  const [today, setToday] = useState(todayIso);
  const [selection, setSelection] = useState<Selection | null>(null);

  useEffect(() => {
    if (screen !== "ready") return;
    Promise.all([listAll("calendars"), listRows("events"), listRows("event_exceptions"), listAll("tasks")]).then(([c, e, x, t]) => {
      // Seven columns don't fit a phone: open on the agenda there.
      if (window.matchMedia("(max-width: 639px)").matches) setView((v) => (v === "week" ? "agenda" : v));
      setCalendars(c.sort((a, b) => a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at)));
      setEvents(e);
      setSkips(x);
      setTasks(t.filter((task) => isOpen(task) && task.due_on));
    }, setError);
  }, [screen]);
  useEffect(() => {
    const id = setInterval(() => setToday(todayIso()), 60_000);
    return () => clearInterval(id);
  }, []);

  const step = useCallback(
    (dir: -1 | 1) =>
      setAnchor((a) => {
        if (view === "week") return addDaysIso(a, 7 * dir);
        if (view === "agenda") return addDaysIso(a, AGENDA_DAYS * dir);
        const d = asDate(a);
        return isoDay(new Date(d.getFullYear(), d.getMonth() + dir, 1));
      }),
    [view],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target)) return;
      const k = e.key.toLowerCase();
      if (k === "t") setAnchor(todayIso());
      else if (k === "w") setView("week");
      else if (k === "m") setView("month");
      else if (k === "a") setView("agenda");
      else if (k === "n") setSelection({ kind: "new", day: todayIso(), time: null });
      else if (e.key === "ArrowLeft") step(-1);
      else if (e.key === "ArrowRight") step(1);
      else if (e.key === "Escape") setSelection(null);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [step]);

  const visible = useMemo(() => new Set((calendars ?? []).filter((c) => c.visible).map((c) => c.id)), [calendars]);
  const range = useMemo((): [string, string] => {
    if (view === "week") return [weekDays(anchor)[0], weekDays(anchor)[6]];
    if (view === "agenda") return [anchor, addDaysIso(anchor, AGENDA_DAYS - 1)];
    const g = monthGrid(anchor);
    return [g[0][0], g[5][6]];
  }, [view, anchor]);
  const occurrences = useMemo(() => expand(events.filter((e) => visible.has(e.calendar_id)), skips, ...range), [events, skips, visible, range]);
  const dueTasks = showTasks ? tasks : [];
  const colorOf = useCallback((o: Occurrence) => calendars?.find((c) => c.id === o.event.calendar_id)?.color ?? "gray", [calendars]);

  if (screen !== "ready") return <GateNotice screen={screen} error={gateError} />;

  const title =
    view === "month"
      ? fmt(anchor, { month: "long", year: "numeric" })
      : `${fmt(range[0], { day: "numeric", month: "short" })} – ${fmt(range[1], { day: "numeric", month: "short", year: "numeric" })}`;

  const ensureCalendar = async (): Promise<Calendar> => {
    if (calendars?.length) return calendars.find((c) => c.visible) ?? calendars[0];
    const created = (await insertRow("calendars", { name: "Personal", color: "blue" })) as Calendar;
    setCalendars([created]);
    return created;
  };

  const open = (s: Selection) => setSelection(s);
  const panelKey = selection ? (selection.kind === "new" ? `new:${selection.day}:${selection.time}` : selection.occ.key) : "";

  return (
    <Shell title="Calendar" crumbs={[{ label: "Plan" }]} wide>
      <div className={"grid grid-cols-[minmax(0,1fr)] items-start gap-5 lg:grid-cols-[200px_minmax(0,1fr)]"}>
        <CalendarSidebar
          calendars={calendars}
          showTasks={showTasks}
          taskCount={tasks.length}
          onShowTasks={setShowTasks}
          onChange={(c) => setCalendars((cs) => cs?.map((x) => (x.id === c.id ? c : x)) ?? null)}
          onAdd={(c) => setCalendars((cs) => [...(cs ?? []), c])}
          onRemoved={(id) => {
            setCalendars((cs) => cs?.filter((c) => c.id !== id) ?? null);
            setEvents((es) => es.filter((e) => e.calendar_id !== id));
            setSelection(null);
            toast({ tone: "ok", title: "Calendar deleted, with its events" });
          }}
          onError={setError}
        />

        <div className="min-w-0">
          <header className="mb-3 flex flex-wrap items-center gap-2">
            <h1 className="a-h2 mr-auto" aria-live="polite">
              {title}
            </h1>
            <Button variant="secondary" size="sm" onClick={() => setAnchor(todayIso())} title="Today (T)">
              Today
            </Button>
            <div className="flex">
              <IconButton label="Previous" onClick={() => step(-1)}>
                <ChevronLeft className="size-4" />
              </IconButton>
              <IconButton label="Next" onClick={() => step(1)}>
                <ChevronRight className="size-4" />
              </IconButton>
            </div>
            <div role="tablist" aria-label="Calendar view" className="flex rounded-lg border border-a-line bg-a-sunken p-0.5">
              {(["week", "month", "agenda"] as View[]).map((v) => (
                <button
                  key={v}
                  role="tab"
                  type="button"
                  aria-selected={view === v}
                  onClick={() => setView(v)}
                  className="rounded-md px-2.5 py-1 text-[12.5px] font-medium capitalize text-a-muted aria-selected:bg-a-panel aria-selected:text-a-text aria-selected:shadow-a"
                >
                  {v}
                </button>
              ))}
            </div>
            <Button size="sm" icon={<Plus className="size-3.5" />} onClick={() => open({ kind: "new", day: view === "month" || anchor !== today ? anchor : today, time: null })}>
              New event
            </Button>
          </header>
          <OsProblem error={error} />

          {!calendars ? (
            <Skeleton className="h-[480px] rounded-xl" />
          ) : view === "week" ? (
            <WeekView days={weekDays(anchor)} today={today} occ={occurrences} tasks={dueTasks} colorOf={colorOf} selectedKey={selection?.kind === "edit" ? selection.occ.key : null} onPick={open} />
          ) : view === "month" ? (
            <MonthView
              anchor={anchor}
              today={today}
              occ={occurrences}
              tasks={dueTasks}
              colorOf={colorOf}
              onPick={open}
              onDay={(d) => {
                setAnchor(d);
                setView("week");
              }}
            />
          ) : (
            <AgendaView from={range[0]} to={range[1]} today={today} occ={occurrences} tasks={dueTasks} colorOf={colorOf} onPick={open} />
          )}
          <p className="mt-2 text-[11.5px] text-a-faint">
            Keys: T today · ← → move · W M A views · N new event · Esc closes
          </p>
        </div>

        {selection && calendars && (
          <EventPanel
            key={panelKey}
            selection={selection}
            calendars={calendars}
            onClose={() => setSelection(null)}
            onSave={async (values, existing) => {
              try {
                if (existing) {
                  const saved = (await updateRow("events", existing.id, values, existing.updated_at)) as CalEvent;
                  setEvents((es) => es.map((e) => (e.id === saved.id ? saved : e)));
                } else {
                  const calendar_id = values.calendar_id || (await ensureCalendar()).id;
                  const created = (await insertRow("events", { ...values, calendar_id })) as CalEvent;
                  setEvents((es) => [...es, created]);
                  const startDay = created.start_on ?? isoDay(new Date(created.starts_at!));
                  if (startDay < range[0] || startDay > range[1]) setAnchor(startDay);
                }
                setSelection(null);
                toast({ tone: "ok", title: existing ? "Event saved" : "Event added" });
              } catch (e) {
                setError(e);
              }
            }}
            onSkip={async (occ) => {
              try {
                const skip = (await insertRow("event_exceptions", { event_id: occ.event.id, occurrence_on: occ.startDay })) as EventException;
                setSkips((xs) => [...xs, skip]);
                setSelection(null);
                toast({ tone: "ok", title: "This occurrence was removed", body: "The rest of the series is unchanged." });
              } catch (e) {
                setError(e);
              }
            }}
            onDelete={async (ev) => {
              try {
                await deleteRow("events", ev.id);
                setEvents((es) => es.filter((e) => e.id !== ev.id));
                setSkips((xs) => xs.filter((x) => x.event_id !== ev.id));
                setSelection(null);
                toast({ tone: "ok", title: ev.rrule ? "Series deleted" : "Event deleted" });
              } catch (e) {
                setError(e);
              }
            }}
          />
        )}
      </div>
    </Shell>
  );
}

// ── Sidebar ──────────────────────────────────────────────────────────────

function CalendarSidebar({
  calendars,
  showTasks,
  taskCount,
  onShowTasks,
  onChange,
  onAdd,
  onRemoved,
  onError,
}: {
  calendars: Calendar[] | null;
  showTasks: boolean;
  taskCount: number;
  onShowTasks: (v: boolean) => void;
  onChange: (c: Calendar) => void;
  onAdd: (c: Calendar) => void;
  onRemoved: (id: string) => void;
  onError: (e: unknown) => void;
}) {
  const [name, setName] = useState("");
  const [confirm, setConfirm] = useState<string | null>(null);
  const nextColor = COLORS[((calendars?.length ?? 0) * 3 + 6) % COLORS.length] as Color;

  return (
    <aside aria-label="Calendars" className="order-last space-y-4 text-[13px] lg:order-none">
      <div>
        <p className="mb-1.5 px-1 text-[11px] font-semibold tracking-wide text-a-faint uppercase">Calendars</p>
        {!calendars ? (
          <Skeleton className="h-16" />
        ) : (
          <ul className="space-y-0.5">
            {calendars.length === 0 && <li className="px-1 text-[12px] text-a-muted">Your first event creates a “Personal” calendar.</li>}
            {calendars.map((c) => (
              <li key={c.id} className="group flex items-center gap-2 rounded-md px-1 py-1 hover:bg-a-hover" data-calendar={c.name}>
                <input
                  type="checkbox"
                  id={`cal-${c.id}`}
                  checked={c.visible}
                  onChange={async (e) => {
                    const visible = e.target.checked;
                    onChange({ ...c, visible });
                    try {
                      onChange((await updateRow("calendars", c.id, { visible })) as Calendar);
                    } catch (err) {
                      onChange(c);
                      onError(err);
                    }
                  }}
                  className="sr-only"
                />
                <label htmlFor={`cal-${c.id}`} className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
                  <span className={cx("flex size-3.5 shrink-0 items-center justify-center rounded-[4px] border-2", c.visible ? cx(COLOR_CLASS[c.color], "border-transparent") : "border-a-line-strong")} />
                  <span className={cx("truncate", !c.visible && "text-a-muted")}>{c.name}</span>
                </label>
                {confirm === c.id ? (
                  <button
                    type="button"
                    className="text-[11.5px] font-medium text-a-bad"
                    onClick={async () => {
                      try {
                        await deleteRow("calendars", c.id);
                        onRemoved(c.id);
                      } catch (err) {
                        onError(err);
                      }
                    }}
                  >
                    Delete all
                  </button>
                ) : (
                  <button type="button" aria-label={`Delete calendar ${c.name}`} onClick={() => setConfirm(c.id)} className="text-a-faint opacity-0 group-hover:opacity-100 focus-visible:opacity-100 hover:text-a-bad pointer-coarse:opacity-100">
                    <Trash2 className="size-3.5" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        <form
          className="mt-1.5 flex gap-1"
          onSubmit={async (e) => {
            e.preventDefault();
            const n = name.trim();
            if (!n) return;
            try {
              onAdd((await insertRow("calendars", { name: n, color: nextColor, sort_order: calendars?.length ?? 0 })) as Calendar);
              setName("");
            } catch (err) {
              onError(err);
            }
          }}
        >
          <Input id="new-calendar" aria-label="New calendar name" placeholder="New calendar" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} className="h-7 text-[12.5px]" />
          <IconButton label="Add calendar" type="submit" disabled={!name.trim()} reason="Type a name first">
            <Plus className="size-4" />
          </IconButton>
        </form>
      </div>
      <div className="border-t border-a-line pt-3">
        <label className="flex cursor-pointer items-center gap-2 px-1">
          <input type="checkbox" checked={showTasks} onChange={(e) => onShowTasks(e.target.checked)} className="accent-[var(--a-accent)]" />
          <span>Tasks with a due date</span>
          <span className="ml-auto text-[11.5px] text-a-faint tabular-nums">{taskCount}</span>
        </label>
      </div>
    </aside>
  );
}

// ── Pieces shared by the views ───────────────────────────────────────────

function Chip({ occ, color, onClick, compact }: { occ: Occurrence; color: string; onClick: () => void; compact?: boolean }) {
  const time = !occ.allDay && occ.start ? hhmm(occ.start) : null;
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      data-event={occ.event.title}
      className={cx(
        "flex w-full min-w-0 items-center gap-1.5 rounded px-1.5 text-left text-[11.5px] leading-5",
        occ.allDay ? cx(COLOR_CLASS[color], "font-medium text-zinc-950") : "hover:bg-a-hover",
        compact && "leading-[18px]",
      )}
    >
      {!occ.allDay && <span className={cx("size-1.5 shrink-0 rounded-full", COLOR_CLASS[color])} />}
      {time && <span className="shrink-0 text-a-muted tabular-nums">{time}</span>}
      <span className="truncate">{occ.event.title}</span>
      {occ.repeating && <Repeat className="ml-auto size-3 shrink-0 opacity-60" aria-label="repeats" />}
    </button>
  );
}

function TaskChip({ task }: { task: Task }) {
  return (
    <Link href="/admin/tasks/" data-due-task={task.title} title="Open Tasks" className="flex min-w-0 items-center gap-1.5 rounded border border-dashed border-a-line-strong px-1.5 text-[11.5px] leading-5 text-a-muted hover:bg-a-hover">
      <SquareCheckBig className="size-3 shrink-0" />
      {task.due_time && <span className="tabular-nums">{task.due_time.slice(0, 5)}</span>}
      <span className="truncate">{task.title}</span>
    </Link>
  );
}

// ── Week ─────────────────────────────────────────────────────────────────

function WeekView({
  days,
  today,
  occ,
  tasks,
  colorOf,
  selectedKey,
  onPick,
}: {
  days: string[];
  today: string;
  occ: Occurrence[];
  tasks: Task[];
  colorOf: (o: Occurrence) => string;
  selectedKey: string | null;
  onPick: (s: Selection) => void;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    scroller.current?.scrollTo({ top: 7 * HOUR_PX - 12 });
    const id = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(id);
  }, []);
  const nowTop = ((now.getHours() * 60 + now.getMinutes()) / 60) * HOUR_PX;
  const hasAllDay = days.some((d) => onDay(occ, d).some((o) => o.allDay) || tasks.some((t) => t.due_on === d));

  return (
    <div className="overflow-hidden a-card shadow-a" data-testid="week">
      <div className="grid grid-cols-[52px_repeat(7,minmax(0,1fr))] overflow-y-hidden border-b border-a-line [scrollbar-gutter:stable]">
        <span />
        {days.map((d) => (
          <div key={d} className="border-l border-a-line px-2 py-1.5 text-center">
            <p className="text-[11px] text-a-muted uppercase">{fmt(d, { weekday: "short" })}</p>
            <p className={cx("mx-auto flex size-7 items-center justify-center rounded-full text-[15px] font-semibold tabular-nums", d === today && "bg-a-accent text-a-on-accent")}>{Number(d.slice(8))}</p>
          </div>
        ))}
      </div>
      {hasAllDay && (
        <div className="grid grid-cols-[52px_repeat(7,minmax(0,1fr))] overflow-y-hidden border-b border-a-line [scrollbar-gutter:stable]" aria-label="All day">
          <span className="px-1 py-1 text-right text-[10.5px] text-a-faint">all day</span>
          {days.map((d) => (
            <div key={d} className="min-w-0 space-y-0.5 border-l border-a-line p-0.5">
              {onDay(occ, d)
                .filter((o) => o.allDay)
                .map((o) => (
                  <Chip key={o.key} occ={o} color={colorOf(o)} compact onClick={() => onPick({ kind: "edit", occ: o })} />
                ))}
              {tasks
                .filter((t) => t.due_on === d)
                .map((t) => (
                  <TaskChip key={t.id} task={t} />
                ))}
            </div>
          ))}
        </div>
      )}
      <div ref={scroller} className="max-h-[calc(100dvh-15rem)] min-h-80 overflow-y-auto [scrollbar-gutter:stable]">
        <div className="relative grid grid-cols-[52px_repeat(7,minmax(0,1fr))]" style={{ height: 24 * HOUR_PX }}>
          <div className="relative">
            {Array.from({ length: 23 }, (_, h) => (
              <span key={h} className="absolute right-2 -translate-y-1/2 text-[10.5px] text-a-faint tabular-nums" style={{ top: (h + 1) * HOUR_PX }}>
                {String(h + 1).padStart(2, "0")}:00
              </span>
            ))}
          </div>
          {days.map((d) => (
            <div
              key={d}
              className="relative border-l border-a-line"
              data-day={d}
              onClick={(e) => {
                const y = e.clientY - e.currentTarget.getBoundingClientRect().top;
                const slot = Math.min(47, Math.max(0, Math.floor(y / (HOUR_PX / 2))));
                onPick({ kind: "new", day: d, time: `${String(Math.floor(slot / 2)).padStart(2, "0")}:${slot % 2 ? "30" : "00"}` });
              }}
            >
              {Array.from({ length: 23 }, (_, h) => (
                <span key={h} className="pointer-events-none absolute inset-x-0 border-t border-a-line/70" style={{ top: (h + 1) * HOUR_PX }} />
              ))}
              {layoutDay(occ, d).map((p) => {
                const color = colorOf(p.occ);
                // The block's height is the event's length, so what fits is planned for
                // text a reader has spaced out too: a short event is one line with an
                // ellipsis, the place only shows with room for three lines, and the
                // whole of it is in the tooltip (and the drawer it opens).
                const short = p.height < 36;
                const roomy = p.height >= 75;
                const when = `${hhmm(p.occ.start!)}–${hhmm(p.occ.end!)}`;
                return (
                  <button
                    key={p.occ.key}
                    type="button"
                    data-event={p.occ.event.title}
                    title={[p.occ.event.title, when, p.occ.event.location].filter(Boolean).join(" · ")}
                    onClick={(e) => {
                      e.stopPropagation();
                      onPick({ kind: "edit", occ: p.occ });
                    }}
                    className={cx(
                      "absolute overflow-hidden rounded-md border bg-a-panel px-1.5 py-0.5 text-left text-[11.5px] leading-tight shadow-a",
                      short && "truncate",
                      p.occ.key === selectedKey ? "z-10 border-a-accent ring-1 ring-a-accent" : "border-a-line",
                    )}
                    style={{ top: (p.top / 60) * HOUR_PX, height: (p.height / 60) * HOUR_PX - 2, left: `calc(${(p.col / p.cols) * 100}% + 2px)`, width: `calc(${100 / p.cols}% - 4px)` }}
                  >
                    <span className={cx("absolute inset-0 opacity-15", COLOR_CLASS[color])} />
                    <span className={cx("absolute inset-y-0 left-0 w-[3px]", COLOR_CLASS[color])} />
                    <span className={cx("relative block truncate font-medium", short && "inline")}>{p.occ.event.title}</span>
                    <span className={cx("relative text-a-muted tabular-nums", short ? "ml-1 inline" : "block truncate")}>
                      {when}
                    </span>
                    {roomy && p.occ.event.location && <span className="relative block truncate text-a-muted">{p.occ.event.location}</span>}
                  </button>
                );
              })}
              {d === today && (
                <span className="pointer-events-none absolute inset-x-0 z-20 border-t-2 border-a-bad" style={{ top: nowTop }} aria-hidden>
                  <span className="absolute -top-[5px] -left-[5px] size-2 rounded-full bg-a-bad" />
                </span>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ── Month ────────────────────────────────────────────────────────────────

function MonthView({
  anchor,
  today,
  occ,
  tasks,
  colorOf,
  onPick,
  onDay: openDay,
}: {
  anchor: string;
  today: string;
  occ: Occurrence[];
  tasks: Task[];
  colorOf: (o: Occurrence) => string;
  onPick: (s: Selection) => void;
  onDay: (day: string) => void;
}) {
  const month = anchor.slice(0, 7);
  const MAX = 3;
  return (
    <div className="overflow-hidden a-card shadow-a" data-testid="month">
      <div className="grid grid-cols-7 border-b border-a-line">
        {WEEKDAYS.map((d) => (
          <p key={d} className="px-2 py-1.5 text-[11px] text-a-muted uppercase">
            {fmt(`2026-12-${String(7 + WEEKDAYS.indexOf(d)).padStart(2, "0")}`, { weekday: "short" })}
          </p>
        ))}
      </div>
      {monthGrid(anchor).map((week) => (
        <div key={week[0]} className="grid grid-cols-7 border-b border-a-line last:border-b-0">
          {week.map((d) => {
            const items = onDay(occ, d);
            const due = tasks.filter((t) => t.due_on === d);
            const hidden = Math.max(0, items.length + due.length - MAX);
            return (
              <div key={d} className={cx("min-h-24 min-w-0 cursor-pointer border-l border-a-line p-1 first:border-l-0", d.slice(0, 7) !== month && "bg-a-sunken/60")} onClick={() => onPick({ kind: "new", day: d, time: null })} data-day={d}>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    openDay(d);
                  }}
                  aria-label={`Week of ${fmt(d, { day: "numeric", month: "long" })}`}
                  className={cx("mb-0.5 flex size-6 items-center justify-center rounded-full text-[12px] tabular-nums hover:bg-a-hover", d === today ? "bg-a-accent font-semibold text-a-on-accent hover:bg-a-accent" : d.slice(0, 7) !== month && "text-a-faint")}
                >
                  {Number(d.slice(8))}
                </button>
                <div className="space-y-0.5">
                  {items.slice(0, MAX).map((o) => (
                    <Chip key={o.key} occ={o} color={colorOf(o)} compact onClick={() => onPick({ kind: "edit", occ: o })} />
                  ))}
                  {due.slice(0, Math.max(0, MAX - items.length)).map((t) => (
                    <TaskChip key={t.id} task={t} />
                  ))}
                  {hidden > 0 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        openDay(d);
                      }}
                      className="px-1.5 text-[11px] text-a-muted hover:text-a-text"
                    >
                      {hidden} more
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

// ── Agenda ───────────────────────────────────────────────────────────────

function AgendaView({ from, to, today, occ, tasks, colorOf, onPick }: { from: string; to: string; today: string; occ: Occurrence[]; tasks: Task[]; colorOf: (o: Occurrence) => string; onPick: (s: Selection) => void }) {
  const days = Array.from({ length: daysBetween(from, to) + 1 }, (_, i) => addDaysIso(from, i)).filter((d) => onDay(occ, d).length || tasks.some((t) => t.due_on === d));
  if (!days.length)
    return (
      <div className="a-card px-6 py-14 text-center shadow-a">
        <CalendarDays className="mx-auto mb-2 size-5 text-a-faint" />
        <p className="text-[14px] font-medium">Nothing in the next six weeks</p>
        <p className="mt-1 text-[13px] text-a-muted pointer-coarse:hidden">Press N to add an event.</p>
      </div>
    );
  return (
    <ol className="divide-y divide-a-line overflow-hidden a-card shadow-a" data-testid="agenda">
      {days.map((d) => (
        <li key={d} className="grid grid-cols-[120px_minmax(0,1fr)] gap-3 px-4 py-2.5">
          <p className={cx("text-[13px]", d === today ? "font-semibold text-a-accent" : "text-a-muted")}>
            {d === today ? "Today" : fmt(d, { weekday: "short", day: "numeric", month: "short" })}
          </p>
          <ul className="space-y-1">
            {onDay(occ, d).map((o) => (
              <li key={o.key}>
                <button type="button" onClick={() => onPick({ kind: "edit", occ: o })} data-event={o.event.title} className="flex w-full min-w-0 items-center gap-3 rounded-md px-1.5 py-0.5 text-left text-[13px] hover:bg-a-hover">
                  <span className={cx("size-2 shrink-0 rounded-full", COLOR_CLASS[colorOf(o)])} />
                  <span className="w-24 shrink-0 text-a-muted tabular-nums">{o.allDay ? "All day" : `${hhmm(o.start!)}–${hhmm(o.end!)}`}</span>
                  <span className="truncate font-medium">{o.event.title}</span>
                  {o.event.location && (
                    <span className="hidden min-w-0 items-center gap-1 truncate text-a-muted sm:flex">
                      <MapPin className="size-3 shrink-0" />
                      {o.event.location}
                    </span>
                  )}
                </button>
              </li>
            ))}
            {tasks
              .filter((t) => t.due_on === d)
              .map((t) => (
                <li key={t.id}>
                  <TaskChip task={t} />
                </li>
              ))}
          </ul>
        </li>
      ))}
    </ol>
  );
}

// ── Event panel ──────────────────────────────────────────────────────────

type Draft = {
  title: string;
  calendar_id: string;
  all_day: boolean;
  startDay: string;
  startTime: string;
  endDay: string;
  endTime: string;
  location: string;
  notes: string;
  freq: Freq | "";
  interval: number;
  byday: Weekday[];
  ends: "never" | "until" | "count";
  until: string;
  count: number;
};

function draftFor(s: Selection, calendars: Calendar[]): Draft {
  const cal = calendars.find((c) => c.visible) ?? calendars[0];
  if (s.kind === "new") {
    const time = s.time ?? "09:00";
    const [h, m] = time.split(":").map(Number);
    const endH = Math.min(23, h + 1);
    return {
      title: "",
      calendar_id: cal?.id ?? "",
      all_day: false,
      startDay: s.day,
      startTime: time,
      endDay: s.day,
      endTime: h + 1 > 23 ? "23:59" : `${String(endH).padStart(2, "0")}:${String(m).padStart(2, "0")}`,
      location: "",
      notes: "",
      freq: "",
      interval: 1,
      byday: [],
      ends: "never",
      until: addDaysIso(s.day, 90),
      count: 10,
    };
  }
  // Editing changes the whole series, so the form shows the series' own start.
  const e = s.occ.event;
  const start = e.starts_at ? new Date(e.starts_at) : null;
  const end = e.ends_at ? new Date(e.ends_at) : null;
  const rule = parseRule(e.rrule);
  const startDay = e.start_on ?? isoDay(start!);
  return {
    title: e.title,
    calendar_id: e.calendar_id,
    all_day: e.all_day,
    startDay,
    startTime: start ? hhmm(start) : "09:00",
    endDay: e.end_on ?? isoDay(end!),
    endTime: end ? hhmm(end) : "10:00",
    location: e.location,
    notes: e.notes,
    freq: rule?.freq ?? "",
    interval: rule?.interval ?? 1,
    byday: rule?.byday.length ? rule.byday : [weekdayOf(startDay)],
    ends: rule?.count ? "count" : rule?.until ? "until" : "never",
    until: rule?.until ?? addDaysIso(startDay, 90),
    count: rule?.count ?? 10,
  };
}

function ruleOf(d: Draft): Rule | null {
  if (!d.freq) return null;
  return { freq: d.freq, interval: d.interval, byday: d.freq === "WEEKLY" ? d.byday : [], count: d.ends === "count" ? d.count : null, until: d.ends === "until" ? d.until : null };
}

/** The row to save, or a message saying what's wrong. */
function toRow(d: Draft): { row: Partial<CalEvent> } | { problem: string } {
  if (!d.title.trim()) return { problem: "Give it a title." };
  const rule = ruleOf(d);
  if (rule?.freq === "WEEKLY" && !rule.byday.length) return { problem: "Pick at least one day of the week." };
  if (rule?.until && rule.until < d.startDay) return { problem: "The repeat ends before the event starts." };
  const base = { title: d.title.trim(), calendar_id: d.calendar_id, location: d.location.trim(), notes: d.notes, all_day: d.all_day, rrule: rule ? formatRule(rule) : null };
  if (d.all_day) {
    if (d.endDay < d.startDay) return { problem: "It ends before it starts." };
    return { row: { ...base, start_on: d.startDay, end_on: d.endDay, starts_at: null, ends_at: null } };
  }
  const starts_at = toTimestamp(d.startDay, d.startTime);
  const ends_at = toTimestamp(d.endDay, d.endTime);
  if (Date.parse(ends_at) <= Date.parse(starts_at)) return { problem: "It ends before it starts." };
  return { row: { ...base, starts_at, ends_at, start_on: null, end_on: null } };
}

function EventPanel({
  selection,
  calendars,
  onClose,
  onSave,
  onSkip,
  onDelete,
}: {
  selection: Selection;
  calendars: Calendar[];
  onClose: () => void;
  onSave: (row: Partial<CalEvent>, existing: CalEvent | null) => Promise<void>;
  onSkip: (occ: Occurrence) => Promise<void>;
  onDelete: (ev: CalEvent) => Promise<void>;
}) {
  const [first] = useState<Draft>(() => draftFor(selection, calendars));
  const [d, setD] = useState<Draft>(first);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const set = (patch: Partial<Draft>) => {
    setProblem(null);
    setD((x) => ({ ...x, ...patch }));
  };
  const existing = selection.kind === "edit" ? selection.occ.event : null;
  const occ = selection.kind === "edit" ? selection.occ : null;
  const rule = ruleOf(d);

  /** Moving the start moves the end with it, keeping the length. */
  const moveStart = (startDay: string, startTime: string) => {
    if (d.all_day) return set({ startDay, endDay: addDaysIso(startDay, Math.max(0, daysBetween(d.startDay, d.endDay))) });
    const len = Date.parse(toTimestamp(d.endDay, d.endTime)) - Date.parse(toTimestamp(d.startDay, d.startTime));
    const end = new Date(Date.parse(toTimestamp(startDay, startTime)) + Math.max(len, 15 * 60_000));
    set({ startDay, startTime, endDay: isoDay(end), endTime: hhmm(end) });
  };

  const dirty = !busy && JSON.stringify(d) !== JSON.stringify(first);

  return (
    <Drawer label={existing ? "Edit event" : "New event"} onClose={onClose} dirty={dirty}>
      <DrawerHead title={existing ? "Event" : "New event"} closeLabel="Close event" onClose={onClose} />
      <form
        className="space-y-3.5 p-4"
        onSubmit={async (e) => {
          e.preventDefault();
          const r = toRow(d);
          if ("problem" in r) return setProblem(r.problem);
          setBusy(true);
          await onSave(r.row, existing);
          setBusy(false);
        }}
      >
        {occ?.repeating && (
          <p className="flex items-start gap-2 rounded-lg bg-a-sunken px-3 py-2 text-[12.5px] text-a-muted">
            <Repeat className="mt-0.5 size-3.5 shrink-0" />
            <span>
              You opened {fmt(occ.startDay, { weekday: "long", day: "numeric", month: "long" })}. Changes here apply to the whole series.
            </span>
          </p>
        )}
        <Field id="event-title" label="Title">
          <Input id="event-title" autoFocus={!existing} value={d.title} maxLength={200} placeholder="Dentist" onChange={(e) => set({ title: e.target.value })} />
        </Field>
        {calendars.length > 0 && (
          <Field id="event-calendar" label="Calendar">
            <Select id="event-calendar" value={d.calendar_id} onChange={(e) => set({ calendar_id: e.target.value })}>
              {calendars.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Toggle id="event-all-day" label="All day" checked={d.all_day} onChange={(all_day) => set({ all_day })} />
        <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
          <Field id="event-start-date" label="Starts">
            <Input id="event-start-date" type="date" required value={d.startDay} onChange={(e) => e.target.value && moveStart(e.target.value, d.startTime)} />
          </Field>
          {!d.all_day && (
            <Field id="event-start-time" label="at">
              <Input id="event-start-time" type="time" required value={d.startTime} onChange={(e) => e.target.value && moveStart(d.startDay, e.target.value)} />
            </Field>
          )}
          <Field id="event-end-date" label="Ends">
            <Input id="event-end-date" type="date" required value={d.endDay} onChange={(e) => e.target.value && set({ endDay: e.target.value })} />
          </Field>
          {!d.all_day && (
            <Field id="event-end-time" label="at">
              <Input id="event-end-time" type="time" required value={d.endTime} onChange={(e) => e.target.value && set({ endTime: e.target.value })} />
            </Field>
          )}
        </div>

        <fieldset className="space-y-2">
          <div className={cx("grid items-end gap-2", d.freq ? "grid-cols-[minmax(0,1fr)_auto]" : "grid-cols-1")}>
            <Field id="event-repeat" label="Repeat">
              <Select
                id="event-repeat"
                value={d.freq === "WEEKLY" && d.interval === 1 && d.byday.join() === "MO,TU,WE,TH,FR" ? "WEEKDAYS" : d.freq}
                onChange={(e) => {
                  const v = e.target.value;
                  if (v === "WEEKDAYS") set({ freq: "WEEKLY", interval: 1, byday: ["MO", "TU", "WE", "TH", "FR"] });
                  else set({ freq: v as Freq | "", byday: v === "WEEKLY" ? [weekdayOf(d.startDay)] : d.byday });
                }}
              >
                <option value="">Does not repeat</option>
                <option value="DAILY">Daily</option>
                <option value="WEEKDAYS">Every weekday</option>
                <option value="WEEKLY">Weekly</option>
                <option value="MONTHLY">Monthly</option>
                <option value="YEARLY">Yearly</option>
              </Select>
            </Field>
            {d.freq && (
              <Field id="event-interval" label="every">
                <Input id="event-interval" type="number" min={1} max={999} className="w-16" value={d.interval} onChange={(e) => set({ interval: Math.min(999, Math.max(1, Number(e.target.value) || 1)) })} />
              </Field>
            )}
          </div>
          {d.freq === "WEEKLY" && (
            <div role="group" aria-label="Repeat on" className="flex gap-1">
              {WEEKDAYS.map((w) => (
                <button
                  key={w}
                  type="button"
                  aria-pressed={d.byday.includes(w)}
                  aria-label={fmt(`2026-12-${String(7 + WEEKDAYS.indexOf(w)).padStart(2, "0")}`, { weekday: "long" })}
                  onClick={() => set({ byday: d.byday.includes(w) ? d.byday.filter((x) => x !== w) : [...d.byday, w] })}
                  className="flex size-7 items-center justify-center rounded-full border border-a-line text-[11px] font-medium text-a-muted aria-pressed:border-transparent aria-pressed:bg-a-text aria-pressed:text-a-bg"
                >
                  {w.slice(0, 1)}
                </button>
              ))}
            </div>
          )}
          {d.freq && (
            <div className="flex flex-wrap items-center gap-2 text-[13px]">
              <label htmlFor="event-ends" className="text-a-muted">
                Ends
              </label>
              <Select id="event-ends" className="w-auto" value={d.ends} onChange={(e) => set({ ends: e.target.value as Draft["ends"] })}>
                <option value="never">never</option>
                <option value="until">on</option>
                <option value="count">after</option>
              </Select>
              {d.ends === "until" && <Input id="event-until" aria-label="Last day" type="date" className="w-auto" value={d.until} onChange={(e) => e.target.value && set({ until: e.target.value })} />}
              {d.ends === "count" && (
                <>
                  <Input id="event-count" aria-label="Number of times" type="number" min={1} max={9999} className="w-20" value={d.count} onChange={(e) => set({ count: Math.min(9999, Math.max(1, Number(e.target.value) || 1)) })} />
                  <span className="text-a-muted">times</span>
                </>
              )}
            </div>
          )}
          {rule && (
            <p className="text-[12px] text-a-muted" data-testid="rule-label">
              {ruleLabel(rule, d.startDay)}
            </p>
          )}
        </fieldset>

        <Field id="event-location" label="Location" aside="Optional">
          <Input id="event-location" value={d.location} maxLength={200} onChange={(e) => set({ location: e.target.value })} />
        </Field>
        <Field id="event-notes" label="Notes" aside="Optional">
          <Textarea id="event-notes" rows={3} value={d.notes} maxLength={10000} onChange={(e) => set({ notes: e.target.value })} />
        </Field>
        {problem && <ErrorText>{problem}</ErrorText>}
        <DrawerActions dirty={dirty && !!existing}>
          <Button type="submit" busy={busy}>
            {existing ? "Save" : "Add event"}
          </Button>
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
        </DrawerActions>
      </form>

      {existing && (
        <div className="flex flex-wrap items-center gap-2 border-t border-a-line px-4 py-3">
          {confirm ? (
            <>
              {occ?.repeating && (
                <Button variant="secondary" size="sm" onClick={() => onSkip(occ)}>
                  Only {fmt(occ.startDay, { day: "numeric", month: "short" })}
                </Button>
              )}
              <Button variant="danger" size="sm" onClick={() => onDelete(existing)}>
                {occ?.repeating ? "The whole series" : "Delete event"}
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
      )}
    </Drawer>
  );
}
