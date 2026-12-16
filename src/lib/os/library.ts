// Library: things to read, watch or take, and the highlights kept from them.
import { daysBetween } from "./dates";

export type SourceKind = "book" | "article" | "video" | "course" | "podcast";
export type SourceStatus = "want" | "reading" | "done" | "dropped";
export type Source = {
  id: string;
  kind: SourceKind;
  title: string;
  author: string;
  url: string | null;
  status: SourceStatus;
  rating: number | null;
  started_on: string | null;
  finished_on: string | null;
  tags: string[];
  notes_md: string;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
};
export type Highlight = { id: string; source_id: string; quote: string; note: string; location: string; created_at: string; updated_at: string };

export const KINDS: { value: SourceKind; label: string; verb: string }[] = [
  { value: "book", label: "Book", verb: "Reading" },
  { value: "article", label: "Article", verb: "Reading" },
  { value: "video", label: "Video", verb: "Watching" },
  { value: "course", label: "Course", verb: "Taking" },
  { value: "podcast", label: "Podcast", verb: "Listening" },
];
export const STATUSES: { value: SourceStatus; label: string }[] = [
  { value: "reading", label: "In progress" },
  { value: "want", label: "Up next" },
  { value: "done", label: "Finished" },
  { value: "dropped", label: "Dropped" },
];

/**
 * A link people paste → a safe http(s) URL, or null. "example.com/x" gains
 * https://; anything with another scheme (javascript:, data:, file:) is refused.
 */
export function safeUrl(input: string): string | null {
  const s = input.trim();
  if (!s) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(s) ? s : `https://${s.replace(/^\/+/, "")}`;
  try {
    const u = new URL(withScheme);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    if (!u.hostname.includes(".") && u.hostname !== "localhost") return null;
    const out = u.toString();
    return out.length <= 2000 && !/\s/.test(out) ? out : null;
  } catch {
    return null;
  }
}

/** "example.com" for showing next to a link. */
export const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
};

/** Most relevant first in each shelf: latest started, latest added, latest finished. */
export function shelf(sources: Source[], status: SourceStatus): Source[] {
  const key = (s: Source) => (status === "reading" ? (s.started_on ?? "") : status === "done" || status === "dropped" ? (s.finished_on ?? s.updated_at) : s.created_at);
  return sources.filter((s) => s.status === status).sort((a, b) => key(b).localeCompare(key(a)) || b.created_at.localeCompare(a.created_at));
}

/** Matches title, author, tags, notes, and the source's highlights. */
export function matches(s: Source, query: string, highlights: Highlight[] = []): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return q.split(/\s+/).every(
    (w) =>
      s.title.toLowerCase().includes(w) ||
      s.author.toLowerCase().includes(w) ||
      s.tags.some((t) => t.toLowerCase().includes(w.replace(/^#/, ""))) ||
      s.notes_md.toLowerCase().includes(w) ||
      highlights.some((h) => h.source_id === s.id && (h.quote.toLowerCase().includes(w) || h.note.toLowerCase().includes(w))),
  );
}

/** Finished per year, and this year's count by kind. */
export function yearStats(sources: Source[], year: number): { total: number; byKind: { kind: SourceKind; count: number }[] } {
  const done = sources.filter((s) => s.status === "done" && s.finished_on?.startsWith(String(year)));
  const byKind = KINDS.map((k) => ({ kind: k.value, count: done.filter((s) => s.kind === k.value).length })).filter((k) => k.count > 0);
  return { total: done.length, byKind };
}

/** "#systems #thinking" or "systems, thinking" → ["systems", "thinking"]. */
export const parseTags = (input: string) => [...new Set(input.split(/[\s,]+/).map((t) => t.replace(/^#/, "").trim().toLowerCase()).filter(Boolean))].slice(0, 20);

/** Yearly goals to pick from: things finished in a year. */
export const YEAR_GOALS = [6, 12, 24, 36, 52];

const yearSpan = (today: string) => {
  const y = Number(today.slice(0, 4));
  const day = daysBetween(`${y}-01-01`, today) + 1;
  const length = daysBetween(`${y}-01-01`, `${y + 1}-01-01`);
  return { day, length, left: length - day + 1 };
};

/**
 * Where a yearly goal stands today: reached, ahead, on pace, or behind with
 * how often one more would get there.
 */
export function goalPace(finished: number, goal: number, today: string): { line: string; tone: "done" | "ahead" | "even" | "behind" } {
  if (finished >= goal) return { line: "Goal reached. Everything from here is a bonus.", tone: "done" };
  const { day, length, left } = yearSpan(today);
  const ahead = finished - (goal * day) / length;
  if (ahead >= 1) return { line: `${Math.round(ahead)} ahead of pace.`, tone: "ahead" };
  if (ahead > -1) return { line: "Right on pace.", tone: "even" };
  const every = left / (goal - finished);
  const days = Math.round(every);
  const how = every < 1 ? "It may not all fit this year, and every one still counts." : days <= 1 ? "One a day gets you there." : every < 14 ? `One every ${days} days gets you there.` : `One every ${Math.round(every / 7)} weeks gets you there.`;
  return { line: `${finished === 0 ? "Nothing finished yet this year." : `${Math.round(-ahead)} behind pace.`} ${how}`, tone: "behind" };
}

/**
 * What to say on finishing something: how long it took, its number this
 * year, and the goal. `goalHit` is true only for the one that reaches it.
 */
export function finishCheer(sources: Source[], finished: Source, goal: number | null, today: string): { title: string; body: string; goalHit: boolean } {
  const n = yearStats(sources, Number(today.slice(0, 4))).total;
  const parts: string[] = [];
  if (finished.started_on && finished.finished_on) {
    const days = daysBetween(finished.started_on, finished.finished_on) + 1;
    parts.push(days === 1 ? "All in one day." : `Took you ${days} days.`);
  }
  if (n > 0) parts.push(`Number ${n} this year.`);
  const goalHit = goal !== null && n === goal;
  if (goal !== null && n > 0) parts.push(goalHit ? `That’s your goal of ${goal} reached!` : n < goal ? `${goal - n} to go for your goal.` : "Past your goal: everything’s a bonus.");
  return { title: `Finished “${finished.title}”`, body: [...parts, "Rate it and keep a highlight while it’s fresh."].join(" "), goalHit };
}
