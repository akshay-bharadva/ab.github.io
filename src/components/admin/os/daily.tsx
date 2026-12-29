"use client";
// On the Today screen: a reason to open it today. How you've been showing
// up, a one-tap check-in, a line for today's journal, and one thing from your
// own past entries brought back (a different one each day).
import { ArrowRight, CalendarHeart, Compass, Images, Mail, MessageCircleHeart, NotebookPen, Quote, Shuffle, Sun } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { addDaysIso, todayIso } from "@/lib/os/dates";
import { dayRun, streakCheer } from "@/lib/os/cheer";
import { appendJot, moments, rhythm, rhythmLine, type DailyInput, type Moment } from "@/lib/os/daily";
import { insertRow, listAll, listHabitLogs, listLetters, listRows, OsSetupError, saveCheckin, updateRow, type Note } from "@/lib/os/db";
import { fileUrls } from "@/lib/os/drive-store";
import { formatDay, yearsAgo } from "@/lib/os/memories";
import { MOODS, type Checkin } from "@/lib/os/mind";
import { journalTitle } from "@/lib/os/notes";
import { dueToReach, lastContact, upcomingBirthdays, type Interaction, type Person } from "@/lib/os/people";
import { cx, Skeleton } from "../admin-ui";
import { useCheer } from "./cheer";
import { QuickLog } from "./reach";
import { MOOD_BG } from "./mind/hub";
import { OsProblem } from "./shared";

const optional = <T,>(p: Promise<T>): Promise<T | undefined> => p.catch((e) => (e instanceof OsSetupError ? undefined : Promise.reject(e)));

type Loaded = DailyInput & { checkinRows?: Checkin[]; noteRows?: Note[]; people?: Person[]; interactions?: Interaction[] };

async function load(today: string): Promise<Loaded> {
  const [checkins, tasks, habitLogs, goodThings, notes, focus, memories, letters, ahead, selfTalk, identities, values, highlights, sources, people, interactions] = await Promise.all([
    optional(listRows("checkins")),
    optional(listAll("tasks")),
    optional(listHabitLogs(addDaysIso(today, -60))),
    optional(listRows("good_things")),
    optional(listAll("notes")),
    optional(listRows("focus_sessions")),
    optional(listRows("memories")),
    optional(listLetters()),
    optional(listRows("looking_forward")),
    optional(listRows("self_talk")),
    optional(listAll("identities")),
    optional(listAll("life_values")),
    optional(listRows("highlights")),
    optional(listAll("sources")),
    optional(listAll("people")),
    optional(listRows("interactions")),
  ]);
  return { checkins, checkinRows: checkins, tasks, habitLogs, goodThings, notes, noteRows: notes, focus, memories, letters, ahead, selfTalk, identities, values, highlights, sources, people, interactions };
}

const DAY_LETTER = ["S", "M", "T", "W", "T", "F", "S"];

export function DailyHome({ version = 0 }: { version?: number }) {
  const [today] = useState(todayIso);
  const [data, setData] = useState<Loaded | null>(null);
  const [error, setError] = useState<unknown>(null);
  const cheer = useCheer();

  useEffect(() => {
    load(today).then(setData, (e) => {
      setError(e);
      setData({});
    });
  }, [today, version]);

  if (!data) return <Skeleton className="mb-4 h-44 rounded-xl" />;
  // Nothing of PersonalOS is set up: leave it out.
  if (!data.checkins && !data.notes && !data.tasks && !error) return null;

  const r = rhythm(data, today);
  const checkin = data.checkinRows?.find((c) => c.day === today) ?? null;

  return (
    <section aria-label="Showing up" data-testid="daily" className="mb-4 grid gap-6 a-card p-6 md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <div className="min-w-0 space-y-4">
        <OsProblem error={error} />
        <div>
          <p className="a-h2" data-testid="rhythm">
            {rhythmLine(r)}
          </p>
          <ol aria-label="The last 7 days" className="mt-3 flex gap-2">
            {r.week.map((d) => {
              const [y, m, dd] = d.day.split("-").map(Number);
              const isToday = d.day === today;
              return (
                <li key={d.day} className="flex flex-col items-center gap-1" title={formatDay(d.day, today)}>
                  <span
                    role="img"
                    aria-label={`${formatDay(d.day, today)}: ${d.on ? "showed up" : "not yet"}`}
                    data-on={d.on || undefined}
                    className={cx("size-8 rounded-xl border transition-colors", d.on ? "border-transparent bg-a-text" : "border-a-line-strong bg-transparent", isToday && !d.on && "border-dashed border-a-accent")}
                  />
                  <span className={cx("text-[10.5px]", isToday ? "font-semibold text-a-text" : "text-a-faint")}>{DAY_LETTER[new Date(y, m - 1, dd).getDay()]}</span>
                </li>
              );
            })}
          </ol>
        </div>

        {data.checkinRows && (
          <QuickMood
            today={today}
            checkin={checkin}
            onSaved={(c) => {
              const days = (data.checkinRows ?? []).map((x) => x.day);
              cheer(streakCheer("check-ins", dayRun(days, today), dayRun([...days, c.day], today)));
              setData((d) => d && { ...d, checkins: [...(d.checkins ?? []).filter((x) => x.day !== c.day), c], checkinRows: [...(d.checkinRows ?? []).filter((x) => x.day !== c.day), c] });
            }}
            onError={setError}
          />
        )}

        {data.noteRows && (
          <Jot
            today={today}
            journal={data.noteRows.find((n) => n.journal_date === today) ?? null}
            onSaved={(n) => setData((d) => d && { ...d, notes: [...(d.notes ?? []).filter((x) => x.journal_date !== today), n], noteRows: [...(d.noteRows ?? []).filter((x) => x.id !== n.id), n] })}
            onError={setError}
          />
        )}

        {data.people && data.interactions && (
          <ReachOut
            people={data.people}
            log={data.interactions}
            today={today}
            onLog={(f) => setData((d) => d && { ...d, interactions: f(d.interactions ?? []) })}
            onError={setError}
          />
        )}
      </div>

      <FromYou list={moments(data, today)} today={today} />
    </section>
  );
}

function QuickMood({ today, checkin, onSaved, onError }: { today: string; checkin: Checkin | null; onSaved: (c: Checkin) => void; onError: (e: unknown) => void }) {
  const [busy, setBusy] = useState(false);
  if (checkin) {
    return (
      <p className="flex items-center gap-2 text-[13px] text-a-muted" data-testid="mood-done">
        <span className={cx("size-3 rounded-full", MOOD_BG[checkin.mood])} aria-hidden />
        Feeling {MOODS[checkin.mood - 1].label.toLowerCase()} today.
        <Link href="/admin/mind/" className="text-a-accent hover:underline">
          Add to it
        </Link>
      </p>
    );
  }
  return (
    <div>
      <p className="a-title mb-2">How are you today?</p>
      <div role="group" aria-label="Mood" className="flex gap-1.5">
        {MOODS.map((m) => (
          <button
            key={m.value}
            type="button"
            disabled={busy}
            aria-label={m.label}
            title={m.label}
            onClick={async () => {
              setBusy(true);
              try {
                onSaved(await saveCheckin({ day: today, mood: m.value, energy: null, feelings: [], note: "" }));
              } catch (e) {
                onError(e);
              } finally {
                setBusy(false);
              }
            }}
            className="group flex flex-1 flex-col items-center gap-1.5 rounded-xl disabled:opacity-60"
          >
            {/* The colour is the mark; the word sits under it, in text ink, so it reads on any mood colour. */}
            <span className={cx("h-9 w-full rounded-xl transition-transform group-hover:scale-[1.04] group-active:scale-95", MOOD_BG[m.value])} aria-hidden />
            <span className="hidden text-[11.5px] font-medium text-a-muted group-hover:text-a-text sm:inline">{m.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function Jot({ today, journal, onSaved, onError }: { today: string; journal: Note | null; onSaved: (n: Note) => void; onError: (e: unknown) => void }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const save = async () => {
    if (!text.trim() || busy) return;
    setBusy(true);
    try {
      const body = appendJot(journal?.body_md ?? "", new Date(), text);
      const saved = journal ? await updateRow("notes", journal.id, { body_md: body }, journal.updated_at) : await insertRow("notes", { title: journalTitle(today), journal_date: today, body_md: body });
      onSaved(saved);
      setText("");
      setDone(true);
    } catch (e) {
      onError(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <label htmlFor="jot" className="a-title mb-2 flex items-center gap-2">
        <NotebookPen className="size-3.5 text-a-muted" aria-hidden /> Jot something down
      </label>
      <input
        id="jot"
        value={text}
        disabled={busy}
        onChange={(e) => {
          setText(e.target.value);
          setDone(false);
        }}
        placeholder="A thought, what happened, what you’re grateful for…"
        className="h-11 w-full rounded-xl border border-a-line bg-a-sunken px-4 text-[14px] outline-none placeholder:text-a-faint focus:border-a-accent"
      />
      <p className="mt-1 h-4 text-[12px] text-a-faint" aria-live="polite">
        {done ? (
          <>
            Added to{" "}
            <Link href="/admin/notes/" className="text-a-accent hover:underline">
              today’s journal
            </Link>
            .
          </>
        ) : (
          "Enter adds it to today’s journal, with the time."
        )}
      </p>
    </form>
  );
}

const MOMENT_ICON: Record<Moment["kind"], typeof Sun> = { letter: Mail, memory: Images, ahead: CalendarHeart, good: Sun, kind: MessageCircleHeart, identity: Compass, value: Compass, highlight: Quote };

function FromYou({ list, today }: { list: Moment[]; today: string }) {
  const [index, setIndex] = useState(0);
  const m = list.length ? list[index % list.length] : null;
  if (!m) {
    return (
      <div className="flex flex-col justify-center rounded-xl bg-a-sunken p-6 text-[13.5px]" data-testid="from-you-empty">
        <p className="a-h2">Things you write come back here.</p>
        <p className="mt-1 text-a-muted">A good thing from today, a memory, a kind answer to your inner critic: some day, on an ordinary morning, one of them will be waiting for you.</p>
        <Link href="/admin/mind/good/" className="mt-2 inline-flex items-center gap-1 text-a-accent hover:underline">
          Write a good thing <ArrowRight className="size-3.5" />
        </Link>
      </div>
    );
  }
  const Icon = MOMENT_ICON[m.kind];
  return (
    <figure className="flex min-w-0 flex-col rounded-xl bg-a-sunken p-6" data-testid="from-you" data-moment={m.kind}>
      <figcaption className="mb-2 flex items-center gap-1.5 text-[12px] font-medium text-a-muted">
        <Icon className="size-3.5 text-a-accent" aria-hidden />
        <span className="min-w-0 flex-1 truncate">{heading(m, today)}</span>
        {list.length > 1 && (
          <button type="button" onClick={() => setIndex((i) => i + 1)} className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-normal hover:bg-a-hover hover:text-a-text" aria-label="Show another">
            <Shuffle className="size-3" /> Another
          </button>
        )}
      </figcaption>
      <div key={`${m.kind}-${m.id}`} className="a-pop min-w-0 flex-1">
        <MomentBody m={m} />
      </div>
      <Link href={m.href} className="mt-3 inline-flex items-center gap-1 self-start text-[12.5px] text-a-accent hover:underline">
        {m.kind === "letter" ? "Open the letter" : "Open"} <ArrowRight className="size-3.5" />
      </Link>
    </figure>
  );
}

function heading(m: Moment, today: string): string {
  switch (m.kind) {
    case "letter":
      return "A letter from you is ready";
    case "memory":
      return `On this day · ${yearsAgo(m.yearsAgo)}`;
    case "ahead":
      return m.days === 0 ? "It’s today!" : m.days === 1 ? "Tomorrow" : `In ${m.days} days`;
    case "good":
      return m.what === "kind_words" ? `Kind words · ${formatDay(m.day, today, false)}` : m.what === "win" ? `A win · ${formatDay(m.day, today, false)}` : `A good thing · ${formatDay(m.day, today, false)}`;
    case "kind":
      return "Your kinder voice";
    case "identity":
      return "Who you’re becoming";
    case "value":
      return "What matters to you";
    case "highlight":
      return m.title ? `From ${m.title}` : "A highlight you saved";
  }
}

function MomentBody({ m }: { m: Moment }) {
  const big = "a-serif text-[24px] leading-tight text-a-text";
  switch (m.kind) {
    case "letter":
      return (
        <p className={big}>
          “{m.subject || "A letter"}”<span className="mt-1 block text-[12.5px] font-normal text-a-muted">Written {m.writtenOn}, sealed until now.</span>
        </p>
      );
    case "memory":
      return (
        <div className="flex gap-3">
          {m.photoId && <Photo id={m.photoId} />}
          <div className="min-w-0">
            <p className={big}>{m.title}</p>
            {m.body && <p className="mt-1 line-clamp-3 text-[13px] text-a-muted">{m.body}</p>}
          </div>
        </div>
      );
    case "ahead":
      return <p className={big}>{m.title}</p>;
    case "good":
      return (
        <blockquote className={big}>
          {m.text}
          {m.source && <span className="mt-1 block text-[12.5px] font-normal text-a-muted">— {m.source}</span>}
        </blockquote>
      );
    case "kind":
      return (
        <div>
          <p className="text-[12.5px] text-a-faint line-through decoration-a-faint/60">{m.harsh}</p>
          <p className={cx(big, "mt-1")}>{m.kind_}</p>
        </div>
      );
    case "identity":
      return <p className={big}>{m.statement}</p>;
    case "value":
      return (
        <p className={big}>
          {m.name}
          <span className="mt-1 block text-[13px] font-normal text-a-muted">{m.why}</span>
        </p>
      );
    case "highlight":
      return (
        <blockquote className={cx(big, "line-clamp-5")}>
          “{m.quote}”{m.author && <span className="mt-1 block text-[12.5px] font-normal text-a-muted">{m.author}</span>}
        </blockquote>
      );
  }
}

function Photo({ id }: { id: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    fileUrls([id]).then((u) => live && setUrl(u[id] ?? null), () => {});
    return () => {
      live = false;
    };
  }, [id]);
  // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL from private storage
  return url ? <img src={url} alt="" className="size-20 shrink-0 rounded-md object-cover" /> : <span className="size-20 shrink-0 rounded-md bg-a-hover" />;
}

/** The two people most past their rhythm, and birthdays this week, with one-tap logging. */
function ReachOut({ people, log, today, onLog, onError }: { people: Person[]; log: Interaction[]; today: string; onLog: (f: (xs: Interaction[]) => Interaction[]) => void; onError: (e: unknown) => void }) {
  const due = dueToReach(people, lastContact(log), today).slice(0, 2);
  const birthdays = upcomingBirthdays(people, today, 7).filter((b) => !due.some((d) => d.person.id === b.person.id));
  if (!due.length && !birthdays.length) return null;
  const rows = [
    ...birthdays.map((b) => ({ person: b.person, note: b.days === 0 ? "Birthday today" : `Birthday ${b.days === 1 ? "tomorrow" : `in ${b.days} days`}` })),
    ...due.map((d) => ({ person: d.person, note: d.never ? "Not logged yet" : `Last ${d.days} days ago` })),
  ];
  return (
    <div data-testid="reach-out">
      <p className="mb-1 flex items-center justify-between text-[12.5px] font-medium text-a-muted">
        Reach out
        <Link href="/admin/people/" className="font-normal hover:text-a-text">
          People
        </Link>
      </p>
      <ul className="space-y-0.5">
        {rows.map(({ person, note }) => (
          <li key={person.id} className="flex items-center gap-2 text-[13px]" data-reach={person.name}>
            <span className="min-w-0 flex-1 truncate font-medium">{person.name}</span>
            <span className="shrink-0 text-[12px] text-a-muted">{note}</span>
            <QuickLog person={person} today={today} onLogged={(i) => onLog((xs) => [i, ...xs])} onUnlogged={(id) => onLog((xs) => xs.filter((x) => x.id !== id))} onError={onError} />
          </li>
        ))}
      </ul>
    </div>
  );
}
