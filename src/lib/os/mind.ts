// Mind: tools for hard moments and a daily check-in. Pure helpers, tested in
// mind.test.ts. Wording matters here: nothing is a diagnosis or a score of
// how well you're doing, and the "Need help now?" card is on every screen.

export type Checkin = { id: string; day: string; mood: number; energy: number | null; feelings: string[]; note: string; created_at: string; updated_at: string };
export type MindKind = "pass" | "untangle" | "ground" | "folp" | "fomo";
export type MindEntry = { id: string; kind: MindKind; thought: string; before: number | null; after: number | null; data: Record<string, unknown>; created_at: string; updated_at: string };
export type WorryStatus = "parked" | "kept" | "let_go" | "done";
export type Worry = { id: string; text: string; status: WorryStatus; task_id: string | null; note: string; resolved_at: string | null; created_at: string; updated_at: string };
export type ContactKind = "crisis" | "friend" | "professional" | "other";
export type SupportContact = { id: string; name: string; detail: string; kind: ContactKind; sort_order: number; created_at: string; updated_at: string };

// ── Check-in ────────────────────────────────────────────────────────────────

export const MOODS = [
  { value: 1, label: "Very low" },
  { value: 2, label: "Low" },
  { value: 3, label: "Okay" },
  { value: 4, label: "Good" },
  { value: 5, label: "Great" },
] as const;
export const ENERGY = ["Drained", "Low", "Steady", "Good", "Full"] as const;

/** Feeling words, pleasant then hard. Naming a feeling is itself calming ("name it to tame it"). */
export const FEELINGS = {
  pleasant: ["calm", "grateful", "hopeful", "proud", "loved", "content", "excited", "focused", "relieved", "playful"],
  hard: ["anxious", "overwhelmed", "lonely", "sad", "irritable", "tired", "ashamed", "restless", "numb", "jealous"],
};

/** "2026-12-14" in local time. */
export const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const addDays = (day: string, n: number) => {
  const d = new Date(`${day}T12:00`);
  d.setDate(d.getDate() + n);
  return dayKey(d);
};

export type Pixel = { day: string; mood: number | null; future: boolean };

/** Weeks (Monday first) ending with the current one, each seven days, for the mood grid. */
export function moodPixels(checkins: Pick<Checkin, "day" | "mood">[], today: string, weeks = 26): Pixel[][] {
  const byDay = new Map(checkins.map((c) => [c.day, c.mood]));
  const weekday = (new Date(`${today}T12:00`).getDay() + 6) % 7; // Mon = 0
  const start = addDays(today, -weekday - (weeks - 1) * 7);
  return Array.from({ length: weeks }, (_, w) =>
    Array.from({ length: 7 }, (_, d) => {
      const day = addDays(start, w * 7 + d);
      return { day, mood: byDay.get(day) ?? null, future: day > today };
    }),
  );
}

/**
 * True when most recent check-ins have been low: at least 7 in the last 14
 * days, and at least 70% of them "Low" or "Very low". Used for one gentle
 * suggestion to talk to someone; never a label.
 */
export function lowStretch(checkins: Pick<Checkin, "day" | "mood">[], today: string): boolean {
  const from = addDays(today, -13);
  const recent = checkins.filter((c) => c.day >= from && c.day <= today);
  if (recent.length < 7) return false;
  return recent.filter((c) => c.mood <= 2).length / recent.length >= 0.7;
}

/** Average mood and the most named feelings between two days (inclusive). */
export function moodSummary(checkins: Checkin[], from: string, to: string) {
  const inRange = checkins.filter((c) => c.day >= from && c.day <= to);
  const counts = new Map<string, number>();
  for (const c of inRange) for (const f of c.feelings) counts.set(f, (counts.get(f) ?? 0) + 1);
  return {
    count: inRange.length,
    average: inRange.length ? Math.round((inRange.reduce((n, c) => n + c.mood, 0) / inRange.length) * 10) / 10 : null,
    feelings: [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 5).map(([f]) => f),
  };
}

// ── Let it pass (cognitive defusion) ─────────────────────────────────────────

/** Tidies a thought for the defusion sentences: no trailing full stop, no leading "that". */
function tidy(thought: string) {
  let t = thought.trim().replace(/\s+/g, " ").replace(/[.!]+$/, "");
  t = t.replace(/^that\s+/i, "");
  // Lower-case the first letter, unless it's "I" or looks like a name or acronym.
  if (/^[A-Z][a-z]/.test(t) && !/^I\b/.test(t)) {
    const first = t.split(" ")[0];
    if (["The", "This", "It", "My", "Everyone", "Nobody", "No", "They", "He", "She", "We", "You", "Everything", "Nothing", "Things"].includes(first)) t = t[0].toLowerCase() + t.slice(1);
  }
  return t;
}

/** The thought, then held a little further away each time (ACT's "I'm having the thought that…"). */
export function defusionSteps(thought: string): string[] {
  const t = tidy(thought);
  if (!t) return [];
  return [`${t[0].toUpperCase()}${t.slice(1)}.`, `I’m having the thought that ${t}.`, `I notice I’m having the thought that ${t}.`];
}

// ── Untangle a thought (thought record) ──────────────────────────────────────

export const TRAPS = [
  { id: "catastrophising", label: "Catastrophising", hint: "Jumping to the worst possible outcome." },
  { id: "mind-reading", label: "Mind reading", hint: "Assuming you know what others think." },
  { id: "fortune-telling", label: "Fortune telling", hint: "Predicting it’ll go badly, as if it’s certain." },
  { id: "all-or-nothing", label: "All or nothing", hint: "Perfect or a failure, with nothing between." },
  { id: "overgeneralising", label: "Overgeneralising", hint: "“Always”, “never”, “everyone” from one event." },
  { id: "labelling", label: "Labelling", hint: "“I’m an idiot” instead of “I made a mistake”." },
  { id: "shoulds", label: "Shoulds", hint: "Rigid rules for yourself or others." },
  { id: "personalising", label: "Personalising", hint: "Taking the blame for things outside your control." },
  { id: "discounting", label: "Discounting the good", hint: "Good things “don’t count”." },
  { id: "emotional-reasoning", label: "Emotional reasoning", hint: "“I feel it, so it must be true.”" },
] as const;

export type UntangleData = { situation: string; feeling: string; traps: string[]; evidenceFor: string; evidenceAgainst: string; balanced: string };

/** Keeps only known fields, trimmed and bounded, so stored entries stay small and predictable. */
export function cleanUntangle(d: Partial<UntangleData>): UntangleData {
  const s = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  const known = new Set<string>(TRAPS.map((t) => t.id));
  return {
    situation: s(d.situation, 1000),
    feeling: s(d.feeling, 200),
    traps: Array.isArray(d.traps) ? [...new Set(d.traps.filter((t) => known.has(t)))] : [],
    evidenceFor: s(d.evidenceFor, 2000),
    evidenceAgainst: s(d.evidenceAgainst, 2000),
    balanced: s(d.balanced, 1000),
  };
}

/** How much a tool shifted a rating, for "it went from 80 to 45". Null when either is missing. */
export const shift = (e: Pick<MindEntry, "before" | "after">) => (e.before === null || e.after === null ? null : e.after - e.before);

// ── Fear of losing someone (FOLP) ────────────────────────────────────────────

export const FOLLOW_UP_DAYS = 14;
export type Outcome = "happened" | "didnt" | "unsure";

/** A fear checked at least two weeks ago, with no answer yet to "did it happen?". */
export function needsFollowUp(e: Pick<MindEntry, "kind" | "data" | "created_at">, now: number): boolean {
  return e.kind === "folp" && !e.data.outcome && now - Date.parse(e.created_at) >= FOLLOW_UP_DAYS * 86_400_000;
}

/** Of the fears looked back on, how many came true. */
export function folpStats(entries: Pick<MindEntry, "kind" | "data">[]) {
  const answered = entries.filter((e) => e.kind === "folp" && (e.data.outcome === "happened" || e.data.outcome === "didnt"));
  return { checked: answered.length, happened: answered.filter((e) => e.data.outcome === "happened").length };
}

// ── Ground me: breathing ─────────────────────────────────────────────────────

export type Phase = { kind: "in" | "hold" | "out" | "rest"; seconds: number };
export const PATTERNS: Record<string, { label: string; hint: string; phases: Phase[] }> = {
  slow: {
    label: "Slow breathing",
    hint: "In for 4, out for 6: about six breaths a minute. A longer out-breath helps the body settle.",
    phases: [
      { kind: "in", seconds: 4 },
      { kind: "out", seconds: 6 },
    ],
  },
  box: {
    label: "Box breathing",
    hint: "In, hold, out, hold: 4 seconds each. Steady and easy to remember.",
    phases: [
      { kind: "in", seconds: 4 },
      { kind: "hold", seconds: 4 },
      { kind: "out", seconds: 4 },
      { kind: "rest", seconds: 4 },
    ],
  },
};
export const PHASE_LABEL: Record<Phase["kind"], string> = { in: "Breathe in", hold: "Hold", out: "Breathe out", rest: "Hold" };

/** Where a breathing pattern is after `ms`: the phase, how far through it (0–1), and the circle's size (0–1). */
export function phaseAt(phases: Phase[], ms: number) {
  const cycleMs = phases.reduce((n, p) => n + p.seconds * 1000, 0);
  const cycle = Math.floor(ms / cycleMs);
  let t = ms - cycle * cycleMs;
  let index = 0;
  while (t >= phases[index].seconds * 1000) {
    t -= phases[index].seconds * 1000;
    index++;
  }
  const phase = phases[index];
  const progress = t / (phase.seconds * 1000);
  const size = phase.kind === "in" ? progress : phase.kind === "out" ? 1 - progress : phase.kind === "hold" ? 1 : 0;
  return { index, kind: phase.kind, progress, size, secondsLeft: Math.ceil(phase.seconds - t / 1000), cycle };
}

export const SENSES = [
  { count: 5, sense: "see", prompt: "Name five things you can see." },
  { count: 4, sense: "feel", prompt: "Four things you can feel: your feet on the floor, the chair, your clothes…" },
  { count: 3, sense: "hear", prompt: "Three things you can hear." },
  { count: 2, sense: "smell", prompt: "Two things you can smell (or two smells you like)." },
  { count: 1, sense: "taste", prompt: "One thing you can taste, or one kind thing to tell yourself." },
] as const;

// ── Need help now? ───────────────────────────────────────────────────────────

/** A safe link for a contact's detail: a phone number becomes tel:, an https address stays; anything else is plain text. */
export function contactHref(detail: string): string | null {
  const d = detail.trim();
  if (/^\+?[\d\s().-]{3,30}$/.test(d) && /\d{3}/.test(d.replace(/\D/g, ""))) return `tel:${d.replace(/[^\d+]/g, "")}`;
  if (/^[^\s@:/?#]+@[^\s@:/?#]+\.[a-z]{2,}$/i.test(d)) return `mailto:${d}`;
  try {
    const u = new URL(d);
    return u.protocol === "https:" ? u.href : null;
  } catch {
    return null;
  }
}

/** An international directory of free, confidential helplines. */
export const HELPLINE_DIRECTORY = "https://findahelpline.com/";

// ── Wrapping up a tool ───────────────────────────────────────────────────────
const ORDINAL = ["", "first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth"];
const ordinal = (n: number) => {
  if (ORDINAL[n]) return ORDINAL[n];
  const teen = n % 100 >= 11 && n % 100 <= 13;
  return `${n}${teen ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
};

export type WrapUp = { title: string; body: string; practice: string; change: number };

/**
 * What to say after a tool: how the rating moved this time, kindly whichever
 * way it went, and how practice is adding up (`past` excludes this one).
 */
export function wrapUp(entry: Pick<MindEntry, "before" | "after">, past: Pick<MindEntry, "before" | "after">[]): WrapUp {
  const change = entry.before !== null && entry.after !== null ? entry.after - entry.before : 0;
  const title = change <= -20 ? "That has much less grip now." : change < 0 ? "A little more room than before." : change === 0 ? "You stayed with it, and that counts." : "It’s still loud, and that’s okay.";
  const body =
    change > 0
      ? "Some thoughts take a few rounds. Grounding, a walk, or talking it through with someone you trust can help too."
      : "Noticing a thought instead of obeying it is a skill. It gets easier each time.";
  const all = [...past, entry].filter((e) => e.before !== null && e.after !== null);
  const eased = all.length ? Math.round(all.reduce((n, e) => n + (e.before! - e.after!), 0) / all.length) : 0;
  const n = past.length + 1;
  const practice = n === 1 ? "Your first time with this tool." : `Your ${ordinal(n)} time.${eased > 0 ? ` On average it eases by ${eased} points.` : ""}`;
  return { title, body, practice, change };
}
