// "Export my data": every table the owner can read, as one JSON file or a CSV
// per table, built in the browser. Nothing is uploaded anywhere.

export type ExportTable = { schema: "public" | "os"; name: string; label: string; group: string; key: string };

export const EXPORT_TABLES: ExportTable[] = [
  { schema: "public", name: "posts", label: "Posts", group: "Site", key: "id" },
  { schema: "public", name: "projects", label: "Projects (work)", group: "Site", key: "id" },
  { schema: "public", name: "site_documents", label: "Pages and settings", group: "Site", key: "key" },
  { schema: "public", name: "messages", label: "Messages", group: "Site", key: "id" },
  { schema: "os", name: "projects", label: "Task projects", group: "Tasks", key: "id" },
  { schema: "os", name: "task_sections", label: "Task sections", group: "Tasks", key: "id" },
  { schema: "os", name: "tasks", label: "Tasks", group: "Tasks", key: "id" },
  { schema: "os", name: "task_deps", label: "Task dependencies", group: "Tasks", key: "task_id,blocked_by" },
  { schema: "os", name: "task_views", label: "Saved task views", group: "Tasks", key: "id" },
  { schema: "os", name: "task_fields", label: "Task fields", group: "Tasks", key: "id" },
  { schema: "os", name: "task_rules", label: "Task rules", group: "Tasks", key: "id" },
  { schema: "os", name: "notes", label: "Notes", group: "Notes", key: "id" },
  { schema: "os", name: "habits", label: "Habits", group: "Habits", key: "id" },
  { schema: "os", name: "habit_logs", label: "Habit check-ins", group: "Habits", key: "id" },
  { schema: "os", name: "calendars", label: "Calendars", group: "Calendar", key: "id" },
  { schema: "os", name: "events", label: "Events", group: "Calendar", key: "id" },
  { schema: "os", name: "event_exceptions", label: "Skipped occurrences", group: "Calendar", key: "id" },
  { schema: "os", name: "accounts", label: "Accounts", group: "Money", key: "id" },
  { schema: "os", name: "categories", label: "Categories", group: "Money", key: "id" },
  { schema: "os", name: "recurring", label: "Recurring", group: "Money", key: "id" },
  { schema: "os", name: "transactions", label: "Transactions", group: "Money", key: "id" },
  { schema: "os", name: "budgets", label: "Budgets", group: "Money", key: "id" },
  { schema: "os", name: "focus_sessions", label: "Focus sessions", group: "Focus", key: "id" },
  { schema: "os", name: "sources", label: "Library items", group: "Library", key: "id" },
  { schema: "os", name: "highlights", label: "Highlights", group: "Library", key: "id" },
  { schema: "os", name: "subjects", label: "Subjects", group: "Learning", key: "id" },
  { schema: "os", name: "topics", label: "Topics", group: "Learning", key: "id" },
  { schema: "os", name: "reviews", label: "Reviews", group: "Learning", key: "id" },
  { schema: "os", name: "study_sessions", label: "Study sessions", group: "Learning", key: "id" },
  { schema: "os", name: "reminders", label: "Reminders", group: "Reminders", key: "id" },
  { schema: "os", name: "checkins", label: "Check-ins", group: "Mind", key: "id" },
  { schema: "os", name: "mind_entries", label: "Mind tool entries", group: "Mind", key: "id" },
  { schema: "os", name: "worries", label: "Worries", group: "Mind", key: "id" },
  { schema: "os", name: "support_contacts", label: "Support contacts", group: "Mind", key: "id" },
  { schema: "os", name: "self_talk", label: "Kind self-talk", group: "Mind", key: "id" },
  { schema: "os", name: "good_things", label: "Good things, wins and kind words", group: "Mind", key: "id" },
  { schema: "os", name: "treats", label: "Treats", group: "Mind", key: "id" },
  { schema: "os", name: "treat_logs", label: "Treats had", group: "Mind", key: "id" },
  { schema: "os", name: "life_values", label: "Values", group: "Mind", key: "id" },
  { schema: "os", name: "identities", label: "Who you want to be", group: "Mind", key: "id" },
  { schema: "os", name: "life_ratings", label: "Life wheel ratings", group: "Mind", key: "id" },
  { schema: "os", name: "memories", label: "Memories", group: "Mind", key: "id" },
  { schema: "os", name: "future_letters", label: "Letters to future you (including sealed ones)", group: "Mind", key: "id" },
  { schema: "os", name: "looking_forward", label: "Looking forward to", group: "Mind", key: "id" },
  { schema: "os", name: "people", label: "People", group: "People", key: "id" },
  { schema: "os", name: "interactions", label: "Time with people", group: "People", key: "id" },
  { schema: "os", name: "boundaries", label: "Boundaries", group: "Mind", key: "id" },
  { schema: "os", name: "boundary_logs", label: "Boundary moments", group: "Mind", key: "id" },
  { schema: "os", name: "urges", label: "Urges", group: "Mind", key: "id" },
  { schema: "os", name: "urge_plans", label: "If-then plans", group: "Mind", key: "id" },
  { schema: "os", name: "urge_logs", label: "Urge log", group: "Mind", key: "id" },
  { schema: "os", name: "boards", label: "Whiteboards (drawings; pictures are in Drive)", group: "Grow", key: "id" },
  { schema: "os", name: "mindmaps", label: "Mind maps", group: "Grow", key: "id" },
  { schema: "os", name: "feeds", label: "Feeds", group: "Discover", key: "id" },
  { schema: "os", name: "feed_items", label: "Feed items (read and saved)", group: "Discover", key: "id" },
  { schema: "os", name: "try_list", label: "Things to try", group: "Discover", key: "id" },
  { schema: "os", name: "site_views", label: "Site page views (daily counts)", group: "Analytics", key: "day,path,referrer" },
  { schema: "os", name: "places", label: "Inventory places", group: "Inventory", key: "id" },
  { schema: "os", name: "items", label: "Inventory (photos and receipts are in Drive)", group: "Inventory", key: "id" },
  { schema: "os", name: "folders", label: "Drive folders", group: "Drive", key: "id" },
  { schema: "os", name: "files", label: "Drive files (names and details; the files themselves download from Drive)", group: "Drive", key: "id" },
];

/** "os.tasks", "public.posts": unique, and what the JSON file is keyed by. */
export const tableId = (t: Pick<ExportTable, "schema" | "name">) => `${t.schema}.${t.name}`;

export type Exported = { rows: Record<string, unknown>[] } | { missing: true };

export function buildExport(results: Record<string, Exported>, schemaVersion: number | null, now = new Date()) {
  const tables: Record<string, Record<string, unknown>[]> = {};
  const missing: string[] = [];
  for (const [id, r] of Object.entries(results)) {
    if ("missing" in r) missing.push(id);
    else tables[id] = r.rows;
  }
  return {
    format: "personalos-export",
    version: 1,
    exported_at: now.toISOString(),
    schema_version: schemaVersion,
    // Tables the database doesn't have yet (migration not run), so they aren't empty by mistake.
    missing,
    counts: Object.fromEntries(Object.entries(tables).map(([id, rows]) => [id, rows.length])),
    tables,
  };
}

const NUMBER = /^-?\d+(\.\d+)?$/;
/**
 * One CSV cell. Text that a spreadsheet would run as a formula (starting with
 * = + - @, tab or CR) gets a leading ' so opening the file can't execute it;
 * plain numbers like -42.00 are left alone.
 */
export function csvCell(v: unknown): string {
  if (v === null || v === undefined) return "";
  let s = typeof v === "object" ? JSON.stringify(v) : String(v);
  if (/^[=+\-@\t\r]/.test(s) && !NUMBER.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) || s !== s.trim() ? `"${s.replace(/"/g, '""')}"` : s;
}

/** RFC 4180 CSV with a header row (columns in first-seen order), CRLF line ends and a BOM so Excel reads UTF-8. */
export function toCsv(rows: Record<string, unknown>[]): string {
  const cols: string[] = [];
  for (const r of rows) for (const k of Object.keys(r)) if (!cols.includes(k)) cols.push(k);
  const lines = [cols.map(csvCell).join(","), ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(","))];
  return `﻿${lines.join("\r\n")}\r\n`;
}

export const exportFilename = (what: string, ext: "json" | "csv", now = new Date()) => {
  const d = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  return `${what.replace(/[^a-z0-9_.-]+/gi, "-")}-${d}.${ext}`;
};
