"use client";
// "Your year": a square for every day of this year, by mood or by how much
// got done. Squares glow brighter on fuller days.
import { CalendarRange } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { todayIso } from "@/lib/os/dates";
import { listAll, listHabitLogs, listRows, OsSetupError } from "@/lib/os/db";
import { MOODS } from "@/lib/os/mind";
import { yearGrid, type YearCell, type YearInput } from "@/lib/os/year";
import { cx } from "../admin-ui";
import { MOOD_BG } from "./mind/hub";
import { OsProblem } from "./shared";

const LEVEL = ["bg-a-sunken", "bg-a-accent/30", "bg-a-accent/55", "bg-a-accent/80", "bg-a-accent"];
const MODE_KEY = "year-mode";
type Mode = "mood" | "done";

const optional = <T,>(p: Promise<T>): Promise<T | undefined> => p.catch((e) => (e instanceof OsSetupError ? undefined : Promise.reject(e)));

async function load(year: number): Promise<YearInput> {
  const [checkins, tasks, habits, logs, focus, good] = await Promise.all([
    optional(listRows("checkins")),
    optional(listAll("tasks")),
    optional(listAll("habits")),
    optional(listHabitLogs(`${year}-01-01`)),
    optional(listRows("focus_sessions")),
    optional(listRows("good_things")),
  ]);
  return { checkins, tasks, habits, logs, focus, good };
}

const longDay = (day: string) => new Date(`${day}T00:00`).toLocaleDateString("en-CA", { weekday: "short", month: "short", day: "numeric" });

function tip(c: YearCell, mode: Mode) {
  if (c.future) return longDay(c.day);
  if (mode === "mood") return `${longDay(c.day)}: ${c.mood ? MOODS[c.mood - 1].label.toLowerCase() : "no check-in"}`;
  return `${longDay(c.day)}: ${c.done ? `${c.done} thing${c.done === 1 ? "" : "s"} done` : "nothing logged"}`;
}

export function YearCard({ version = 0 }: { version?: number }) {
  const [today] = useState(todayIso);
  const year = Number(today.slice(0, 4));
  const [input, setInput] = useState<YearInput | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [mode, setMode] = useState<Mode>(() => {
    try {
      return localStorage.getItem(MODE_KEY) === "done" ? "done" : "mood";
    } catch {
      return "mood";
    }
  });
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    load(year).then(setInput, (e) => {
      setError(e);
      setInput({});
    });
  }, [year, version]);

  const grid = useMemo(() => (input ? yearGrid(year, today, input) : null), [input, year, today]);

  // On a narrow screen, open on the recent weeks.
  useEffect(() => {
    if (grid && scroller.current) scroller.current.scrollLeft = scroller.current.scrollWidth;
  }, [grid]);

  if (!input || !grid) return null;
  if (!input.checkins && !input.tasks && !input.habits) return error ? <OsProblem error={error} /> : null;

  const pick = (m: Mode) => {
    setMode(m);
    try {
      localStorage.setItem(MODE_KEY, m);
    } catch {}
  };
  const summary =
    mode === "mood"
      ? `${grid.moodDays} of ${grid.daysSoFar} days with a check-in`
      : `${grid.activeDays} of ${grid.daysSoFar} days with something done · best run ${grid.bestRun} day${grid.bestRun === 1 ? "" : "s"}`;

  return (
    <section aria-label="Your year" data-testid="year" className="mb-4 rounded-xl border border-a-line bg-a-panel p-4 shadow-a">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <CalendarRange className="size-4 text-a-muted" aria-hidden />
        <h2 className="text-[15px] font-semibold">Your {year}</h2>
        <span className="text-[12.5px] text-a-muted" data-testid="year-summary">
          {summary}
        </span>
        <div role="radiogroup" aria-label="Colour days by" className="ml-auto flex rounded-md border border-a-line p-0.5 text-[12px]">
          {(["mood", "done"] as const).map((m) => (
            <button key={m} type="button" role="radio" aria-checked={mode === m} onClick={() => pick(m)} className={cx("rounded px-2 py-0.5 pointer-coarse:px-3 pointer-coarse:py-1.5", mode === m ? "bg-a-hover font-medium text-a-text" : "text-a-muted hover:text-a-text")}>
              {m === "mood" ? "Mood" : "Done"}
            </button>
          ))}
        </div>
      </div>
      <OsProblem error={error} />

      <div ref={scroller} className="overflow-x-auto pb-1">
        <div className="inline-block min-w-max">
          <div className="relative mb-1 h-3.5 text-[10.5px] text-a-faint" aria-hidden>
            {grid.months.map((m) => (
              <span key={m.label} className="absolute" style={{ left: m.week * 14 }}>
                {m.label}
              </span>
            ))}
          </div>
          <div className="flex gap-[3px]" role="img" aria-label={`Your ${year}, by ${mode === "mood" ? "mood" : "how much got done"}: ${summary}.`}>
            {grid.weeks.map((week, i) => (
              <div key={i} className="flex flex-col gap-[3px]">
                {week.map((c, j) =>
                  !c ? (
                    <span key={j} className="size-[11px]" />
                  ) : (
                    <span
                      key={c.day}
                      title={tip(c, mode)}
                      data-day={c.day}
                      data-value={mode === "mood" ? (c.mood ?? "") : c.done}
                      className={cx(
                        "size-[11px] rounded-[3px]",
                        c.future ? "border border-dashed border-a-line" : mode === "mood" ? (c.mood ? MOOD_BG[c.mood] : "bg-a-sunken") : LEVEL[c.level],
                        c.day === today && "ring-2 ring-a-text ring-offset-1 ring-offset-a-panel",
                      )}
                    />
                  ),
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-a-muted" aria-hidden>
        {mode === "mood" ? (
          MOODS.map((m) => (
            <span key={m.value} className="flex items-center gap-1">
              <span className={cx("size-[10px] rounded-[3px]", MOOD_BG[m.value])} />
              {m.label}
            </span>
          ))
        ) : (
          <span className="flex items-center gap-1">
            Less
            {LEVEL.map((l) => (
              <span key={l} className={cx("size-[10px] rounded-[3px]", l)} />
            ))}
            More
          </span>
        )}
      </div>
    </section>
  );
}
