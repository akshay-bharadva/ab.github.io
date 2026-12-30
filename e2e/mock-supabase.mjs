// A tiny stand-in for Supabase's REST API, for end-to-end tests of live mode.
// Answers the URLs supabase-js calls (/rest/v1/<table>, /rest/v1/rpc/<fn>),
// with CORS, from in-memory rows you can change while it runs:
//   POST /__control/publish  {slug,title,excerpt,body_md}  → add/replace a published post
//   POST /__control/touch    {slug,title}                  → edit a post (new updated_at)
//   POST /__control/down     / /__control/up               → simulate an outage
//   POST /__control/owner    {configured:boolean}          → toggle the app.owner row
//   GET  /__control/storage                                → objects in the os-files bucket
//   GET  /__fixtures/feed.xml, /__fixtures/blog/            → a feed, and a page that links to an Atom feed
//   POST /__control/feed     {items:number}                 → how many items feed.xml has (default 3)
//   POST /__control/views    {rows:[{day,path,referrer,views}]} → add past page-view counts
// Auth (GoTrue) for the admin flow: two accounts, unsigned JWTs carrying
// `aal`, TOTP enrolment, and a fixed valid code (VALID_TOTP).
import http from "node:http";
import { createHash, randomUUID } from "node:crypto";

export const VALID_TOTP = "246810";
const ACCOUNTS = {
  "owner@example.com": { id: "00000000-0000-0000-0000-00000000000a", password: "correct horse battery" },
  "stranger@example.com": { id: "00000000-0000-0000-0000-00000000000b", password: "correct horse battery" },
};
const auth = {
  ownerConfigured: true,
  factors: new Map(), // userId -> [{id, friendly_name, factor_type, status, created_at, updated_at}]
  sessions: new Map(), // access_token -> {sub, aal}
};
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
function issue(sub, aal) {
  const now = Math.floor(Date.now() / 1000);
  const token = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({
    sub,
    aal,
    amr: [{ method: aal === "aal2" ? "totp" : "password", timestamp: now }],
    role: "authenticated",
    exp: now + 3600,
    iat: now,
    session_id: randomUUID(),
  })}.mock-signature`;
  auth.sessions.set(token, { sub, aal });
  return {
    access_token: token,
    token_type: "bearer",
    expires_in: 3600,
    expires_at: now + 3600,
    refresh_token: randomUUID(),
    user: userJson(sub),
  };
}
function userJson(sub) {
  const email = Object.keys(ACCOUNTS).find((e) => ACCOUNTS[e].id === sub);
  return { id: sub, aud: "authenticated", role: "authenticated", email, factors: auth.factors.get(sub) ?? [], app_metadata: {}, user_metadata: {}, created_at: "2026-12-01T00:00:00Z" };
}
const bearer = (req) => auth.sessions.get((req.headers.authorization ?? "").replace(/^Bearer /i, ""));

const port = Number(process.env.PORT ?? 54321);
let down = false;
let lastBackup = null;
let osExposed = true; // Settings → Data API → Exposed schemas includes "os"

const post = (slug, title, body_md, at = new Date().toISOString()) => ({
  id: randomUUID(),
  created_at: at,
  slug,
  title,
  subtitle: null,
  excerpt: `Excerpt for ${title}`,
  status: "published",
  published_at: "2026-12-01T00:00:00+00:00",
  content_updated_on: null,
  tags: ["live"],
  featured: false,
  canonical_url: null,
  toc: true,
  body_md,
  updated_at: at,
});

const db = {
  posts: [post("hello-db", "Hello from the database", "## Built version\n\nThis text was in the database at build time.", "2026-12-01T10:00:00+00:00")],
  projects: [],
  site_documents: [],
  messages: [],
  // PersonalOS (schema "os"): owner with MFA only, see 20261211000100_os_tasks_notes.sql.
  "os.projects": [],
  "os.tasks": [],
  "os.task_sections": [],
  "os.task_deps": [],
  "os.task_views": [],
  "os.task_fields": [],
  "os.task_rules": [],
  "os.notes": [],
  "os.habits": [],
  "os.habit_logs": [],
  "os.calendars": [],
  "os.events": [],
  "os.event_exceptions": [],
  "os.accounts": [],
  "os.categories": [],
  "os.transactions": [],
  "os.recurring": [],
  "os.life_ratings": [],
  "os.budgets": [],
  "os.focus_sessions": [],
  "os.sources": [],
  "os.highlights": [],
  "os.subjects": [],
  "os.topics": [],
  "os.reviews": [],
  "os.study_sessions": [],
  "os.reminders": [],
  "os.push_subscriptions": [],
  "os.checkins": [],
  "os.mind_entries": [],
  "os.worries": [],
  "os.support_contacts": [],
  "os.self_talk": [],
  "os.good_things": [],
  "os.treats": [],
  "os.treat_logs": [],
  "os.life_values": [],
  "os.identities": [],
  "os.folders": [],
  "os.files": [],
  "os.memories": [],
  "os.future_letters": [],
  "os.looking_forward": [],
  "os.people": [],
  "os.interactions": [],
  "os.boundaries": [],
  "os.boundary_logs": [],
  "os.urges": [],
  "os.urge_plans": [],
  "os.urge_logs": [],
  "os.boards": [],
  "os.mindmaps": [],
  "os.feeds": [],
  "os.feed_items": [],
  "os.try_list": [],
  "os.places": [],
  "os.items": [],
  "os.site_views": [],
};
// Like extract(epoch from clock_timestamp()): later rows sort after earlier ones.
let lastKey = 0;
const sortKey = () => (lastKey = Math.max(Date.now() / 1000, lastKey + 1e-6));
const OS_DEFAULTS = {
  "os.projects": () => ({ color: "gray", sort_order: 0, archived_at: null }),
  "os.tasks": () => ({ notes_md: "", project_id: null, status: "todo", priority: 4, due_on: null, due_time: null, estimate_min: null, tags: [], completed_at: null, archived_at: null, section_id: null, parent_id: null, start_on: null, fields: {}, sort_key: sortKey() }),
  "os.task_sections": () => ({ sort_key: sortKey() }),
  "os.task_views": () => ({ layout: "list", query: "", group_by: "none", sort_by: "manual", project_id: null, sort_key: sortKey() }),
  "os.task_fields": () => ({ options: [], sort_key: sortKey() }),
  "os.task_rules": () => ({ enabled: true, trigger_value: "", condition: "", project_id: null, runs: 0, last_run_at: null, sort_key: sortKey() }),
  "os.habits": () => ({ color: "green", cadence: "daily", times_per_week: 3, target: 1, unit: "", sort_order: 0, archived_at: null }),
  "os.habit_logs": () => ({ value: 1 }),
  "os.calendars": () => ({ color: "blue", visible: true, sort_order: 0, archived_at: null }),
  "os.events": () => ({ all_day: false, starts_at: null, ends_at: null, start_on: null, end_on: null, location: "", notes: "", rrule: null }),
  "os.event_exceptions": () => ({}),
  "os.accounts": () => ({ type: "checking", institution: "", opening_balance: 0, sort_order: 0, archived_at: null }),
  "os.categories": () => ({ kind: "expense", color: "gray", sort_order: 0, archived_at: null }),
  "os.transactions": () => ({ payee: "", category_id: null, note: "", transfer_id: null, recurring_id: null }),
  "os.life_ratings": () => ({ note: "" }),
  "os.recurring": () => ({ category_id: null, note: "", cadence: "monthly", every: 1, end_on: null, paused: false }),
  "os.budgets": () => ({}),
  "os.sources": () => ({ kind: "book", author: "", url: null, status: "want", rating: null, started_on: null, finished_on: null, tags: [], notes_md: "", archived_at: null }),
  "os.highlights": () => ({ note: "", location: "" }),
  "os.subjects": () => ({ color: "blue", sort_order: 0, archived_at: null }),
  "os.topics": () => ({ notes_md: "", status: "learning", confidence: null, due_on: new Date().toISOString().slice(0, 10), interval_days: 0, ease: 2.5, reps: 0, lapses: 0, archived_at: null }),
  "os.reviews": () => ({ reviewed_at: new Date().toISOString() }),
  "os.reminders": () => ({ body: "", url: "/admin/", time: "09:00", days: [1, 2, 3, 4, 5, 6, 7], once_at: null, tz: "UTC", enabled: true, last_sent_at: null }),
  "os.checkins": () => ({ energy: null, feelings: [], note: "" }),
  "os.mind_entries": () => ({ thought: "", before: null, after: null, data: {} }),
  "os.worries": () => ({ status: "parked", task_id: null, note: "", resolved_at: null }),
  "os.support_contacts": () => ({ detail: "", kind: "friend", sort_order: 0 }),
  "os.self_talk": () => ({ harsh: "", pinned: false }),
  "os.good_things": () => ({ kind: "good", day: new Date().toISOString().slice(0, 10), source: "" }),
  "os.treats": () => ({ minutes: 15, cost: 0, energy: 1, sort_order: 0, archived_at: null }),
  "os.treat_logs": () => ({ treat_id: null, day: new Date().toISOString().slice(0, 10), note: "" }),
  "os.life_values": () => ({ why: "", sort_order: 0, archived_at: null }),
  "os.identities": () => ({ value_id: null, habit_id: null, sort_order: 0, archived_at: null }),
  "os.folders": () => ({ parent_id: null }),
  "os.memories": () => ({ day: new Date().toISOString().slice(0, 10), body: "", photo_ids: [] }),
  "os.future_letters": () => ({ written_on: new Date().toISOString().slice(0, 10), opened_at: null }),
  "os.boards": () => ({ title: "Untitled board", scene: { elements: [], appState: {} }, files: {}, archived_at: null }),
  "os.mindmaps": () => ({ title: "Untitled map", nodes: [], archived_at: null }),
  "os.places": () => ({ parent_id: null, sort_order: 0 }),
  "os.feeds": () => ({ title: "", site_url: null, folder: "", etag: null, last_modified: null, last_fetched_at: null, last_ok_at: null, error: "" }),
  "os.feed_items": () => ({ url: null, title: "", author: "", summary: "", published_at: null, read_at: null, saved_at: null, source_id: null }),
  "os.try_list": () => ({ kind: "other", where_text: "", url: null, notes: "", status: "want", done_on: null, memory_id: null }),
  "os.items": () => ({ place_id: null, category: "", quantity: 1, unit: "", min_quantity: null, photo_id: null, receipt_id: null, price: null, currency: null, bought_on: null, warranty_until: null, lent_to: null, lent_on: null, buy_task_id: null, notes: "", archived_at: null }),
  "os.urges": () => ({ goal: "quit", started_on: new Date().toISOString().slice(0, 10), reasons: "", plan: "", sort_order: 0, archived_at: null }),
  "os.urge_plans": () => ({ sort_order: 0 }),
  "os.urge_logs": () => ({ at: new Date().toISOString(), after: null, acted: false, trigger: "", place: "", feeling: "", helped: "", surfed_seconds: null, plan_id: null, note: "" }),
  "os.people": () => ({ relation: "", contact: "", birth_month: null, birth_day: null, birth_year: null, reach_every_days: null, notes: "", archived_at: null }),
  "os.interactions": () => ({ day: new Date().toISOString().slice(0, 10), kind: "met", feeling: null, initiated: null, note: "" }),
  "os.boundaries": () => ({ why: "", script: "", sort_order: 0, archived_at: null }),
  "os.boundary_logs": () => ({ boundary_id: null, person_id: null, day: new Date().toISOString().slice(0, 10), what_happened: "", feeling: null, next_time: "" }),
  "os.looking_forward": () => ({ day: null, done_at: null, memory_id: null }),
  "os.files": () => ({ folder_id: null, mime: "application/octet-stream", size: 0, width: null, height: null, status: "uploading", note: "" }),
  "os.push_subscriptions": () => ({ label: "", last_sent_at: null, failures: 0 }),
  "os.study_sessions": () => ({ studied_on: new Date().toISOString().slice(0, 10), note: "" }),
  "os.focus_sessions": () => ({ task_id: null, kind: "pomodoro", started_at: new Date().toISOString(), ended_at: null, note: "" }),
  "os.notes": () => ({ title: "", body_md: "", folder: "", tags: [], pinned: false, journal_date: null, archived_at: null }),
};

// ── PostgREST-ish table access with the same rules as the migrations ──
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const PUBLIC_READ = { "os.site_views": () => false, "os.task_fields": () => false, "os.task_rules": () => false, "os.feeds": () => false, "os.feed_items": () => false, "os.try_list": () => false, "os.places": () => false, "os.items": () => false, "os.boards": () => false, "os.mindmaps": () => false, "os.urges": () => false, "os.urge_plans": () => false, "os.urge_logs": () => false, "os.people": () => false, "os.interactions": () => false, "os.boundaries": () => false, "os.boundary_logs": () => false, "os.memories": () => false, "os.future_letters": () => false, "os.looking_forward": () => false, "os.folders": () => false, "os.files": () => false, "os.self_talk": () => false, "os.good_things": () => false, "os.treats": () => false, "os.treat_logs": () => false, "os.life_values": () => false, "os.identities": () => false, "os.checkins": () => false, "os.mind_entries": () => false, "os.worries": () => false, "os.support_contacts": () => false, "os.reminders": () => false, "os.push_subscriptions": () => false, "os.subjects": () => false, "os.topics": () => false, "os.reviews": () => false, "os.study_sessions": () => false, "os.sources": () => false, "os.highlights": () => false, "os.focus_sessions": () => false, "os.accounts": () => false, "os.categories": () => false, "os.transactions": () => false, "os.recurring": () => false, "os.life_ratings": () => false, "os.budgets": () => false, "os.calendars": () => false, "os.events": () => false, "os.event_exceptions": () => false, "os.habits": () => false, "os.habit_logs": () => false, "os.projects": () => false, "os.tasks": () => false, "os.task_sections": () => false, "os.task_deps": () => false, "os.task_views": () => false, "os.notes": () => false, posts: (r) => r.status === "published", projects: (r) => r.status === "published", site_documents: () => true, messages: () => false };
const isOwnerReq = (req) => {
  const s = bearer(req);
  return Boolean(s && auth.ownerConfigured && s.sub === ACCOUNTS["owner@example.com"].id && s.aal === "aal2");
};
function matches(query) {
  const tests = [];
  for (const [k, v] of query) {
    if (["select", "order", "limit", "offset", "columns", "on_conflict"].includes(k)) continue;
    if (v.startsWith("eq.")) tests.push((r) => String(r[k]) === v.slice(3));
    else if (v.startsWith("neq.")) tests.push((r) => String(r[k]) !== v.slice(4));
    else if (v.startsWith("gte.")) tests.push((r) => String(r[k]) >= v.slice(4));
    else if (v.startsWith("lte.")) tests.push((r) => String(r[k]) <= v.slice(4));
    else if (v === "is.null") tests.push((r) => r[k] === null || r[k] === undefined);
    else if (v === "not.is.null") tests.push((r) => r[k] !== null && r[k] !== undefined);
  }
  return (r) => tests.every((t) => t(r));
}
function project(rows, query) {
  const cols = query.get("select");
  if (!cols || cols === "*") return rows;
  const keep = cols.split(",");
  return rows.map((r) => Object.fromEntries(keep.filter((c) => c in r).map((c) => [c, r[c]])));
}
const MAX_ROWS = 1000;
function ordered(rows, query) {
  const o = query.get("order");
  let out = [...rows];
  if (o) {
    // "created_at.desc,id.asc": compare by each key in turn.
    const keys = o.split(",").map((part) => {
      const [col, dir] = part.split(".");
      return { col, sign: dir === "desc" ? -1 : 1 };
    });
    const cmp = (a, b) => (String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0);
    out.sort((a, b) => {
      for (const k of keys) {
        const c = cmp(a[k.col], b[k.col]) * k.sign;
        if (c) return c;
      }
      return 0;
    });
  }
  const offset = Number(query.get("offset")) || 0;
  const limit = Number(query.get("limit"));
  // Like Supabase's default max_rows: never more than 1000 rows in one answer.
  return out.slice(offset, offset + Math.min(limit || MAX_ROWS, MAX_ROWS));
}
const DOC_KEYS = ["site", "home", "about", "now", "uses"];
/** Like the os.source_dates() trigger: dates follow the status. */
function sourceDates(row, oldStatus) {
  if (oldStatus !== null && oldStatus === row.status) return;
  const today = new Date().toISOString().slice(0, 10);
  if (row.status === "want") Object.assign(row, { started_on: null, finished_on: null });
  else if (row.status === "reading") Object.assign(row, { started_on: row.started_on ?? today, finished_on: null });
  else if (row.status === "done") Object.assign(row, { started_on: row.started_on ?? today, finished_on: row.finished_on ?? today });
}

function checkRow(table, row, existingId) {
  if (table === "os.tasks") {
    if (!row.title || row.title.length > 300) return { code: "23514", message: "violates check constraint on title" };
    if (row.priority !== undefined && !(row.priority >= 1 && row.priority <= 4)) return { code: "23514", message: "violates check constraint on priority" };
    if (row.due_time && !row.due_on) return { code: "23514", message: "a due time needs a due day" };
    if (row.start_on && row.due_on && row.start_on > row.due_on) return { code: "23514", message: "violates check constraint task_start_before_due" };
    if (row.parent_id) {
      if (row.parent_id === existingId) return { code: "23514", message: "violates check constraint task_not_own_parent" };
      if (db["os.tasks"].find((t) => t.id === row.parent_id)?.parent_id) return { code: "23514", message: "subtasks go one level deep" };
      if (existingId && db["os.tasks"].some((t) => t.parent_id === existingId)) return { code: "23514", message: "a task with subtasks cannot become a subtask" };
    }
  }
  if (table === "os.task_sections" && (!row.name || row.name.length > 80 || !row.project_id)) return { code: "23514", message: "violates check constraint on name" };
  if (table === "os.task_views") {
    if (!row.name || row.name.length > 60 || (row.query ?? "").length > 500) return { code: "23514", message: "violates check constraint on name" };
    if (!["list", "table", "board", "timeline"].includes(row.layout) || !(["none", "status", "priority", "project", "section", "due"].includes(row.group_by) || /^field:[0-9a-f-]{36}$/.test(row.group_by)) || !["manual", "due", "start", "priority", "created", "title"].includes(row.sort_by))
      return { code: "23514", message: "violates check constraint on layout" };
  }
  if (table === "os.task_fields") {
    if (!row.name || row.name.length > 40 || /[:\s"]/.test(row.name) || !["text", "number", "select", "date", "checkbox"].includes(row.kind)) return { code: "23514", message: "violates check constraint on name" };
    if (db["os.task_fields"].some((f) => f.id !== existingId && f.name.toLowerCase() === row.name.toLowerCase())) return { code: "23505", message: "duplicate key value violates unique constraint" };
  }
  if (table === "os.task_rules" && (!row.name || !["created", "completed", "status", "field"].includes(row.trigger) || !Array.isArray(row.actions) || !row.actions.length || row.actions.length > 10))
    return { code: "23514", message: "violates check constraint on actions" };
  if (table === "os.task_deps") {
    if (row.task_id === row.blocked_by) return { code: "23514", message: "violates check constraint" };
    if (db["os.task_deps"].some((d) => d.task_id === row.task_id && d.blocked_by === row.blocked_by)) return { code: "23505", message: "duplicate key value violates unique constraint" };
    // No loops: walk what blocked_by is itself blocked by.
    const seen = new Set();
    const walk = [row.blocked_by];
    while (walk.length) {
      const id = walk.pop();
      if (id === row.task_id) return { code: "23514", message: "that would make tasks block each other in a loop" };
      if (seen.has(id)) continue;
      seen.add(id);
      for (const d of db["os.task_deps"]) if (d.task_id === id) walk.push(d.blocked_by);
    }
  }
  if (table === "os.events") {
    const ok = row.title && (row.all_day ? row.start_on && row.end_on >= row.start_on && !row.starts_at : row.starts_at && Date.parse(row.ends_at) > Date.parse(row.starts_at) && !row.start_on);
    if (!ok || (row.rrule && !/^FREQ=(DAILY|WEEKLY|MONTHLY|YEARLY)(;(INTERVAL=\d+|BYDAY=[A-Z,]+|COUNT=\d+|UNTIL=\d{8}))*$/.test(row.rrule)))
      return { code: "23514", message: "violates check constraint event_times" };
  }
  if (table === "os.sources") {
    if (!row.title || (row.url && !/^https?:\/\/\S+$/.test(row.url)) || (row.rating !== null && row.rating !== undefined && !(row.rating >= 1 && row.rating <= 5)))
      return { code: "23514", message: "violates check constraint" };
    if (row.started_on && row.finished_on && row.finished_on < row.started_on) return { code: "23514", message: "violates check constraint source_dates" };
  }
  if (table === "os.life_ratings") {
    if (!row.area || row.area.length > 40 || !(row.score >= 1 && row.score <= 10) || (row.note ?? "").length > 500) return { code: "23514", message: "violates check constraint" };
    if (db["os.life_ratings"].some((x) => x.day === row.day && x.area === row.area && x.id !== existingId)) return { code: "23505", message: "duplicate key value violates unique constraint" };
  }
  if (table === "os.topics" && (!row.title || !(Number(row.ease) >= 1.3 && Number(row.ease) <= 5))) return { code: "23514", message: "violates check constraint" };
  if (table === "os.reviews" && !(row.grade >= 0 && row.grade <= 3)) return { code: "23514", message: "violates check constraint" };
  if (table === "os.study_sessions" && !(row.minutes >= 1 && row.minutes <= 1440)) return { code: "23514", message: "violates check constraint" };
  if (table === "os.checkins") {
    if (!(row.mood >= 1 && row.mood <= 5) || (row.energy != null && !(row.energy >= 1 && row.energy <= 5)) || row.feelings.length > 12 || (row.note ?? "").length > 1000) return { code: "23514", message: "violates check constraint" };
    if (db["os.checkins"].some((x) => x.day === row.day && x.id !== existingId)) return { code: "23505", message: "duplicate key value violates unique constraint" };
  }
  if (table === "os.mind_entries") {
    const rate = (v) => v == null || (v >= 0 && v <= 100);
    if (!["pass", "untangle", "ground", "folp", "fomo"].includes(row.kind) || !rate(row.before) || !rate(row.after) || typeof row.data !== "object" || Array.isArray(row.data) || JSON.stringify(row.data).length > 20000)
      return { code: "23514", message: "violates check constraint" };
  }
  if (table === "os.worries" && (!row.text || row.text.length > 500 || !["parked", "kept", "let_go", "done"].includes(row.status) || (row.status === "parked") !== !row.resolved_at))
    return { code: "23514", message: "violates check constraint worries_resolved" };
  if (table === "os.support_contacts" && (!row.name || /^\s*(javascript|data|vbscript):/i.test(row.detail ?? "") || !["crisis", "friend", "professional", "other"].includes(row.kind)))
    return { code: "23514", message: "violates check constraint" };
  if (table === "os.self_talk" && !(row.kind && row.kind.length <= 300)) return { code: "23514", message: "violates check constraint" };
  if (table === "os.good_things" && (!row.text || !["good", "win", "kind_words"].includes(row.kind))) return { code: "23514", message: "violates check constraint" };
  if (table === "os.treats" && (!row.name || !(row.cost >= 0 && row.cost <= 2) || !(row.energy >= 1 && row.energy <= 3) || !(row.minutes >= 1 && row.minutes <= 1440))) return { code: "23514", message: "violates check constraint" };
  if ((table === "os.treat_logs" || table === "os.life_values") && !row.name) return { code: "23514", message: "violates check constraint" };
  if (table === "os.identities" && !row.statement) return { code: "23514", message: "violates check constraint" };
  if (table === "os.boards" && (!row.title || typeof row.scene !== "object" || Array.isArray(row.scene) || !Array.isArray(row.scene?.elements) || JSON.stringify(row.scene).length > 5000000)) return { code: "23514", message: "violates check constraint" };
  if (table === "os.feeds" && (!/^https?:\/\/\S+$/.test(row.url ?? "") || db["os.feeds"].some((f) => f.url === row.url && f.id !== row.id))) return { code: row.url && /^https?:/.test(row.url) ? "23505" : "23514", message: "violates constraint" };
  if (table === "os.try_list" && (!row.title || !["place", "food", "experience", "hobby", "other"].includes(row.kind) || (row.status === "done") !== !!row.done_on || (row.url && !/^https?:\/\/\S+$/.test(row.url)))) return { code: "23514", message: "violates check constraint" };
  if (table === "os.items" && (!row.name || Number(row.quantity) < 0 || (row.currency != null && !/^[A-Z]{3}$/.test(row.currency)) || (row.warranty_until && row.bought_on && row.warranty_until < row.bought_on))) return { code: "23514", message: "violates check constraint" };
  if (table === "os.places" && (!row.name || row.parent_id === row.id)) return { code: "23514", message: "violates check constraint" };
  if (table === "os.mindmaps" && (!row.title || !Array.isArray(row.nodes) || row.nodes.length > 2000)) return { code: "23514", message: "violates check constraint" };
  if (table === "os.urges" && (!row.name || row.name.length > 80 || !["quit", "cut_down"].includes(row.goal))) return { code: "23514", message: "violates check constraint" };
  if (table === "os.urge_plans" && (!row.if_text || !row.then_text)) return { code: "23514", message: "violates check constraint" };
  if (table === "os.urge_logs" && (!(row.before >= 0 && row.before <= 10) || (row.after != null && !(row.after >= 0 && row.after <= 10)))) return { code: "23514", message: "violates check constraint" };
  if (table === "os.people") {
    const max = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    if (!row.name || row.name.length > 120 || /^\s*(javascript|data|vbscript):/i.test(row.contact ?? "")) return { code: "23514", message: "violates check constraint" };
    if ((row.birth_month == null) !== (row.birth_day == null) || (row.birth_year != null && row.birth_month == null) || (row.birth_day != null && row.birth_day > max[row.birth_month - 1])) return { code: "23514", message: "violates check constraint people_birthday" };
  }
  if (table === "os.interactions" && (!["met", "call", "message", "other"].includes(row.kind) || (row.feeling != null && ![-1, 0, 1].includes(row.feeling)))) return { code: "23514", message: "violates check constraint" };
  if (table === "os.boundaries" && !row.title) return { code: "23514", message: "violates check constraint" };
  if (table === "os.boundary_logs" && (!row.title || !["held", "partly", "not_this_time"].includes(row.response))) return { code: "23514", message: "violates check constraint" };
  if (table === "os.memories" && (!row.title || row.title.length > 200 || (row.photo_ids ?? []).length > 20)) return { code: "23514", message: "violates check constraint" };
  if (table === "os.looking_forward" && (!row.title || row.title.length > 200)) return { code: "23514", message: "violates check constraint" };
  if (table === "os.future_letters" && (!row.subject || !row.body || !(row.open_on > row.written_on))) return { code: "23514", message: "violates check constraint future_letters_later" };
  if (table === "os.files" && (!row.name || /[/\\]/.test(row.name) || !(row.size >= 0 && row.size <= 52428800) || !["uploading", "ready"].includes(row.status))) return { code: "23514", message: "violates check constraint" };
  if (table === "os.folders") {
    if (!row.name || /[/\\]/.test(row.name)) return { code: "23514", message: "violates check constraint" };
    if (db["os.folders"].some((x) => x.name === row.name && (x.parent_id ?? null) === (row.parent_id ?? null) && x.id !== existingId)) return { code: "23505", message: "duplicate key value violates unique constraint folders_unique_name" };
  }
  if (table === "os.reminders") {
    const ok = row.title && row.title.length <= 80 && /^([01]\d|2[0-3]):[0-5]\d$/.test(row.time) && /^\/admin\/[A-Za-z0-9/_#?=&.-]*$/.test(row.url) && !row.url.includes("//") && (row.once_at || row.days.length > 0) && row.days.every((d) => d >= 1 && d <= 7);
    if (!ok) return { code: "23514", message: "violates check constraint" };
  }
  if (table === "os.push_subscriptions") {
    if (!/^https:\/\/\S+$/.test(row.endpoint) || !/^[A-Za-z0-9_-]{86,88}$/.test(row.p256dh) || !/^[A-Za-z0-9_-]{22,24}$/.test(row.auth)) return { code: "23514", message: "violates check constraint" };
    if (db["os.push_subscriptions"].some((x) => x.endpoint === row.endpoint && x.id !== existingId)) return { code: "23505", message: "duplicate key value violates unique constraint" };
  }
  if (table === "os.highlights" && !row.quote) return { code: "23514", message: "violates check constraint" };
  if (table === "os.focus_sessions") {
    if (!(row.planned_min >= 1 && row.planned_min <= 240)) return { code: "23514", message: "violates check constraint" };
    if (row.ended_at && !(Date.parse(row.ended_at) > Date.parse(row.started_at))) return { code: "23514", message: "violates check constraint focus_times" };
    if (!row.ended_at && db["os.focus_sessions"].some((x) => !x.ended_at && x.id !== existingId)) return { code: "23505", message: "duplicate key value violates unique constraint focus_one_running" };
  }
  if (table === "os.accounts" && (!row.name || !/^[A-Z]{3}$/.test(row.currency ?? ""))) return { code: "23514", message: "violates check constraint on currency" };
  if (table === "os.recurring" && (!Number(row.amount) || !row.payee || !(row.every >= 1 && row.every <= 52) || !["weekly", "monthly", "yearly"].includes(row.cadence) || row.next_on < row.start_on)) return { code: "23514", message: "violates check constraint" };
  if (table === "os.transactions" && (!Number(row.amount) || !row.date || (row.transfer_id && row.category_id))) return { code: "23514", message: "violates check constraint" };
  if (table === "os.categories" && db["os.categories"].some((c) => c.name === row.name && c.kind === row.kind && c.id !== existingId))
    return { code: "23505", message: "duplicate key value violates unique constraint" };
  if (table === "os.budgets" && (!(Number(row.amount) > 0) || !String(row.month).endsWith("-01"))) return { code: "23514", message: "violates check constraint" };
  if (table === "os.event_exceptions" && db["os.event_exceptions"].some((x) => x.event_id === row.event_id && x.occurrence_on === row.occurrence_on && x.id !== existingId))
    return { code: "23505", message: "duplicate key value violates unique constraint" };
  if (table === "os.habit_logs" && !(row.value >= 1)) return { code: "23514", message: "violates check constraint on value" };
  if (table === "os.habits" && (!row.name || !(row.times_per_week >= 1 && row.times_per_week <= 7) || !(row.target >= 1)))
    return { code: "23514", message: "violates check constraint" };
  if (table === "os.notes" && row.journal_date && db["os.notes"].some((n) => n.journal_date === row.journal_date && n.id !== existingId))
    return { code: "23505", message: "duplicate key value violates unique constraint" };
  if (table === "site_documents") {
    if (!DOC_KEYS.includes(row.key)) return { code: "23514", message: "violates check constraint on key" };
    if (!existingId && db.site_documents.some((d) => d.key === row.key)) return { code: "23505", message: "duplicate key value violates unique constraint" };
  }
  if ((table === "posts" || table === "projects") && "slug" in row) {
    if (!SLUG.test(row.slug)) return { code: "23514", message: `new row for relation "${table}" violates check constraint` };
    if (db[table].some((x) => x.slug === row.slug && x.id !== existingId)) return { code: "23505", message: "duplicate key value violates unique constraint" };
  }
  if (row.status === "published" && !row.published_at) return { code: "23514", message: "published rows need published_at" };
  return null;
}
// ── Discover's fetcher: the secret key reaches these three functions only ──
const SECRET = "sb_secret_e2e";
let fixtureItems = 3;
const fixtureFeed = () => `<?xml version="1.0"?><rss version="2.0"><channel><title>Slow Notes</title><link>http://localhost:${port}/</link>${Array.from(
  { length: fixtureItems },
  (_, i) => `<item><title>Note ${i + 1}</title><link>http://localhost:${port}/notes/${i + 1}</link><guid>note-${i + 1}</guid><pubDate>${new Date(Date.UTC(2026, 11, 1 + i, 9)).toUTCString()}</pubDate><description>&lt;p&gt;Thoughts &amp;amp; things, part ${i + 1}.&lt;/p&gt;&lt;script&gt;alert(1)&lt;/script&gt;</description></item>`,
).join("")}</channel></rss>`;
const fixtureAtom = () => `<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom"><title>Blog</title><link href="http://localhost:${port}/__fixtures/blog/"/><entry><title>Hello from Atom</title><link href="http://localhost:${port}/__fixtures/blog/hello"/><id>hello</id><updated>2026-12-12T10:00:00Z</updated></entry></feed>`;
async function feedRpc(req, res, fn) {
  if (req.headers.apikey !== SECRET) return send(res, 401, { code: "42501", message: "permission denied for function" });
  const body = await readBody(req);
  const now = new Date().toISOString();
  if (fn === "feeds_to_fetch") return send(res, 200, db["os.feeds"].map((f) => ({ id: f.id, url: f.url, etag: f.etag, last_modified: f.last_modified })));
  if (fn === "feed_result") {
    const f = db["os.feeds"].find((x) => x.id === body.p_id);
    if (!f) return send(res, 200, 0);
    f.last_fetched_at = now;
    if (body.p_error) {
      f.error = body.p_error.slice(0, 500);
      return send(res, 200, 0);
    }
    const meta = body.p_meta ?? {};
    Object.assign(f, { last_ok_at: now, error: "", title: f.title || (meta.title ?? ""), site_url: meta.site_url || f.site_url, etag: meta.etag ?? null, last_modified: meta.last_modified ?? null, updated_at: now });
    if (meta.url && !db["os.feeds"].some((o) => o.url === meta.url && o.id !== f.id)) f.url = meta.url;
    let added = 0;
    for (const i of body.p_items ?? []) {
      if (!i.guid || db["os.feed_items"].some((x) => x.feed_id === f.id && x.guid === i.guid)) continue;
      db["os.feed_items"].push({ id: randomUUID(), feed_id: f.id, guid: i.guid, url: /^https?:\/\/\S+$/.test(i.url ?? "") ? i.url : null, title: i.title ?? "", author: i.author ?? "", summary: i.summary ?? "", published_at: i.published_at ?? null, read_at: null, saved_at: null, source_id: null, created_at: now, updated_at: now });
      added++;
    }
    return send(res, 200, added);
  }
  if (fn === "feeds_prune") return send(res, 200, 0);
  return send(res, 404, { message: `mock: no function ${fn}` });
}

const count = (rows) => rows.reduce((acc, r) => ({ ...acc, [r.status]: (acc[r.status] ?? 0) + 1 }), {});
const denied = (res) => send(res, 401, { code: "42501", message: "permission denied" });

async function table(req, res, name, query) {
  const rows = db[name];
  if (!rows) return send(res, 404, { code: "42P01", message: `relation "${name}" does not exist` });
  const owner = isOwnerReq(req);
  // Like Postgres: anon has no grant on schema os at all.
  if (name.startsWith("os.") && !bearer(req)) return send(res, 401, { code: "42501", message: "permission denied for schema os" });
  const visible = (r) => owner || PUBLIC_READ[name](r);
  if (req.method === "GET") {
    const all = rows.filter(visible).filter(matches(query));
    const page = ordered(all, query);
    const offset = Number(query.get("offset")) || 0;
    // Prefer: count=exact → Content-Range: from-to/total, as PostgREST does.
    const extra = /count=exact/.test(req.headers.prefer ?? "") ? { "Content-Range": `${page.length ? `${offset}-${offset + page.length - 1}` : "*"}/${all.length}` } : {};
    return send(res, 200, project(page, query), extra);
  }
  if (!owner) return denied(res);
  // Like the grants: page views come in only through track_view; the owner can read and clear them.
  if (name === "os.site_views" && req.method !== "DELETE") return send(res, 403, { code: "42501", message: "permission denied for table site_views" });
  const now = new Date().toISOString();
  if (req.method === "POST") {
    const body = await readBody(req);
    const created = [];
    for (const input of Array.isArray(body) ? body : [body]) {
      // Upsert (Prefer: resolution=merge-duplicates + on_conflict=cols): update the matching row.
      const conflict = query.get("on_conflict");
      if (conflict && /merge-duplicates/.test(req.headers.prefer ?? "")) {
        const cols = conflict.split(",");
        const existing = rows.find((x) => cols.every((c) => String(x[c]) === String(input[c])));
        if (existing) {
          Object.assign(existing, input, { updated_at: new Date().toISOString() });
          if ("amount" in existing) existing.amount = Number(existing.amount);
          created.push(existing);
          continue;
        }
      }
      const row = { id: randomUUID(), created_at: now, updated_at: now, ...(OS_DEFAULTS[name]?.() ?? {}), ...input };
      for (const k of ["amount", "opening_balance"]) if (k in row) row[k] = Number(row[k]); // PostgREST sends numeric as a JSON number
      const problem = checkRow(name, { ...row, id: undefined });
      if (problem) {
        db[name] = rows.filter((x) => !created.includes(x)); // one statement: all rows or none
        return send(res, problem.code === "23505" ? 409 : 400, problem);
      }
      if (name === "os.tasks") row.completed_at = row.status === "done" ? now : null;
      if (name === "os.tasks") keepSection(row);
      if (name === "os.sources") sourceDates(row, null);
      rows.push(row);
      created.push(row);
    }
    return send(res, 201, project(created, query));
  }
  const hit = rows.filter(matches(query));
  if (req.method === "PATCH") {
    const patch = await readBody(req);
    for (const k of ["amount", "opening_balance"]) if (k in patch) patch[k] = Number(patch[k]);
    // os.future_letters: sealed as written, opened only on its day (with 14 h of time-zone slack).
    if (name === "os.future_letters")
      for (const r of hit) {
        if (["subject", "body", "open_on", "written_on"].some((k) => k in patch && patch[k] !== r[k])) return send(res, 400, { code: "23514", message: "a letter can't be changed once it's sealed" });
        if (patch.opened_at && !r.opened_at && r.open_on > new Date(Date.now() + 14 * 3600e3).toISOString().slice(0, 10)) return send(res, 400, { code: "23514", message: `this letter opens on ${r.open_on}` });
      }
    for (const r of hit) {
      const problem = checkRow(name, { ...r, ...patch }, r.id ?? r.key);
      if (problem) return send(res, problem.code === "23505" ? 409 : 400, problem);
    }
    const before = new Map(hit.map((r) => [r, r.status]));
    for (const r of hit) {
      const wasDone = r.status === "done";
      Object.assign(r, patch, name === "messages" ? {} : { updated_at: new Date(Date.now() + 1).toISOString() });
      if (name === "os.sources") sourceDates(r, before.get(r));
      if (name === "os.tasks" && "status" in patch) r.completed_at = r.status === "done" ? (wasDone ? r.completed_at : new Date().toISOString()) : null;
      if (name === "os.tasks") keepSection(r);
    }
    return send(res, 200, project(hit, query));
  }
  if (req.method === "DELETE") {
    // os.folders: on delete restrict, as in the migration.
    if (name === "os.folders" && hit.some((h) => db["os.files"].some((f) => f.folder_id === h.id) || db["os.folders"].some((f) => f.parent_id === h.id)))
      return send(res, 409, { code: "23503", message: "update or delete on table \"folders\" violates foreign key constraint" });
    db[name] = rows.filter((r) => !hit.includes(r));
    // on delete cascade
    const gone = (child, fk) => (db[child] = db[child].filter((x) => !hit.some((h) => h.id === x[fk])));
    if (name === "os.habits") gone("os.habit_logs", "habit_id");
    if (name === "os.urges") {
      gone("os.urge_plans", "urge_id");
      gone("os.urge_logs", "urge_id");
    }
    if (name === "os.urge_plans") for (const x of db["os.urge_logs"]) if (hit.some((h) => h.id === x.plan_id)) x.plan_id = null;
    if (name === "os.people") {
      gone("os.interactions", "person_id");
      for (const x of db["os.boundary_logs"]) if (hit.some((h) => h.id === x.person_id)) x.person_id = null;
    }
    // Inventory: a place takes the places inside it; items there, and links to deleted things, become null.
    if (name === "os.places") {
      const all = new Set(hit.map((h) => h.id));
      for (let grew = true; grew; ) {
        grew = false;
        for (const p of db["os.places"])
          if (p.parent_id && all.has(p.parent_id) && !all.has(p.id)) {
            all.add(p.id);
            grew = true;
          }
      }
      db["os.places"] = db["os.places"].filter((p) => !all.has(p.id));
      for (const x of db["os.items"]) if (all.has(x.place_id)) x.place_id = null;
    }
    if (name === "os.feeds") gone("os.feed_items", "feed_id");
    if (name === "os.memories") for (const x of db["os.try_list"]) if (hit.some((h) => h.id === x.memory_id)) x.memory_id = null;
    if (name === "os.sources") for (const x of db["os.feed_items"]) if (hit.some((h) => h.id === x.source_id)) x.source_id = null;
    if (name === "os.people") for (const x of db["os.items"]) if (hit.some((h) => h.id === x.lent_to)) x.lent_to = null;
    if (name === "os.tasks") for (const x of db["os.items"]) if (hit.some((h) => h.id === x.buy_task_id)) x.buy_task_id = null;
    if (name === "os.files") for (const x of db["os.items"]) for (const k of ["photo_id", "receipt_id"]) if (hit.some((h) => h.id === x[k])) x[k] = null;
    if (name === "os.boundaries") for (const x of db["os.boundary_logs"]) if (hit.some((h) => h.id === x.boundary_id)) x.boundary_id = null;
    if (name === "os.memories") for (const x of db["os.looking_forward"]) if (hit.some((h) => h.id === x.memory_id)) x.memory_id = null;
    if (name === "os.calendars") {
      const events = db["os.events"].filter((e) => hit.some((h) => h.id === e.calendar_id));
      db["os.events"] = db["os.events"].filter((e) => !events.includes(e));
      db["os.event_exceptions"] = db["os.event_exceptions"].filter((x) => !events.some((e) => e.id === x.event_id));
    }
    if (name === "os.events") gone("os.event_exceptions", "event_id");
    // Money: accounts take their transactions; either side of a transfer takes the other.
    if (name === "os.accounts") {
      const txns = db["os.transactions"].filter((t) => hit.some((a) => a.id === t.account_id));
      const pairs = new Set(txns.map((t) => t.transfer_id).filter(Boolean));
      db["os.transactions"] = db["os.transactions"].filter((t) => !txns.includes(t) && !pairs.has(t.transfer_id));
      gone("os.recurring", "account_id");
    }
    if (name === "os.recurring") for (const t of db["os.transactions"]) if (hit.some((r) => r.id === t.recurring_id)) t.recurring_id = null;
    if (name === "os.transactions") {
      const pairs = new Set(hit.map((t) => t.transfer_id).filter(Boolean));
      db["os.transactions"] = db["os.transactions"].filter((t) => !pairs.has(t.transfer_id));
    }
    if (name === "os.sources") gone("os.highlights", "source_id");
    if (name === "os.subjects") {
      const topics = db["os.topics"].filter((t) => hit.some((s) => s.id === t.subject_id));
      db["os.topics"] = db["os.topics"].filter((t) => !topics.includes(t));
      for (const child of ["os.reviews", "os.study_sessions"]) db[child] = db[child].filter((x) => !topics.some((t) => t.id === x.topic_id));
    }
    if (name === "os.topics") {
      gone("os.reviews", "topic_id");
      gone("os.study_sessions", "topic_id");
    }
    // Tasks: subtasks go with their parent, and so do dependencies either way.
    if (name === "os.tasks") {
      const ids = new Set(hit.map((h) => h.id));
      for (const t of db["os.tasks"]) if (ids.has(t.parent_id)) ids.add(t.id);
      db["os.tasks"] = db["os.tasks"].filter((t) => !ids.has(t.id));
      db["os.task_deps"] = db["os.task_deps"].filter((d) => !ids.has(d.task_id) && !ids.has(d.blocked_by));
    }
    if (name === "os.task_sections") for (const t of db["os.tasks"]) if (hit.some((h) => h.id === t.section_id)) t.section_id = null;
    if (name === "os.projects") {
      const sections = db["os.task_sections"].filter((x) => hit.some((h) => h.id === x.project_id));
      db["os.task_sections"] = db["os.task_sections"].filter((x) => !sections.includes(x));
      for (const t of db["os.tasks"]) if (sections.some((x) => x.id === t.section_id)) t.section_id = null;
      gone("os.task_views", "project_id");
      for (const t of db["os.tasks"]) if (hit.some((h) => h.id === t.project_id)) t.project_id = null;
    }
    if (name === "os.tasks") for (const f of db["os.focus_sessions"]) if (hit.some((t) => t.id === f.task_id)) f.task_id = null;
    if (name === "os.categories") {
      gone("os.budgets", "category_id");
      for (const t of [...db["os.transactions"], ...db["os.recurring"]]) if (hit.some((c) => c.id === t.category_id)) t.category_id = null;
    }
    return send(res, 200, project(hit, query));
  }
  return send(res, 405, { message: "method not allowed" });
}

// Like os.tasks_check_tree: a section from another project is dropped.
function keepSection(task) {
  if (task.section_id && !db["os.task_sections"].some((x) => x.id === task.section_id && x.project_id === task.project_id)) task.section_id = null;
}

async function submitMessage(req, res) {
  const b = await readBody(req);
  if (b.p_website) return send(res, 200, true); // honeypot: pretend success, store nothing
  const email = String(b.p_email ?? "").trim().toLowerCase();
  const body = String(b.p_body ?? "").trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || body.length < 20 || body.length > 5000)
    return send(res, 400, { code: "23514", message: "violates check constraint" });
  const recent = db.messages.filter((m) => m.email === email && Date.now() - Date.parse(m.created_at) < 3600_000).length;
  if (recent >= 3) return send(res, 400, { code: "P0001", message: "Too many messages. Please try again later." });
  db.messages.push({ id: randomUUID(), name: String(b.p_name).trim(), email, reason: b.p_reason, body, status: "new", created_at: new Date().toISOString() });
  return send(res, 200, true);
}

// Like public.track_view: anyone may count a view; bad input is dropped quietly; 300 rows a day, then "(other)".
const viewDays = new Map();
async function trackView(req, res) {
  if (!req.headers.apikey) return send(res, 401, { message: "No API key found in request" });
  const b = await readBody(req);
  const day = new Date().toISOString().slice(0, 10);
  let path = String(b.p_path ?? "").toLowerCase();
  let ref = String(b.p_referrer ?? "").toLowerCase();
  if (path.length > 200 || !/^\/[a-z0-9._~/-]{0,199}$/.test(path) || path.includes("..") || /^\/admin(\/|$)/.test(path)) return send(res, 200, null);
  if (ref.length > 100 || !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(ref)) ref = "";
  const rows = db["os.site_views"];
  const hit = rows.find((v) => v.day === day && v.path === path && v.referrer === ref);
  if (hit) hit.views++;
  else {
    const n = viewDays.get(day) ?? 0;
    if (n >= 300) [path, ref] = ["(other)", ""];
    else viewDays.set(day, n + 1);
    const other = rows.find((v) => v.day === day && v.path === path && v.referrer === ref);
    if (other) other.views++;
    else rows.push({ day, path, referrer: ref, views: 1 });
  }
  return send(res, 200, null);
}

// ── Storage: the os-files bucket (private: owner with MFA only, 50 MB a file) ──
const objects = new Map(); // name → { bytes: Buffer, type }
const signed = new Map(); // token → name
const OBJECT_NAME = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
async function readRaw(req) {
  const parts = [];
  for await (const c of req) parts.push(c);
  return Buffer.concat(parts);
}
const sign = (name) => {
  const token = randomUUID();
  signed.set(token, name);
  return `/object/sign/os-files/${name}?token=${token}`;
};
async function storage(req, res, url) {
  const route = url.pathname.slice("/storage/v1".length);
  // Signed links work without a session, like Supabase's.
  const dl = /^\/object\/sign\/os-files\/([^/]+)$/.exec(route);
  if (req.method === "GET" && dl) {
    const name = signed.get(url.searchParams.get("token") ?? "");
    const obj = name === dl[1] ? objects.get(name) : undefined;
    if (!obj) return send(res, 400, { statusCode: "404", error: "not_found", message: "Object not found" });
    const download = url.searchParams.get("download");
    res.writeHead(200, {
      "Content-Type": obj.type,
      "Content-Length": obj.bytes.length,
      "Access-Control-Allow-Origin": "*",
      ...(download !== null ? { "Content-Disposition": `attachment; filename="${encodeURIComponent(download || name)}"` } : {}),
    });
    return res.end(obj.bytes);
  }
  if (!isOwnerReq(req)) return send(res, 400, { statusCode: "403", error: "Unauthorized", message: "new row violates row-level security policy" });
  if (req.method === "POST" && dl) {
    if (!objects.has(dl[1])) return send(res, 400, { statusCode: "404", error: "not_found", message: "Object not found" });
    return send(res, 200, { signedURL: sign(dl[1]) });
  }
  if (req.method === "POST" && route === "/object/sign/os-files") {
    const body = await readBody(req);
    return send(res, 200, (body.paths ?? []).map((p) => (objects.has(p) ? { path: p, signedURL: sign(p), error: null } : { path: p, signedURL: null, error: "Either the object does not exist or you do not have access to it" })));
  }
  const up = /^\/object\/os-files\/([^/]+)$/.exec(route);
  if (req.method === "POST" && up) {
    if (!OBJECT_NAME.test(up[1])) return send(res, 400, { statusCode: "403", error: "Unauthorized", message: "new row violates row-level security policy" });
    const bytes = await readRaw(req);
    if (bytes.length > 52428800) return send(res, 413, { statusCode: "413", error: "Payload too large", message: "The object exceeded the maximum allowed size" });
    if (objects.has(up[1]) && req.headers["x-upsert"] !== "true") return send(res, 400, { statusCode: "409", error: "Duplicate", message: "The resource already exists" });
    objects.set(up[1], { bytes, type: req.headers["content-type"] ?? "application/octet-stream" });
    return send(res, 200, { Id: randomUUID(), Key: `os-files/${up[1]}` });
  }
  if (req.method === "DELETE" && route === "/object/os-files") {
    const body = await readBody(req);
    const gone = (body.prefixes ?? []).filter((p) => objects.delete(p));
    return send(res, 200, gone.map((name) => ({ name, bucket_id: "os-files" })));
  }
  return send(res, 404, { statusCode: "404", error: "not_found", message: `mock storage: no route for ${req.method} ${route}` });
}

let currentReq;
function send(res, status, body, extra = {}) {
  res.writeHead(status, {
    ...extra,
    "Access-Control-Expose-Headers": "Content-Range, Content-Disposition",
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    // "*" does not cover Authorization, so echo what the browser asks for.
    "Access-Control-Allow-Headers": currentReq?.headers["access-control-request-headers"] ?? "*",
    "Access-Control-Allow-Methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
  });
  res.end(status === 204 ? undefined : JSON.stringify(body));
}

async function readBody(req) {
  let s = "";
  for await (const c of req) s += c;
  return s ? JSON.parse(s) : {};
}

http
  .createServer(async (req, res) => {
    currentReq = req;
    const url = new URL(req.url, `http://localhost:${port}`);
    if (req.method === "OPTIONS") return send(res, 204, {});
    if (url.pathname.startsWith("/storage/v1/")) return storage(req, res, url);

    if (url.pathname.startsWith("/__control/")) {
      const action = url.pathname.slice("/__control/".length);
      // What's in the bucket, for checks: name, size, stored type.
      if (action === "storage") return send(res, 200, [...objects].map(([name, o]) => ({ name, size: o.bytes.length, type: o.type })));
      const body = await readBody(req);
      if (action === "down") down = true;
      else if (action === "up") down = false;
      else if (action === "os-exposed") osExposed = body.exposed;
      else if (action === "backup") lastBackup = body.backup;
      else if (action === "feed") fixtureItems = body.items ?? 3;
      else if (action === "views") db["os.site_views"].push(...body.rows); // past days of page views
      else if (action === "publish") {
        db.posts = db.posts.filter((p) => p.slug !== body.slug);
        db.posts.push(post(body.slug, body.title, body.body_md));
      } else if (action === "owner") {
        auth.ownerConfigured = body.configured;
      } else if (action === "reset-auth") {
        auth.factors.clear();
        auth.sessions.clear();
        auth.ownerConfigured = true;
      } else if (action === "doc") {
        // A document changed by someone else (another tab, the seed script…).
        db.site_documents = db.site_documents.filter((d) => d.key !== body.key);
        if (body.data !== null) db.site_documents.push({ key: body.key, data: body.data, updated_at: new Date().toISOString() });
      } else if (action === "touch") {
        const p = db.posts.find((x) => x.slug === body.slug);
        Object.assign(p, { title: body.title, body_md: body.body_md ?? p.body_md, updated_at: new Date().toISOString() });
      }
      return send(res, 200, { ok: true, down });
    }

    if (down) {
      // A paused project: requests hang. The site should time out and keep the built page.
      return;
    }

    // ── Auth ──
    if (url.pathname.startsWith("/auth/v1/")) {
      const route = url.pathname.slice("/auth/v1".length);
      const body = req.method === "POST" ? await readBody(req) : {};
      const session = bearer(req);
      if (route === "/token" && url.searchParams.get("grant_type") === "password") {
        const acct = ACCOUNTS[body.email];
        if (!acct || acct.password !== body.password)
          return send(res, 400, { code: "invalid_credentials", error_code: "invalid_credentials", msg: "Invalid login credentials" });
        return send(res, 200, issue(acct.id, "aal1"));
      }
      if (!session) return send(res, 401, { code: "no_authorization", msg: "This endpoint requires a valid Bearer token" });
      const mine = auth.factors.get(session.sub) ?? [];
      auth.factors.set(session.sub, mine);
      if (route === "/user") return send(res, 200, userJson(session.sub));
      if (route === "/logout") {
        const scope = url.searchParams.get("scope") ?? "global";
        for (const [t, s] of auth.sessions) if (scope === "global" ? s.sub === session.sub : t === (req.headers.authorization ?? "").slice(7)) auth.sessions.delete(t);
        return send(res, 204);
      }
      if (route === "/factors" && req.method === "POST") {
        // Like Supabase: with a verified factor, adding another needs aal2.
        if (mine.some((f) => f.status === "verified") && session.aal !== "aal2")
          return send(res, 422, { code: "insufficient_aal", msg: "AAL2 required to enroll a new factor" });
        const f = { id: randomUUID(), friendly_name: body.friendly_name, factor_type: "totp", status: "unverified", created_at: new Date().toISOString(), updated_at: new Date().toISOString() };
        mine.push(f);
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>`;
        return send(res, 200, { id: f.id, type: "totp", friendly_name: f.friendly_name, totp: { qr_code: svg, secret: "JBSWY3DPEHPK3PXP", uri: "otpauth://totp/mock" } });
      }
      const fm = /^\/factors\/([^/]+)(\/challenge|\/verify)?$/.exec(route);
      if (fm) {
        const f = mine.find((x) => x.id === fm[1]);
        if (!f) return send(res, 404, { code: "mfa_factor_not_found", msg: "Factor not found" });
        if (req.method === "DELETE") {
          if (f.status === "verified" && session.aal !== "aal2") return send(res, 422, { code: "insufficient_aal", msg: "AAL2 required" });
          auth.factors.set(session.sub, mine.filter((x) => x !== f));
          return send(res, 200, { id: f.id });
        }
        if (fm[2] === "/challenge") return send(res, 200, { id: randomUUID(), type: "totp", expires_at: Math.floor(Date.now() / 1000) + 300 });
        if (fm[2] === "/verify") {
          if (body.code !== VALID_TOTP) return send(res, 422, { code: "mfa_verification_failed", msg: "Invalid TOTP code entered" });
          f.status = "verified";
          return send(res, 200, issue(session.sub, "aal2"));
        }
      }
      return send(res, 404, { msg: `mock auth: no route for ${req.method} ${route}` });
    }

    // ── Admin RPCs: same rules as supabase/migrations/20261210000300_admin.sql ──
    if (url.pathname === "/rest/v1/rpc/admin_status" || url.pathname === "/rest/v1/rpc/admin_overview") {
      const session = bearer(req);
      if (!session) return send(res, 401, { code: "42501", message: "permission denied for function" });
      const ownerAccount = auth.ownerConfigured && session.sub === ACCOUNTS["owner@example.com"].id;
      const isOwner = ownerAccount && session.aal === "aal2";
      if (url.pathname.endsWith("admin_status"))
        return send(res, 200, { owner_account: ownerAccount, owner_configured: auth.ownerConfigured, aal: session.aal, is_owner: isOwner });
      if (!isOwner) return send(res, 403, { code: "42501", message: "owner with MFA required" });
      return send(res, 200, {
        posts: count(db.posts),
        projects: count(db.projects),
        messages_new: db.messages.filter((m) => m.status === "new").length,
        messages_total: db.messages.length,
        last_heartbeat: "2026-12-09T06:17:00+00:00",
        last_backup: lastBackup,
        schema_version: 26, // = LATEST_SCHEMA_VERSION (src/lib/schema-version.ts; a test keeps them equal)
        security_problems: [],
      });
    }

    // Same idea as supabase/migrations/20261210000400_live_site.sql: a fingerprint of what visitors can see.
    if (url.pathname === "/rest/v1/rpc/content_revision") {
      const parts = [
        ...db.site_documents.map((d) => `doc:${d.key}@${d.updated_at}`),
        ...db.posts.filter((p) => p.status === "published").map((p) => `post:${p.id}@${p.updated_at}`),
        ...db.projects.filter((p) => p.status === "published").map((p) => `project:${p.id}@${p.updated_at}`),
      ].sort();
      return send(res, 200, createHash("md5").update(parts.join(",")).digest("hex"));
    }
    if (url.pathname === "/rest/v1/rpc/site_health") {
      return send(res, 200, {
        schema_version: 26, // = LATEST_SCHEMA_VERSION (src/lib/schema-version.ts; a test keeps them equal)
        modules: { documents: [], projects: db.projects.length > 0, posts: db.posts.length > 0 },
      });
    }
    if (url.pathname === "/rest/v1/rpc/submit_message") return submitMessage(req, res);
    if (url.pathname === "/rest/v1/rpc/track_view") return trackView(req, res);
    if (url.pathname.startsWith("/rest/v1/rpc/feed")) return feedRpc(req, res, url.pathname.slice(13));
    const fixture = {
      "/__fixtures/feed.xml": ["application/rss+xml; charset=utf-8", fixtureFeed],
      "/__fixtures/atom.xml": ["application/atom+xml", fixtureAtom],
      "/__fixtures/blog/": ["text/html", () => `<!doctype html><html><head><title>Blog</title><link rel="alternate" type="application/atom+xml" href="/__fixtures/atom.xml"></head><body>Hi</body></html>`],
    }[url.pathname];
    if (fixture) {
      res.writeHead(200, { "Content-Type": fixture[0] });
      return res.end(fixture[1]());
    }
    const m = /^\/rest\/v1\/([a-z_]+)$/.exec(url.pathname);
    if (m) {
      // supabase-js names the schema in a header; only exposed schemas answer.
      const profile = req.headers["accept-profile"] ?? req.headers["content-profile"] ?? "public";
      if (profile !== "public" && !(profile === "os" && osExposed))
        return send(res, 406, { code: "PGRST106", message: "The schema must be one of the following: public" });
      return table(req, res, profile === "os" ? `os.${m[1]}` : m[1], url.searchParams);
    }
    send(res, 404, { message: `mock: no route for ${req.method} ${url.pathname}` });
  })
  .listen(port, () => console.log(`mock supabase on http://localhost:${port}`));
