// PersonalOS data access. Everything is in the `os` schema, readable only by
// the owner with MFA (docs/ARCHITECTURE.md §11). Rows are small and there is
// one user, so screens load whole tables and filter in the browser.
import type { SiteView } from "@/lib/analytics";
import { adminClient, networkProblem } from "@/lib/admin/client";
import { ConflictError } from "@/lib/admin/content";
import type { CalEvent, Calendar, EventException } from "./calendar";
import type { DriveFile, Folder } from "./drive";
import type { FocusSession } from "./focus";
import type { Habit, HabitLog } from "./habits";
import type { Review, StudySession, Subject, Topic } from "./learning";
import type { Highlight, Source } from "./library";
import { LETTER_COLUMNS, type FutureLetter, type LookingForward, type Memory } from "./memories";
import type { Checkin, MindEntry, SupportContact, Worry } from "./mind";
import type { Board, MindMap } from "./mindmap";
import type { Account, Budget, Category, Txn } from "./money";
import type { Recurring } from "./money-plan";
import { every as everyPage, type Pageable } from "./paging";
import type { Boundary, BoundaryLog, Interaction, Person } from "./people";
import type { Item, Place } from "./inventory";
import type { Feed, FeedItem, TryItem } from "./feeds";
import type { PushDevice, Reminder } from "./reminders";
import type { Urge, UrgeLog, UrgePlan } from "./urges";
import type { GoodThing, Identity, LifeValue, SelfTalk, Treat, TreatLog } from "./self";
import type { LifeRating } from "./wheel";
import { withLocalDay } from "./local-day";

export type Color = "gray" | "red" | "orange" | "amber" | "green" | "teal" | "blue" | "violet" | "pink";
export const COLORS: Color[] = ["gray", "red", "orange", "amber", "green", "teal", "blue", "violet", "pink"];

export type TaskStatus = "todo" | "doing" | "done" | "cancelled";
export type Priority = 1 | 2 | 3 | 4;

export type Project = { id: string; name: string; color: Color; sort_order: number; created_at: string; updated_at: string; archived_at: string | null };
export type Task = {
  id: string;
  title: string;
  notes_md: string;
  project_id: string | null;
  status: TaskStatus;
  priority: Priority;
  due_on: string | null;
  due_time: string | null;
  estimate_min: number | null;
  tags: string[];
  completed_at: string | null;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
  // Schema v24 (the tasks core); missing on older databases.
  section_id?: string | null;
  parent_id?: string | null;
  sort_key?: number;
  start_on?: string | null;
  // Schema v26: your own fields, keyed by the field's id.
  fields?: Record<string, FieldValue>;
};
export type TaskSection = { id: string; project_id: string; name: string; sort_key: number; created_at: string; updated_at: string };
export type TaskDep = { task_id: string; blocked_by: string; created_at: string };
export type FieldKind = "text" | "number" | "select" | "date" | "checkbox";
export type FieldValue = string | number | boolean;
export type TaskField = { id: string; name: string; kind: FieldKind; options: string[]; sort_key: number; created_at: string; updated_at: string };
export type RuleTrigger = "created" | "completed" | "status" | "field";
export type RuleAction =
  | { type: "set_status"; value: TaskStatus }
  | { type: "set_priority"; value: Priority }
  | { type: "add_tag" | "remove_tag"; value: string }
  | { type: "set_field"; field: string; value: FieldValue | null }
  | { type: "set_due"; value: string }
  | { type: "move_project"; value: string | null }
  | { type: "create_task"; title: string; due?: string };
export type TaskRule = { id: string; name: string; enabled: boolean; trigger: RuleTrigger; trigger_value: string; condition: string; actions: RuleAction[]; project_id: string | null; runs: number; last_run_at: string | null; sort_key: number; created_at: string; updated_at: string };
export type TaskLayout = "list" | "table" | "board" | "timeline";
export type TaskGroupBy = "none" | "status" | "priority" | "project" | "section" | "due" | `field:${string}`;
export type TaskSortBy = "manual" | "due" | "start" | "priority" | "created" | "title";
export type TaskView = { id: string; name: string; layout: TaskLayout; query: string; group_by: TaskGroupBy; sort_by: TaskSortBy; project_id: string | null; sort_key: number; created_at: string; updated_at: string };
export type Note = {
  id: string;
  title: string;
  body_md: string;
  folder: string;
  tags: string[];
  pinned: boolean;
  journal_date: string | null;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
};

type Tables = { projects: Project; tasks: Task; task_sections: TaskSection; task_views: TaskView; task_fields: TaskField; task_rules: TaskRule; notes: Note; habits: Habit; calendars: Calendar; events: CalEvent; event_exceptions: EventException; accounts: Account; categories: Category; transactions: Txn; recurring: Recurring; budgets: Budget; focus_sessions: FocusSession; sources: Source; highlights: Highlight; subjects: Subject; topics: Topic; reviews: Review; study_sessions: StudySession; reminders: Reminder; push_subscriptions: PushDevice; checkins: Checkin; mind_entries: MindEntry; worries: Worry; support_contacts: SupportContact; self_talk: SelfTalk; good_things: GoodThing; treats: Treat; treat_logs: TreatLog; life_values: LifeValue; identities: Identity; files: DriveFile; folders: Folder; memories: Memory; looking_forward: LookingForward; future_letters: FutureLetter; people: Person; interactions: Interaction; boundaries: Boundary; boundary_logs: BoundaryLog; urges: Urge; urge_plans: UrgePlan; urge_logs: UrgeLog; boards: Board; mindmaps: MindMap; places: Place; items: Item; feeds: Feed; feed_items: FeedItem; try_list: TryItem; life_ratings: LifeRating };
type Name = keyof Tables;

/** Thrown when the database can't serve PersonalOS yet; `fix` says what to do. */
export class OsSetupError extends Error {
  constructor(
    message: string,
    public fix: string,
  ) {
    super(message);
  }
}

type PgError = { code?: string; message: string };

function raise(error: PgError | null): void {
  if (!error) return;
  if (error.code === "PGRST106")
    throw new OsSetupError("The database doesn’t share the os schema yet.", "In Supabase, open Settings → Data API → Exposed schemas, add os, and save.");
  if (error.code === "42P01" || error.code === "PGRST205")
    throw new OsSetupError(
      "This PersonalOS module’s tables aren’t in the database yet.",
      "Site overview shows your database’s schema version. In the repository, run npm run db:sql -- --since <that version>, and run the file it writes in the Supabase SQL editor.",
    );
  throw Object.assign(new Error(error.message), { code: error.code });
}

const os = async () => (await adminClient()).schema("os");

const every = <T>(query: () => Pageable) => everyPage<T>(query, raise);

/** Every row that isn't archived, newest first. */
export async function listAll<N extends Name>(name: N): Promise<Tables[N][]> {
  const db = await os();
  return every(() => db.from(name).select("*", { count: "exact" }).is("archived_at", null).order("created_at", { ascending: false }).order("id"));
}

/** Every row of a table that has no archive state (events, skips). */
export async function listRows<N extends "task_sections" | "task_views" | "task_fields" | "task_rules" | "events" | "event_exceptions" | "transactions" | "recurring" | "budgets" | "focus_sessions" | "highlights" | "reviews" | "study_sessions" | "reminders" | "push_subscriptions" | "checkins" | "mind_entries" | "worries" | "support_contacts" | "self_talk" | "good_things" | "treat_logs" | "files" | "folders" | "memories" | "looking_forward" | "interactions" | "boundary_logs" | "urge_plans" | "urge_logs" | "places" | "feeds" | "feed_items" | "try_list" | "life_ratings">(name: N): Promise<Tables[N][]> {
  const db = await os();
  return every(() => db.from(name).select("*", { count: "exact" }).order("id"));
}

export async function insertRow<N extends Name>(name: N, row: Partial<Tables[N]>): Promise<Tables[N]> {
  const { data, error } = await (await os()).from(name).insert(withLocalDay(name, row) as never).select("*");
  raise(error);
  return data![0] as Tables[N];
}

/**
 * Updates a row. With `loadedAt`, only if nobody changed it since (for long
 * edits like note bodies); quick toggles skip that check.
 */
export async function updateRow<N extends Name>(name: N, id: string, patch: Partial<Tables[N]>, loadedAt?: string): Promise<Tables[N]> {
  let q = (await os()).from(name).update(patch as never).eq("id", id);
  if (loadedAt) q = q.eq("updated_at", loadedAt);
  const { data, error } = await q.select("*");
  raise(error);
  if (!data?.length) throw new ConflictError();
  return data[0] as Tables[N];
}

/** Every "blocked by" link between tasks. */
export async function listTaskDeps(): Promise<TaskDep[]> {
  const db = await os();
  return every(() => db.from("task_deps").select("*", { count: "exact" }).order("task_id").order("blocked_by"));
}

export async function addTaskDep(task_id: string, blocked_by: string): Promise<TaskDep> {
  const { data, error } = await (await os()).from("task_deps").insert({ task_id, blocked_by } as never).select("*");
  raise(error);
  return data![0] as TaskDep;
}

export async function removeTaskDep(task_id: string, blocked_by: string): Promise<void> {
  const { error } = await (await os()).from("task_deps").delete().eq("task_id", task_id).eq("blocked_by", blocked_by);
  raise(error);
}

/** Daily page-view counts from `since` (YYYY-MM-DD, UTC) on. */
export async function listSiteViews(since: string): Promise<SiteView[]> {
  const db = await os();
  return every(() => db.from("site_views").select("*", { count: "exact" }).gte("day", since).order("day").order("path").order("referrer"));
}

/** Habit logs from `since` (YYYY-MM-DD) on. Logs have no archive state. */
export async function listHabitLogs(since: string): Promise<HabitLog[]> {
  const db = await os();
  return every(() => db.from("habit_logs").select("*", { count: "exact" }).gte("day", since).order("id"));
}

/** Sets a day's value for a habit; 0 removes the log. */
export async function setHabitLog(habitId: string, day: string, value: number): Promise<HabitLog | null> {
  const db = await os();
  if (value <= 0) {
    const { error } = await db.from("habit_logs").delete().eq("habit_id", habitId).eq("day", day);
    raise(error);
    return null;
  }
  const { data, error } = await db.from("habit_logs").upsert({ habit_id: habitId, day, value } as never, { onConflict: "habit_id,day" }).select("*");
  raise(error);
  return data![0] as HabitLog;
}

/** A day's life-wheel ratings in one request; rating an area again that day replaces it. */
export async function saveLifeRatings(rows: { day: string; area: string; score: number }[]): Promise<LifeRating[]> {
  const { data, error } = await (await os()).from("life_ratings").upsert(rows as never, { onConflict: "day,area" }).select("*");
  raise(error);
  return (data ?? []) as LifeRating[];
}

/** Several rows in one request: one statement, so all or none are saved (transfers, imports). */
export async function insertRows<N extends Name>(name: N, rows: Partial<Tables[N]>[]): Promise<Tables[N][]> {
  const { data, error } = await (await os()).from(name).insert(rows.map((r) => withLocalDay(name, r)) as never).select("*");
  raise(error);
  return (data ?? []) as Tables[N][];
}

/** Sets a category's budget for a month; 0 removes it. */
export async function setBudget(categoryId: string, month: string, amount: string | null): Promise<Budget | null> {
  const db = await os();
  if (!amount) {
    const { error } = await db.from("budgets").delete().eq("category_id", categoryId).eq("month", month);
    raise(error);
    return null;
  }
  const { data, error } = await db.from("budgets").upsert({ category_id: categoryId, month, amount } as never, { onConflict: "category_id,month" }).select("*");
  raise(error);
  return data![0] as Budget;
}

export async function deleteRow(name: Name, id: string): Promise<void> {
  const { error } = await (await os()).from(name).delete().eq("id", id);
  raise(error);
}

export function explainOsError(e: unknown): { message: string; fix?: string } {
  if (e instanceof OsSetupError) return { message: e.message, fix: e.fix };
  if (e instanceof ConflictError) return { message: "This changed in another tab or device. Reload to see the latest." };
  const err = e as PgError;
  if (err.code === "23505") return { message: "There’s already one of those (a journal entry for that day, or a focus session already running?)." };
  if (err.code === "23514") return { message: "The database refused a value: check lengths, priority and dates." };
  if (err.code === "42501" || err.code === "PGRST301") return { message: "Your session can’t do that. Sign in again with your code." };
  return (err.message && networkProblem(err.message)) || { message: err.message ?? "Something went wrong. Try again." };
}

/**
 * Every row of a table for "Export my data", archived rows included, ordered
 * by its key. A table that isn't in the database yet comes back as missing.
 */
export async function exportTable(t: { schema: "public" | "os"; name: string; key: string }): Promise<{ rows: Record<string, unknown>[] } | { missing: true }> {
  const client = await adminClient();
  const db = t.schema === "os" ? client.schema("os") : client;
  try {
    // A key can be several columns ("day,path,referrer"): pages need a stable, unique order.
    const keys = t.key.split(",");
    return {
      rows: await every<Record<string, unknown>>(() => {
        let q = db.from(t.name as never).select("*", { count: "exact" }).order(keys[0]);
        for (const k of keys.slice(1)) q = q.order(k);
        return q;
      }),
    };
  } catch (e) {
    if (e instanceof OsSetupError) return { missing: true };
    throw e;
  }
}

/** Saves this device's push subscription; the same endpoint again just updates its keys. */
export async function saveDevice(row: Pick<PushDevice, "endpoint" | "p256dh" | "auth" | "label">): Promise<PushDevice> {
  const { data, error } = await (await os()).from("push_subscriptions").upsert(row as never, { onConflict: "endpoint" }).select("*");
  raise(error);
  return data![0] as PushDevice;
}

/** Saves the day's check-in: one per day, so a second save that day updates it. */
export async function saveCheckin(row: Pick<Checkin, "day" | "mood" | "energy" | "feelings" | "note">): Promise<Checkin> {
  const { data, error } = await (await os()).from("checkins").upsert(row as never, { onConflict: "day" }).select("*");
  raise(error);
  return data![0] as Checkin;
}

/** Letters to future you, without their bodies: a sealed letter's text never reaches the screen. */
export async function listLetters(): Promise<FutureLetter[]> {
  const db = await os();
  return every(() => db.from("future_letters").select(LETTER_COLUMNS, { count: "exact" }).order("id"));
}

export async function sealLetter(row: { subject: string; body: string; open_on: string; written_on: string }): Promise<FutureLetter> {
  const { data, error } = await (await os()).from("future_letters").insert(withLocalDay("future_letters", row) as never).select(LETTER_COLUMNS);
  raise(error);
  return data![0] as unknown as FutureLetter;
}

/** Opens a letter whose day has come (the database refuses earlier) and returns its text. */
export async function openLetter(id: string, alreadyOpen: boolean): Promise<{ letter: FutureLetter; body: string }> {
  const db = await os();
  const q = alreadyOpen ? db.from("future_letters").select(`${LETTER_COLUMNS},body`).eq("id", id) : db.from("future_letters").update({ opened_at: new Date().toISOString() } as never).eq("id", id).select(`${LETTER_COLUMNS},body`);
  const { data, error } = await q;
  raise(error);
  if (!data?.length) throw new Error("That letter isn’t there any more.");
  const { body, ...letter } = data[0] as unknown as FutureLetter & { body: string };
  return { letter, body };
}

/** One row by id, or null when it isn't there (deleted, or never was). */
export async function getRow<N extends Name>(name: N, id: string): Promise<Tables[N] | null> {
  const { data, error } = await (await os()).from(name).select("*").eq("id", id);
  raise(error);
  return (data?.[0] as Tables[N]) ?? null;
}

/** Boards and maps for a list: titles and dates, without the drawings themselves (which can be megabytes). */
export async function listTitles(name: "boards" | "mindmaps"): Promise<{ id: string; title: string; created_at: string; updated_at: string }[]> {
  const db = await os();
  return every(() => db.from(name).select("id,title,created_at,updated_at", { count: "exact" }).is("archived_at", null).order("id"));
}
