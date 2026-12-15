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
