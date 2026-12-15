import type { Note } from "./db";

export type NoteFilter = { kind: "all" } | { kind: "pinned" } | { kind: "journal" } | { kind: "folder"; name: string };

/** "Tuesday, 15 December 2026": the title of a day's journal note. */
export function journalTitle(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}

const WIKI = /\[\[([^[\]\n]{1,200})\]\]/g;

/** Titles a note links to with [[Title]]. */
export function linksIn(body: string): string[] {
  return [...new Set([...body.matchAll(WIKI)].map((m) => m[1].trim()).filter(Boolean))];
}

const norm = (s: string) => s.trim().toLowerCase();

/** Notes that link to this one by title. */
export function backlinks(note: Note, all: Note[]): Note[] {
  if (!note.title.trim()) return [];
  return all.filter((n) => n.id !== note.id && linksIn(n.body_md).some((t) => norm(t) === norm(note.title)));
}

export const findByTitle = (all: Note[], title: string) => all.find((n) => norm(n.title) === norm(title));

/** [[Title]] → a link the preview can catch; the sanitiser keeps plain #fragments. */
export const wikiToMarkdown = (body: string) => body.replace(WIKI, (_, t: string) => `[${t.trim()}](#note:${encodeURIComponent(t.trim())})`);

export function folders(all: Note[]): string[] {
  return [...new Set(all.map((n) => n.folder).filter(Boolean))].sort((a, b) => a.localeCompare(b));
}

/** Pinned first, then most recently edited. Search matches title, body and tags. */
export function filterNotes(all: Note[], filter: NoteFilter, query: string): Note[] {
  const q = norm(query);
  return all
    .filter((n) =>
      filter.kind === "pinned" ? n.pinned : filter.kind === "journal" ? n.journal_date !== null : filter.kind === "folder" ? n.folder === filter.name : true,
    )
    .filter((n) => !q || `${n.title}\n${n.body_md}\n${n.tags.join(" ")}`.toLowerCase().includes(q))
    .sort((a, b) => {
      if (filter.kind === "journal") return (b.journal_date ?? "").localeCompare(a.journal_date ?? "");
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return b.updated_at.localeCompare(a.updated_at);
    });
}

/** First line of real text, for list previews. */
export function snippet(body: string, max = 120): string {
  const line = body
    .split("\n")
    .map((l) => l.replace(/^#+\s*|^[-*>]\s+|[*_`]/g, "").replace(WIKI, "$1").trim())
    .find(Boolean);
  return line ? (line.length > max ? line.slice(0, max) + "…" : line) : "";
}

// ── Journal ──────────────────────────────────────────────────────────────────
/** Gentle questions for a day's entry; one per day, the same all day. */
export const JOURNAL_PROMPTS = [
  "What’s on your mind right now?",
  "What went better than you expected today?",
  "What’s one thing you’d like to remember about today?",
  "What drained you today, and what gave you energy?",
  "Who made your day a little better?",
  "What are you looking forward to?",
  "What’s something you handled well recently?",
  "What would make tomorrow a good day?",
  "What’s been taking up space in your head?",
  "What did you learn today, about anything?",
  "What are you grateful for, in a small way?",
  "If today had a title, what would it be?",
  "What do you need more of this week? Less of?",
  "What’s a kind thing you could say to yourself today?",
];

const hash = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};

export const journalPrompt = (day: string) => JOURNAL_PROMPTS[hash(`journal-${day}`) % JOURNAL_PROMPTS.length];

const shiftDay = (day: string, { years = 0, months = 0, days = 0 }) => {
  const [y, m, d] = day.split("-").map(Number);
  // The 29th of February a year on is the 28th; the 31st a month back is that month's last day.
  const last = new Date(y + years, m - 1 + months + 1, 0).getDate();
  const t = new Date(y + years, m - 1 + months, Math.min(d, last) + days);
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
};

/** Earlier journal entries worth looking back on: this day in past years, a month ago, a week ago. Only ones with writing. */
export function journalLookback(notes: Pick<Note, "id" | "journal_date" | "body_md">[], today: string): { label: string; note: Pick<Note, "id" | "journal_date" | "body_md"> }[] {
  const byDay = new Map(notes.filter((n) => n.journal_date && n.body_md.trim()).map((n) => [n.journal_date!, n]));
  const out: { label: string; note: Pick<Note, "id" | "journal_date" | "body_md"> }[] = [];
  for (let years = 1; years <= 10; years++) {
    const n = byDay.get(shiftDay(today, { years: -years }));
    if (n) out.push({ label: years === 1 ? "A year ago today" : `${years} years ago today`, note: n });
  }
  const month = byDay.get(shiftDay(today, { months: -1 }));
  if (month) out.push({ label: "A month ago", note: month });
  const week = byDay.get(shiftDay(today, { days: -7 }));
  if (week) out.push({ label: "A week ago", note: week });
  return out;
}
