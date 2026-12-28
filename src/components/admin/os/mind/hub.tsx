"use client";

import { Bell, ChartPie, Check, Compass, Gift, Hourglass, Images, Leaf, Mail, MessageCircleHeart, Puzzle, Shield, Sparkles, Sun, Users, Waves, Wind, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { insertRow, listLetters, OsSetupError, saveCheckin } from "@/lib/os/db";
import { letterState, onThisDay, type FutureLetter } from "@/lib/os/memories";
import { dayKey, ENERGY, FEELINGS, lowStretch, MOODS, moodPixels, moodSummary, type Checkin } from "@/lib/os/mind";
import { dayRun, streakCheer } from "@/lib/os/cheer";
import { pick } from "@/lib/os/self";
import { Button, Card, cx, Field, Input, Skeleton } from "../../admin-ui";
import { useToast } from "../../toast";
import { useCheer } from "../cheer";
import { OsProblem } from "../shared";
import { MindPage, useRows } from "./shared";

export const MOOD_BG = ["", "bg-a-mood-1", "bg-a-mood-2", "bg-a-mood-3", "bg-a-mood-4", "bg-a-mood-5"];

const TOOLS = [
  { href: "/admin/mind/pass/", icon: Leaf, title: "Let it pass", text: "A sticky thought? Notice it, name it, and let it float by." },
  { href: "/admin/mind/worry/", icon: Hourglass, title: "Worry time", text: "Park worries now; give them 15 minutes later, at a time you choose." },
  { href: "/admin/mind/untangle/", icon: Puzzle, title: "Untangle a thought", text: "Look at the evidence and find a more balanced way to see it." },
  { href: "/admin/mind/ground/", icon: Wind, title: "Ground me", text: "Slow breathing and the 5-4-3-2-1 senses, for when it’s a lot." },
  { href: "/admin/mind/folp/", icon: Users, title: "Fear of losing someone", text: "When you worry someone is drifting away: check the facts, choose one kind step." },
  { href: "/admin/mind/fomo/", icon: Sparkles, title: "FOMO check", text: "Missing out? Remember what you’re choosing instead, and why." },
  { href: "/admin/mind/urges/", icon: Waves, title: "Ride out an urge", text: "Scrolling, spending, a substance: notice the urge and let it rise and fall without acting." },
];

const GROW = [
  { href: "/admin/mind/kind/", icon: MessageCircleHeart, title: "Kind self-talk", text: "Answer the harsh inner voice the way you’d talk to a friend." },
  { href: "/admin/mind/good/", icon: Sun, title: "Good things", text: "Three good things a day, your wins, and kind words people said." },
  { href: "/admin/mind/treats/", icon: Gift, title: "Treats", text: "A menu of little kindnesses, by time, cost and energy." },
  { href: "/admin/mind/values/", icon: Compass, title: "Best version", text: "Your values, and who you are when you live by them." },
  { href: "/admin/mind/wheel/", icon: ChartPie, title: "Life wheel", text: "Rate the areas of your life now and then; see what moved and where to start." },
  { href: "/admin/mind/memories/", icon: Images, title: "Memories", text: "Moments worth keeping, with photos, “On this day”, and things to look forward to." },
  { href: "/admin/mind/boundaries/", icon: Shield, title: "Boundaries", text: "What you will and won’t do, words to say it, and practice when one is tested." },
  { href: "/admin/mind/letters/", icon: Mail, title: "Letters to future you", text: "Write now, sealed until the day you choose." },
];

const SECTIONS = [
  { id: "tools-h", title: "For hard moments", list: TOOLS },
  { id: "grow-h", title: "For growing", list: GROW },
];

// "Today" in local time, re-read every minute (so a tab left open past midnight moves on).
const today = {
  subscribe(cb: () => void) {
    const t = setInterval(cb, 60_000);
    return () => clearInterval(t);
  },
  get: () => dayKey(new Date()),
};

const DISMISS_KEY = "mind-low-dismissed";

export function MindScreen() {
  return (
    <MindPage hub title="Mind" description="A daily check-in and tools for hard moments. Private to you, never a diagnosis.">
      {() => <MindHub />}
    </MindPage>
  );
}

function MindHub() {
  const [checkins, setCheckins, loadError] = useRows("checkins", true);
  const [error, setError] = useState<unknown>(null);
  const cheer = useCheer();
  const day = useSyncExternalStore(today.subscribe, today.get, () => "");
  const [dismissed, setDismissed] = useState(() => (typeof localStorage === "undefined" ? "" : (localStorage.getItem(DISMISS_KEY) ?? "")));
  const todays = checkins?.find((c) => c.day === day) ?? null;
  const low = day && checkins && lowStretch(checkins, day) && !(dismissed && dismissed >= day);

  return (
    <div className="space-y-4">
      <OsProblem error={error ?? loadError} />
      {day && <Waiting day={day} />}
      {low && (
        <div className="a-pop flex items-start gap-3 a-card p-4" data-testid="low-note">
          <div className="min-w-0 flex-1 text-[13px]">
            <p className="font-medium">It looks like the last couple of weeks have been heavy.</p>
            <p className="mt-0.5 text-a-muted">
              That’s a lot to carry. Talking to someone you trust, or a doctor or therapist, can really help. “Need help now?” above has your people and free helplines.
            </p>
          </div>
          <IconDismiss
            onClick={() => {
              // Hidden for 30 days on this device.
              const until = dayKey(new Date(Date.now() + 30 * 86_400_000));
              localStorage.setItem(DISMISS_KEY, until);
              setDismissed(until);
            }}
          />
        </div>
      )}

      <Card title={todays ? "Today’s check-in" : "How are you, really?"} description={todays ? "Saved. You can change it any time today." : "Twenty seconds. There are no wrong answers."}>
        {checkins === null || !day ? (
          <Skeleton className="h-40" />
        ) : (
          <CheckinForm
            key={todays?.updated_at ?? "new"}
            initial={todays}
            onSave={async (row) => {
              try {
                const saved = await saveCheckin({ ...row, day });
                const days = (checkins ?? []).map((c) => c.day);
                if (!days.includes(day)) cheer(streakCheer("check-ins", dayRun(days, day), dayRun([...days, day], day)));
                setCheckins((xs) => [saved, ...(xs ?? []).filter((x) => x.day !== saved.day)]);
                return true;
              } catch (e) {
                setError(e);
                return false;
              }
            }}
          />
        )}
      </Card>

      {todays && todays.mood <= 2 && <HoldOnTo day={day} />}

      {checkins && checkins.length > 0 && day && <MoodGrid checkins={checkins} today={day} />}

      {SECTIONS.map((group) => (
        <section key={group.id} aria-labelledby={group.id}>
          <h2 id={group.id} className="mb-2 a-h2">
            {group.title}
          </h2>
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {group.list.map((t) => (
              <li key={t.href}>
                <Link href={t.href} className="flex h-full gap-3 a-card p-4 transition-colors hover:border-a-line-strong hover:bg-a-hover">
                  <t.icon className="mt-0.5 size-5 shrink-0 text-a-accent" aria-hidden />
                  <span>
                    <span className="block text-[13.5px] font-medium">{t.title}</span>
                    <span className="mt-0.5 block text-[12.5px] text-a-muted">{t.text}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}

      <RemindMe />
    </div>
  );
}

function IconDismiss({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label="Hide this for 30 days" className="grid size-8 shrink-0 place-items-center rounded-lg text-a-muted hover:bg-a-hover pointer-coarse:size-10">
      <X className="size-4" />
    </button>
  );
}

function CheckinForm({ initial, onSave }: { initial: Checkin | null; onSave: (row: Pick<Checkin, "mood" | "energy" | "feelings" | "note">) => Promise<boolean> }) {
  const [mood, setMood] = useState<number | null>(initial?.mood ?? null);
  const [energy, setEnergy] = useState<number | null>(initial?.energy ?? null);
  const [feelings, setFeelings] = useState<string[]>(initial?.feelings ?? []);
  const [note, setNote] = useState(initial?.note ?? "");
  const [busy, setBusy] = useState(false);
  const toggle = (f: string) => setFeelings((xs) => (xs.includes(f) ? xs.filter((x) => x !== f) : xs.length >= 12 ? xs : [...xs, f]));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mood) return;
    setBusy(true);
    await onSave({ mood, energy, feelings, note: note.trim() });
    setBusy(false);
  };

  return (
    <form onSubmit={submit} className="space-y-4" aria-label="Check-in">
      <div role="radiogroup" aria-label="Mood" className="grid grid-cols-5 gap-2">
        {MOODS.map((m) => (
          <button
            key={m.value}
            type="button"
            role="radio"
            aria-checked={mood === m.value}
            onClick={() => setMood(m.value)}
            className="flex flex-col items-center gap-1.5 rounded-xl border border-a-line px-1 py-2.5 text-[12px] font-medium text-a-muted hover:bg-a-hover aria-checked:border-a-accent aria-checked:bg-a-accent-soft aria-checked:text-a-text"
          >
            <span className={cx("size-4 rounded-full", MOOD_BG[m.value])} aria-hidden />
            {m.label}
          </button>
        ))}
      </div>

      <div>
        <p className="mb-1.5 text-[12.5px] font-medium" id="energy-l">
          Energy <span className="font-normal text-a-faint">(optional)</span>
        </p>
        <div role="radiogroup" aria-labelledby="energy-l" className="flex flex-wrap gap-1.5">
          {ENERGY.map((label, i) => (
            <button
              key={label}
              type="button"
              role="radio"
              aria-checked={energy === i + 1}
              onClick={() => setEnergy(energy === i + 1 ? null : i + 1)}
              className="h-8 rounded-lg border border-a-line px-3 text-[12.5px] text-a-muted hover:bg-a-hover aria-checked:border-a-accent aria-checked:bg-a-accent-soft aria-checked:text-a-accent pointer-coarse:h-10"
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div>
        <p className="mb-1.5 text-[12.5px] font-medium">
          Any feelings to name? <span className="font-normal text-a-faint">Naming one can take the edge off.</span>
        </p>
        <div className="flex flex-wrap gap-1.5" data-testid="feelings">
          {[...FEELINGS.pleasant, ...FEELINGS.hard].map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={feelings.includes(f)}
              onClick={() => toggle(f)}
              className="h-7 rounded-full border border-a-line px-2.5 text-[12px] text-a-muted hover:bg-a-hover aria-pressed:border-a-accent aria-pressed:bg-a-accent-soft aria-pressed:text-a-accent pointer-coarse:h-9"
            >
              {f}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-56 flex-1">
          <Field id="ci-note" label="One line about today" aside="Optional">
            <Input id="ci-note" value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} placeholder="What’s on your mind?" />
          </Field>
        </div>
        <Button type="submit" busy={busy} disabled={!mood} icon={<Check className="size-4" />}>
          {initial ? "Update" : "Save check-in"}
        </Button>
      </div>
    </form>
  );
}

function MoodGrid({ checkins, today }: { checkins: Checkin[]; today: string }) {
  const weeks = useMemo(() => moodPixels(checkins, today, 26), [checkins, today]);
  const from = weeks[weeks.length - 1][0].day;
  const week = moodSummary(checkins, from, today);
  const fmt = (d: string) => new Date(`${d}T12:00`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });

  return (
    <Card title="Your last six months" description={week.count ? `This week: ${week.count} check-in${week.count === 1 ? "" : "s"}, mood ${week.average} of 5${week.feelings.length ? ` · often ${week.feelings.join(", ")}` : ""}` : "No check-ins yet this week."}>
      <div className="overflow-x-auto">
        <div className="flex gap-[3px]" role="img" aria-label={`Mood for each day of the last six months: ${checkins.length} check-ins`} data-testid="mood-grid">
          {weeks.map((w) => (
            <div key={w[0].day} className="flex flex-col gap-[3px]">
              {w.map((p) => (
                <span
                  key={p.day}
                  title={p.future ? undefined : `${fmt(p.day)}: ${p.mood ? MOODS[p.mood - 1].label : "no check-in"}`}
                  data-mood={p.mood ?? ""}
                  className={cx("size-[11px] rounded-[3px]", p.future ? "bg-transparent" : p.mood ? MOOD_BG[p.mood] : "bg-a-sunken")}
                />
              ))}
            </div>
          ))}
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3 text-[11.5px] text-a-muted" aria-hidden>
        {MOODS.map((m) => (
          <span key={m.value} className="flex items-center gap-1.5">
            <span className={cx("size-[11px] rounded-[3px]", MOOD_BG[m.value])} />
            {m.label}
          </span>
        ))}
      </div>
    </Card>
  );
}

/** One tap to add a daily check-in reminder (uses Reminders, if that module is set up). */
function RemindMe() {
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  return (
    <p className="text-[12.5px] text-a-muted">
      <Button
        variant="ghost"
        size="sm"
        busy={busy}
        icon={<Bell className="size-3.5" />}
        onClick={async () => {
          setBusy(true);
          try {
            await insertRow("reminders", { title: "Check in", body: "How are you, really? Twenty seconds.", url: "/admin/mind/", time: "21:00", days: [1, 2, 3, 4, 5, 6, 7], tz: Intl.DateTimeFormat().resolvedOptions().timeZone });
            toast({ tone: "ok", title: "Daily check-in reminder added", body: "21:00 every day. Change it in Reminders." });
          } catch (e) {
            toast({ tone: "bad", title: "Couldn’t add the reminder", body: e instanceof OsSetupError ? "Reminders aren’t set up in the database yet." : e instanceof Error ? e.message : "Try again." });
          } finally {
            setBusy(false);
          }
        }}
      >
        Remind me to check in every evening
      </Button>
    </p>
  );
}

/** On a low day: your own kind words and a few things from your evidence file. */
function HoldOnTo({ day }: { day: string }) {
  const [phrases] = useRows("self_talk", true);
  const [good] = useRows("good_things", true);
  const pinned = pick((phrases ?? []).filter((p) => p.pinned), day, 2);
  const evidence = pick((good ?? []).filter((g) => g.kind !== "good"), day, 2);
  return (
    <Card title="For today" description="Today is hard. A few things worth holding on to." className="border-a-accent/40">
      {pinned.length + evidence.length > 0 && (
        <ul className="mb-3 space-y-2 text-[13.5px]" data-testid="hold-on">
          {pinned.map((p) => (
            <li key={p.id} className="rounded-lg bg-a-sunken px-3 py-2">
              {p.kind}
            </li>
          ))}
          {evidence.map((g) => (
            <li key={g.id} className="rounded-lg bg-a-sunken px-3 py-2">
              {g.text}
              {g.source && <span className="block text-[12px] text-a-muted">— {g.source}</span>}
            </li>
          ))}
        </ul>
      )}
      <p className="flex flex-wrap gap-x-4 gap-y-1 text-[12.5px]">
        <Link href="/admin/mind/ground/" className="text-a-accent underline underline-offset-2">
          Breathe for a minute
        </Link>
        <Link href="/admin/mind/treats/" className="text-a-accent underline underline-offset-2">
          Pick a small treat
        </Link>
        {pinned.length === 0 && (
          <Link href="/admin/mind/kind/" className="text-a-accent underline underline-offset-2">
            Write yourself a kind word
          </Link>
        )}
      </p>
    </Card>
  );
}

/** A letter whose day has come, and memories from this day in earlier years. Quiet when there's neither. */
function Waiting({ day }: { day: string }) {
  const [letters, setLetters] = useState<FutureLetter[]>([]);
  const [memories] = useRows("memories", true);
  useEffect(() => {
    let live = true;
    listLetters().then((l) => live && setLetters(l), () => {}); // not set up yet: nothing to show
    return () => {
      live = false;
    };
  }, []);
  const ready = letters.filter((l) => letterState(l, day).state === "ready").length;
  const past = onThisDay(memories ?? [], day).length;
  if (!ready && !past) return null;
  return (
    <div className="flex flex-wrap gap-2" data-testid="waiting">
      {ready > 0 && (
        <Link href="/admin/mind/letters/" className="a-pop flex items-center gap-2 rounded-full border border-a-accent/50 bg-a-accent-soft/60 px-3.5 py-1.5 text-[13px] font-medium text-a-accent hover:bg-a-accent-soft">
          <Mail className="size-3.5" aria-hidden /> {ready === 1 ? "A letter from past you is ready to open" : `${ready} letters from past you are ready to open`}
        </Link>
      )}
      {past > 0 && (
        <Link href="/admin/mind/memories/" className="a-pop flex items-center gap-2 rounded-full border border-a-line bg-a-panel px-3.5 py-1.5 text-[13px] hover:bg-a-hover">
          <Images className="size-3.5 text-a-accent" aria-hidden /> On this day: {past === 1 ? "a memory" : `${past} memories`} from earlier years
        </Link>
      )}
    </div>
  );
}
