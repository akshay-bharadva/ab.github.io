// People and Boundaries. Pure helpers; tested in people.test.ts.
import { daysBetween } from "./memories";

export type Person = {
  id: string;
  name: string;
  relation: string;
  contact: string;
  birth_month: number | null;
  birth_day: number | null;
  birth_year: number | null;
  reach_every_days: number | null;
  notes: string;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
};
export type InteractionKind = "met" | "call" | "message" | "other";
export type Initiated = "me" | "them" | "both";
export type Interaction = { id: string; person_id: string; day: string; kind: InteractionKind; feeling: -1 | 0 | 1 | null; initiated: Initiated | null; note: string; created_at: string; updated_at: string };
export type Boundary = { id: string; title: string; why: string; script: string; sort_order: number; created_at: string; updated_at: string; archived_at: string | null };
export type BoundaryResponse = "held" | "partly" | "not_this_time";
export type BoundaryLog = { id: string; boundary_id: string | null; title: string; person_id: string | null; day: string; what_happened: string; response: BoundaryResponse; feeling: number | null; next_time: string; created_at: string; updated_at: string };

export const KINDS: { value: InteractionKind; label: string }[] = [
  { value: "met", label: "Met up" },
  { value: "call", label: "Call" },
  { value: "message", label: "Messages" },
  { value: "other", label: "Other" },
];
export const FEELINGS: { value: -1 | 0 | 1; label: string }[] = [
  { value: 1, label: "Energised" },
  { value: 0, label: "Neutral" },
  { value: -1, label: "Drained" },
];
export const REACH_OPTIONS = [
  { days: 7, label: "Every week" },
  { days: 14, label: "Every two weeks" },
  { days: 30, label: "Every month" },
  { days: 90, label: "Every few months" },
  { days: 365, label: "Every year" },
];

const localDay = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** The most recent day you were in touch with each person. */
export function lastContact(interactions: Pick<Interaction, "person_id" | "day">[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const i of interactions) if ((out.get(i.person_id) ?? "") < i.day) out.set(i.person_id, i.day);
  return out;
}

/**
 * People you wanted to hear from more often than you have, most overdue
 * first (by how far past their own rhythm, so weekly and yearly compare
 * fairly). Someone never contacted counts from when you added them.
 */
export function dueToReach(people: Person[], last: Map<string, string>, today: string) {
  return people
    .flatMap((p) => {
      if (!p.reach_every_days || p.archived_at) return [];
      const since = last.get(p.id) ?? localDay(p.created_at);
      const days = daysBetween(since, today);
      return days >= p.reach_every_days ? [{ person: p, days, never: !last.has(p.id), ratio: days / p.reach_every_days }] : [];
    })
    .sort((a, b) => b.ratio - a.ratio);
}

const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

/** The next birthday on or after today (29 February falls on the 28th in other years), and the age then if the year is known. */
export function nextBirthday(p: Pick<Person, "birth_month" | "birth_day" | "birth_year">, today: string): { day: string; days: number; turns: number | null } | null {
  if (!p.birth_month || !p.birth_day) return null;
  const ty = Number(today.slice(0, 4));
  for (const y of [ty, ty + 1]) {
    const d = p.birth_month === 2 && p.birth_day === 29 && !isLeap(y) ? 28 : p.birth_day;
    const day = `${y}-${String(p.birth_month).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    if (day >= today) return { day, days: daysBetween(today, day), turns: p.birth_year ? y - p.birth_year : null };
  }
  return null;
}

export function upcomingBirthdays(people: Person[], today: string, within = 30) {
  return people
    .filter((p) => !p.archived_at)
    .flatMap((p) => {
      const b = nextBirthday(p, today);
      return b && b.days <= within ? [{ person: p, ...b }] : [];
    })
    .sort((a, b) => a.days - b.days);
}

/**
 * How time with someone tends to leave you, from the times you noted it.
 * Says nothing until there are at least three, since one bad day isn't a pattern.
 */
export function energy(interactions: Pick<Interaction, "feeling">[]) {
  const felt = interactions.filter((i) => i.feeling !== null);
  const count = (v: number) => felt.filter((i) => i.feeling === v).length;
  const up = count(1);
  const down = count(-1);
  const n = felt.length;
  const lean = n < 3 ? null : up / n >= 0.6 ? "energising" : down / n >= 0.6 ? "draining" : "mixed";
  return { energised: up, neutral: count(0), drained: down, n, lean } as const;
}

/** Who usually reaches out, once there are at least four to go on. */
export function mutuality(interactions: Pick<Interaction, "initiated">[]) {
  const known = interactions.filter((i) => i.initiated);
  const me = known.filter((i) => i.initiated === "me").length;
  const them = known.filter((i) => i.initiated === "them").length;
  const n = known.length;
  const lean = n < 4 ? null : me / n >= 0.7 ? "mostly-me" : them / n >= 0.7 ? "mostly-them" : "balanced";
  return { me, them, both: n - me - them, n, lean } as const;
}

export const MUTUAL_LABEL = { "mostly-me": "Mostly you reach out", "mostly-them": "Mostly they reach out", balanced: "Both of you reach out" } as const;
export const ENERGY_LABEL = { energising: "Usually leaves you energised", draining: "Often leaves you drained", mixed: "Mixed: sometimes energised, sometimes drained" } as const;

/** Boundary practice: how often you held, of the last n moments, and whether it's getting easier. */
export function boundaryStats(logs: Pick<BoundaryLog, "response" | "day" | "feeling">[], n = 10) {
  const recent = [...logs].sort((a, b) => b.day.localeCompare(a.day)).slice(0, n);
  const held = recent.filter((l) => l.response === "held").length;
  const partly = recent.filter((l) => l.response === "partly").length;
  const felt = recent.filter((l) => l.feeling !== null).map((l) => l.feeling!);
  // Newer half vs older half of the feelings, once there are four.
  const half = Math.floor(felt.length / 2);
  const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const easier = felt.length >= 4 ? avg(felt.slice(0, half)) - avg(felt.slice(-half)) : null;
  return { total: recent.length, held, partly, easier: easier === null ? null : easier >= 0.5 ? "easier" : easier <= -0.5 ? "harder" : "same" } as const;
}

/** Starter boundaries with words to say them; edit to sound like you. */
export const STARTER_BOUNDARIES = [
  { title: "Not taking on extra work this week", script: "I can’t take that on this week. I could look at it next Tuesday." },
  { title: "No work messages after 7 pm", script: "I’ve seen this; I’ll reply in the morning." },
  { title: "Time to myself on Sundays", script: "Sundays are my quiet day. Could we do Saturday instead?" },
  { title: "Not lending money", script: "I don’t lend money, but I’m happy to help you think it through." },
  { title: "Not discussing my weight or eating", script: "I’d rather not talk about that. How’s your week been?" },
];

export const RESPONSE_LABEL: Record<BoundaryResponse, string> = { held: "Held it", partly: "Partly", not_this_time: "Not this time" };
