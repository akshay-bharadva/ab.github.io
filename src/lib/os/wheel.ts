// The life wheel: rate the areas of your life from 1 to 10 now and then, see
// how the latest ratings compare with the time before, and start with the
// lowest. Pure and deterministic, so it's easy to test.

export type LifeRating = { id: string; day: string; area: string; score: number; note: string; created_at: string; updated_at: string };

/** The eight areas, in the order they go round the wheel. */
export const AREAS = [
  { key: "Health", hint: "Body, sleep, food, the gym" },
  { key: "Mind", hint: "Mood, calm, how you talk to yourself" },
  { key: "Work", hint: "Your job and where your career is going" },
  { key: "Money", hint: "Saving, spending, feeling secure" },
  { key: "Growth", hint: "Learning, reading, getting better at things" },
  { key: "People", hint: "Family, friends, feeling close to others" },
  { key: "Fun", hint: "Rest, play, things that make you happy" },
  { key: "Home", hint: "Where you live and what's around you" },
] as const;
export type Area = (typeof AREAS)[number]["key"];

export type Snapshot = { day: string; scores: Partial<Record<string, number>>; average: number };

/** Every day you rated on, newest first, with that day's scores. */
export function snapshots(rows: LifeRating[]): Snapshot[] {
  const byDay = new Map<string, Partial<Record<string, number>>>();
  for (const r of rows) byDay.set(r.day, { ...(byDay.get(r.day) ?? {}), [r.area]: r.score });
  return [...byDay.entries()]
    .sort((a, b) => (a[0] < b[0] ? 1 : -1))
    .map(([day, scores]) => {
      const vals = Object.values(scores).filter((v): v is number => typeof v === "number");
      return { day, scores, average: vals.length ? Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10 : 0 };
    });
}

/** The lowest-rated areas of a snapshot (ties included), the place to start. */
export function lowest(s: Snapshot | undefined): { area: string; score: number }[] {
  if (!s) return [];
  const rated = AREAS.map((a) => ({ area: a.key, score: s.scores[a.key] })).filter((x): x is { area: Area; score: number } => typeof x.score === "number");
  if (!rated.length) return [];
  const min = Math.min(...rated.map((x) => x.score));
  return rated.filter((x) => x.score === min);
}

/** Areas that moved by 2 or more since the time before, biggest change first. */
export function changes(now: Snapshot | undefined, before: Snapshot | undefined): { area: string; from: number; to: number }[] {
  if (!now || !before) return [];
  return AREAS.flatMap((a) => {
    const to = now.scores[a.key];
    const from = before.scores[a.key];
    return typeof to === "number" && typeof from === "number" && Math.abs(to - from) >= 2 ? [{ area: a.key, from, to }] : [];
  }).sort((x, y) => Math.abs(y.to - y.from) - Math.abs(x.to - x.from));
}

export const daysSince = (day: string, today: string) => Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${day}T00:00:00Z`)) / 86_400_000);

/**
 * The wedge for one area as an SVG path: a slice of the circle from the
 * centre out to the score. Gaps between wedges come from `gap` (degrees).
 */
export function wedgePath(index: number, count: number, radius: number, cx: number, cy: number, gap = 2): string {
  const span = 360 / count;
  const start = ((index * span + gap / 2 - 90) * Math.PI) / 180;
  const end = (((index + 1) * span - gap / 2 - 90) * Math.PI) / 180;
  const p = (a: number) => `${(cx + radius * Math.cos(a)).toFixed(2)} ${(cy + radius * Math.sin(a)).toFixed(2)}`;
  if (radius <= 0) return "";
  return `M ${cx} ${cy} L ${p(start)} A ${radius} ${radius} 0 0 1 ${p(end)} Z`;
}
