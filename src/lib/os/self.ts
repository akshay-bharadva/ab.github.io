// Mind, growing: kind self-talk, good things, treats, values. Pure helpers,
// tested in self.test.ts.
import type { Checkin } from "./mind";

export type SelfTalk = { id: string; harsh: string; kind: string; pinned: boolean; created_at: string; updated_at: string };
export type GoodKind = "good" | "win" | "kind_words";
export type GoodThing = { id: string; kind: GoodKind; day: string; text: string; source: string; created_at: string; updated_at: string };
export type Treat = { id: string; name: string; minutes: number; cost: 0 | 1 | 2; energy: 1 | 2 | 3; sort_order: number; created_at: string; updated_at: string; archived_at: string | null };
export type TreatLog = { id: string; treat_id: string | null; name: string; day: string; note: string; created_at: string; updated_at: string };
export type LifeValue = { id: string; name: string; why: string; sort_order: number; created_at: string; updated_at: string; archived_at: string | null };
export type Identity = { id: string; statement: string; value_id: string | null; habit_id: string | null; sort_order: number; created_at: string; updated_at: string; archived_at: string | null };

const addDays = (day: string, n: number) => {
  const d = new Date(`${day}T12:00`);
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** A small, stable hash, so "random" picks stay the same for a given seed (no flicker on re-render). */
function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Up to `n` items in an order that depends only on `seed` (e.g. today's date). */
export function pick<T extends { id: string }>(items: T[], seed: string, n: number): T[] {
  return [...items].sort((a, b) => hash(seed + a.id) - hash(seed + b.id) || a.id.localeCompare(b.id)).slice(0, n);
}

/** At least three check-ins in the last seven days, averaging "Low" or below 2.5. */
export function hardWeek(checkins: Pick<Checkin, "day" | "mood">[], today: string): boolean {
  const from = addDays(today, -6);
  const recent = checkins.filter((c) => c.day >= from && c.day <= today);
  return recent.length >= 3 && recent.reduce((n, c) => n + c.mood, 0) / recent.length <= 2.5;
}

/** Days in a row with at least one good thing, ending today (or yesterday, if today has none yet). */
export function goodStreak(things: Pick<GoodThing, "kind" | "day">[], today: string): number {
  const days = new Set(things.filter((t) => t.kind === "good").map((t) => t.day));
  let day = days.has(today) ? today : addDays(today, -1);
  let n = 0;
  while (days.has(day)) {
    n++;
    day = addDays(day, -1);
  }
  return n;
}

// ── Treats ───────────────────────────────────────────────────────────────────

export const COST = ["Free", "A little", "A splurge"] as const;
export const EFFORT = ["", "Easy", "Some effort", "Big effort"] as const;
export type TreatFilter = { maxMinutes?: number; freeOnly?: boolean; easyOnly?: boolean };

export function filterTreats(treats: Treat[], f: TreatFilter): Treat[] {
  return treats.filter((t) => (f.maxMinutes === undefined || t.minutes <= f.maxMinutes) && (!f.freeOnly || t.cost === 0) && (!f.easyOnly || t.energy === 1));
}

export const minutesLabel = (m: number) => (m < 60 ? `${m} min` : m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m / 60} h`);

export const STARTER_TREATS: Pick<Treat, "name" | "minutes" | "cost" | "energy">[] = [
  { name: "A favourite hot drink, slowly", minutes: 10, cost: 0, energy: 1 },
  { name: "A walk somewhere green", minutes: 30, cost: 0, energy: 2 },
  { name: "A long bath or shower", minutes: 30, cost: 0, energy: 1 },
  { name: "An album, start to finish", minutes: 45, cost: 0, energy: 1 },
  { name: "A nap without guilt", minutes: 30, cost: 0, energy: 1 },
  { name: "A film night", minutes: 120, cost: 1, energy: 1 },
  { name: "A meal out somewhere nice", minutes: 90, cost: 2, energy: 2 },
  { name: "A new book", minutes: 60, cost: 1, energy: 1 },
];

// ── Kind self-talk ───────────────────────────────────────────────────────────

/** Self-compassion has three parts (Neff): notice it, remember you're not alone, be kind. Scaffolds, not scripts. */
export const KIND_PROMPTS = [
  { label: "Notice it", example: "This is really hard right now." },
  { label: "You’re not alone", example: "Anyone in my place would struggle with this." },
  { label: "Be kind", example: "I’m doing my best, and that’s enough for today." },
];

// ── Best version ─────────────────────────────────────────────────────────────

export const STARTER_VALUES = ["Kindness", "Health", "Growth", "Honesty", "Family", "Courage", "Creativity", "Calm", "Freedom", "Connection", "Curiosity", "Fairness"];
