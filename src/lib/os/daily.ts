// The Today screen's daily home: how often you've shown up lately, and one thing
// from your own past entries brought back each day. Pure: the screen loads
// whatever modules are set up and passes them in (missing ones are undefined).
import type { Note, Task } from "./db";
import type { FocusSession } from "./focus";
import type { HabitLog } from "./habits";
import type { Highlight, Source } from "./library";
import { daysBetween, letterState, onThisDay, type FutureLetter, type LookingForward, type Memory } from "./memories";
import { dayKey, type Checkin } from "./mind";
import { pick, type GoodThing, type Identity, type LifeValue, type SelfTalk } from "./self";

export type DailyInput = {
  checkins?: Pick<Checkin, "day" | "mood">[];
  tasks?: Pick<Task, "completed_at">[];
  habitLogs?: Pick<HabitLog, "day" | "value">[];
  goodThings?: GoodThing[];
  notes?: Pick<Note, "journal_date" | "body_md">[];
  focus?: Pick<FocusSession, "started_at">[];
  memories?: Memory[];
  letters?: FutureLetter[];
  ahead?: LookingForward[];
  selfTalk?: SelfTalk[];
  identities?: Identity[];
  values?: LifeValue[];
  highlights?: Highlight[];
  sources?: Pick<Source, "id" | "title" | "author">[];
};

const addDays = (day: string, n: number) => {
  const [y, m, d] = day.split("-").map(Number);
  return dayKey(new Date(y, m - 1, d + n));
};
const localDay = (iso: string) => dayKey(new Date(iso));

/**
 * Days you showed up: a check-in, a finished task, a habit logged, a good
 * thing written, a journal entry, or a focus session. Any one counts.
 */
export function shownUp(input: DailyInput): Set<string> {
  const days = new Set<string>();
  for (const c of input.checkins ?? []) days.add(c.day);
  for (const t of input.tasks ?? []) if (t.completed_at) days.add(localDay(t.completed_at));
  for (const l of input.habitLogs ?? []) if (l.value > 0) days.add(l.day);
  for (const g of input.goodThings ?? []) days.add(g.day);
  for (const n of input.notes ?? []) if (n.journal_date && n.body_md.trim()) days.add(n.journal_date);
  for (const f of input.focus ?? []) days.add(localDay(f.started_at));
  return days;
}

export type Rhythm = {
  /** Days in a row, ending today, or yesterday while today is still open. */
  streak: number;
  today: boolean;
  /** The last seven days, oldest first. */
  week: { day: string; on: boolean }[];
};

export function rhythm(input: DailyInput, today: string): Rhythm {
  const days = shownUp(input);
  let day = days.has(today) ? today : addDays(today, -1);
  let streak = 0;
  while (days.has(day)) {
    streak++;
    day = addDays(day, -1);
  }
  const week = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6)).map((d) => ({ day: d, on: days.has(d) }));
  return { streak, today: days.has(today), week };
}

/** Encouraging, never a scolding: a missed day just starts a new run. */
export function rhythmLine(r: Rhythm): string {
  const week = r.week.filter((d) => d.on).length;
  if (r.today && r.streak >= 2) return `${r.streak} days in a row. Nice rhythm.`;
  if (r.today) return week > 1 ? `You showed up today, and ${week} of the last 7 days.` : "You showed up today.";
  if (r.streak >= 2) return `${r.streak} days in a row. One small thing today keeps it going.`;
  if (r.streak === 1) return "You were here yesterday. One small thing today makes it two.";
  return week ? `${week} of the last 7 days. Anything you do today counts.` : "Welcome back. Anything you do today counts.";
}

export type Moment =
  | { kind: "letter"; id: string; subject: string; writtenOn: string; href: string }
  | { kind: "memory"; id: string; title: string; body: string; day: string; yearsAgo: number; photoId: string | null; href: string }
  | { kind: "ahead"; id: string; title: string; days: number; href: string }
  | { kind: "good"; id: string; text: string; source: string; day: string; what: GoodThing["kind"]; href: string }
  | { kind: "kind"; id: string; harsh: string; kind_: string; href: string }
  | { kind: "identity"; id: string; statement: string; href: string }
  | { kind: "value"; id: string; name: string; why: string; href: string }
  | { kind: "highlight"; id: string; quote: string; title: string; author: string; href: string };

/**
 * Things from your own entries to see today. What's due today comes first (a
 * letter ready to open, memories from this day, something close to look
 * forward to); then a mix that changes every day but stays put within one.
 */
export function moments(input: DailyInput, today: string, max = 12): Moment[] {
  const first: Moment[] = [];
  for (const l of input.letters ?? []) if (letterState(l, today).state === "ready") first.push({ kind: "letter", id: l.id, subject: l.subject, writtenOn: l.written_on, href: "/admin/mind/letters/" });
  for (const m of onThisDay(input.memories ?? [], today)) first.push({ kind: "memory", id: m.id, title: m.title, body: m.body, day: m.day, yearsAgo: m.yearsAgo, photoId: m.photo_ids[0] ?? null, href: "/admin/mind/memories/" });
  for (const a of input.ahead ?? []) {
    if (a.done_at || !a.day) continue;
    const days = daysBetween(today, a.day);
    if (days >= 0 && days <= 14) first.push({ kind: "ahead", id: a.id, title: a.title, days, href: "/admin/mind/memories/#ahead" });
  }

  const titles = new Map((input.sources ?? []).map((s) => [s.id, s]));
  const pool: Moment[] = [
    // Older good things only: what you wrote this week is still fresh.
    ...(input.goodThings ?? []).filter((g) => g.day <= addDays(today, -3) && g.text.trim()).map((g): Moment => ({ kind: "good", id: g.id, text: g.text, source: g.source, day: g.day, what: g.kind, href: "/admin/mind/good/" })),
    ...(input.selfTalk ?? []).filter((t) => t.kind.trim()).map((t): Moment => ({ kind: "kind", id: t.id, harsh: t.harsh, kind_: t.kind, href: "/admin/mind/kind/" })),
    ...(input.identities ?? []).filter((i) => !i.archived_at && i.statement.trim()).map((i): Moment => ({ kind: "identity", id: i.id, statement: i.statement, href: "/admin/mind/values/" })),
    ...(input.values ?? []).filter((v) => !v.archived_at && v.why.trim()).map((v): Moment => ({ kind: "value", id: v.id, name: v.name, why: v.why, href: "/admin/mind/values/" })),
    ...(input.highlights ?? []).filter((h) => h.quote.trim()).map((h): Moment => ({ kind: "highlight", id: h.id, quote: h.quote, title: titles.get(h.source_id)?.title ?? "", author: titles.get(h.source_id)?.author ?? "", href: "/admin/library/" })),
  ];
  return [...first, ...pick(pool, today, Math.max(0, max - first.length))].slice(0, Math.max(max, first.length));
}

/** Adds a timestamped line to a journal note: "- 14:05 Called the bank". */
export function appendJot(body: string, at: Date, text: string): string {
  const line = `- ${String(at.getHours()).padStart(2, "0")}:${String(at.getMinutes()).padStart(2, "0")} ${text.trim().replace(/\s*\n\s*/g, " ")}`;
  const trimmed = body.replace(/\s+$/, "");
  if (!trimmed) return line;
  // Straight under the last jot, so the day reads as one list.
  return /(^|\n)- \d\d:\d\d [^\n]*$/.test(trimmed) ? `${trimmed}\n${line}` : `${trimmed}\n\n${line}`;
}
