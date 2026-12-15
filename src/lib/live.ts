// Browser-side access to live content (tiers 2 and 3, docs/ARCHITECTURE.md §2).
// Everything here is optional: with no Supabase settings at build time,
// `liveEnabled` is false and nothing is ever downloaded or fetched.
import type { SupabaseClient } from "@supabase/supabase-js";
import { readSupabaseEnv } from "./content/probe";
import { basePath } from "./site-url";
import type { Documents } from "./content/supabase";
import type { ContentRepository, Post, PostSummary, Project, ProjectSummary } from "./content/types";

// Literal process.env reads, so Next inlines the values into the bundle.
const ENV = readSupabaseEnv({
  NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
});

export const liveEnabled = ENV !== null;

export type LiveKind = "post" | "project";
const TABLE: Record<LiveKind, string> = { post: "posts", project: "projects" };

// ── Circuit breaker: one failure → leave the database alone for a while ──
const BREAKER_KEY = "live:down-until";
const BREAKER_MS = 5 * 60 * 1000;

function breakerOpen(): boolean {
  try {
    return Number(sessionStorage.getItem(BREAKER_KEY) ?? 0) > Date.now();
  } catch {
    return false;
  }
}
function openBreaker() {
  try {
    sessionStorage.setItem(BREAKER_KEY, String(Date.now() + BREAKER_MS));
  } catch {
    /* private mode: fine, we just retry next page */
  }
}

// ── Lazy client: supabase-js and the markdown pipeline load only when needed ──
type Live = { db: SupabaseClient; repo: ContentRepository };
let livePromise: Promise<Live> | undefined;

function load(): Promise<Live> {
  return (livePromise ??= (async () => {
    const [{ createClient }, { createSupabaseRepo }] = await Promise.all([
      import("@supabase/supabase-js"),
      import("./content/supabase"),
    ]);
    const db = createClient(ENV!.url, ENV!.key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    return { db, repo: createSupabaseRepo(ENV!, db) };
  })());
}

function timeout<T>(p: Promise<T>, ms: number): Promise<T> {
  let t: ReturnType<typeof setTimeout>;
  return Promise.race([p, new Promise<never>((_, rej) => (t = setTimeout(() => rej(new Error(`no answer in ${ms} ms`)), ms)))]).finally(() =>
    clearTimeout(t),
  );
}

/** Runs a live read. Returns undefined (never throws) when live mode is off, tripped, slow or failing. */
async function attempt<T>(label: string, run: (l: Live) => Promise<T>, ms = 2500): Promise<T | undefined> {
  if (!ENV || breakerOpen()) return undefined;
  try {
    return await timeout(
      load().then(run),
      ms,
    );
  } catch (e) {
    openBreaker();
    console.info(`[live] ${label}: showing the built version (${e instanceof Error ? e.message : String(e)})`);
    return undefined;
  }
}

/** The row's updated_at, null if it isn't published, undefined if we couldn't ask. */
export function fetchRevision(kind: LiveKind, slug: string): Promise<string | null | undefined> {
  return attempt(`${kind} ${slug} revision`, async ({ db }) => {
    const { data, error } = await db.from(TABLE[kind]).select("updated_at").eq("status", "published").eq("slug", slug).maybeSingle();
    if (error) throw new Error(error.message);
    return (data?.updated_at as string | undefined) ?? null;
  });
}

export function fetchItem(kind: "post", slug: string): Promise<Post | null | undefined>;
export function fetchItem(kind: "project", slug: string): Promise<Project | null | undefined>;
export function fetchItem(kind: LiveKind, slug: string): Promise<Post | Project | null | undefined> {
  // Rendering markdown (with code highlighting) takes longer than a lookup.
  return attempt<Post | Project | null>(
    `${kind} ${slug}`,
    ({ repo }) => (kind === "post" ? repo.post(slug) : repo.project(slug)),
    6000,
  );
}

// ── Whole pages (site documents and the post/project lists) ──

/** What the database has now. Anything missing means "keep the built version". */
export type SiteSnapshot = Partial<Documents> & { projects?: ProjectSummary[]; posts?: PostSummary[] };

/**
 * The database's content fingerprint (public.content_revision), or undefined
 * if we couldn't ask. A database without the function yet (schema < 3) is not
 * an outage, so it doesn't trip the circuit breaker.
 */
export function fetchContentRevision(): Promise<string | undefined> {
  return attempt("content revision", async ({ db }) => {
    const { data, error } = await db.rpc("content_revision");
    if (error?.code === "PGRST202") return undefined;
    if (error) throw new Error(error.message);
    return typeof data === "string" ? data : undefined;
  });
}

/**
 * Everything the public pages show, minus article bodies. Same rules as the
 * build (src/lib/content/fallback.ts): a document that is missing or invalid
 * keeps the built one, and so does an empty or failing list.
 */
export function fetchSnapshot(): Promise<SiteSnapshot | undefined> {
  return attempt(
    "site content",
    async ({ db, repo }) => {
      const { DOCUMENT_SCHEMAS, parseDocument } = await import("./content/supabase");
      const [docs, projects, posts] = await Promise.allSettled([
        Promise.resolve(db.from("site_documents").select("key,data")).then(({ data, error }) => {
          if (error) throw new Error(error.message);
          return (data ?? []) as { key: string; data: unknown }[];
        }),
        repo.projects(),
        repo.posts(),
      ]);
      if (docs.status === "rejected" && projects.status === "rejected" && posts.status === "rejected") throw docs.reason;

      const snapshot: SiteSnapshot = {};
      for (const row of docs.status === "fulfilled" ? docs.value : []) {
        if (!(row.key in DOCUMENT_SCHEMAS)) continue;
        const key = row.key as keyof Documents;
        try {
          (snapshot as Record<string, unknown>)[key] = parseDocument(key, row.data);
        } catch (e) {
          console.info(`[live] ${key}: keeping the built version (${e instanceof Error ? e.message : String(e)})`);
        }
      }
      if (projects.status === "fulfilled" && projects.value.length > 0) snapshot.projects = projects.value;
      if (posts.status === "fulfilled" && posts.value.length > 0) snapshot.posts = posts.value;
      return snapshot;
    },
    6000,
  );
}

/** Run after the page is idle, so live checks never compete with first paint. */
export function whenIdle(fn: () => void): () => void {
  if (typeof requestIdleCallback === "function") {
    const id = requestIdleCallback(fn, { timeout: 2000 });
    return () => cancelIdleCallback(id);
  }
  const id = setTimeout(fn, 200);
  return () => clearTimeout(id);
}

/** For the 404 resolver: which content a missing URL could be. */
export function matchContentPath(pathname: string, basePath: string): { kind: LiveKind; slug: string } | null {
  const path = basePath && pathname.startsWith(basePath) ? pathname.slice(basePath.length) : pathname;
  const m = /^\/(blog|work)\/([a-z0-9]+(?:-[a-z0-9]+)*)\/?$/.exec(path);
  if (!m) return null;
  return { kind: m[1] === "blog" ? "post" : "project", slug: m[2] };
}

/**
 * Inline, before paint: if this 404 could be a post or case study published
 * after the build, hide the "not found" text until we've checked. The
 * pattern mirrors matchContentPath() in src/lib/live.ts.
 */
export function resolverScript(): string {
  if (!liveEnabled) return "";
  const pattern = "^\\/(blog|work)\\/[a-z0-9]+(?:-[a-z0-9]+)*\\/?$";
  return `(function(){try{var b=${JSON.stringify(basePath)},p=location.pathname;if(b&&p.indexOf(b)===0)p=p.slice(b.length);if(new RegExp(${JSON.stringify(pattern)}).test(p)&&!(Number(sessionStorage.getItem("live:down-until")||0)>Date.now()))document.documentElement.dataset.resolving="1";}catch(e){}})();`;
}

/**
 * Counts one page view (docs/ARCHITECTURE.md §11, Analytics): a path and a
 * referring host name, nothing about the visitor. A plain fetch, so
 * supabase-js isn't loaded for it; it ignores failures (a lost count
 * doesn't matter) and respects the circuit breaker.
 */
export function trackPageView(path: string, referrer: string): void {
  if (!ENV || breakerOpen()) return;
  fetch(`${ENV.url}/rest/v1/rpc/track_view`, {
    method: "POST",
    keepalive: true,
    credentials: "omit",
    referrerPolicy: "no-referrer",
    headers: { apikey: ENV.key, "Content-Type": "application/json" },
    body: JSON.stringify({ p_path: path, p_referrer: referrer }),
  }).catch(() => {});
}

export type ContactInput = { name: string; email: string; reason: string; body: string; website: string };

/**
 * Sends a contact message through submit_message() (validates, rate-limits,
 * honeypot). Unlike page reads, this ignores the circuit breaker: the visitor
 * pressed Send and deserves a real attempt. Throws with a readable message.
 */
export async function submitMessage(m: ContactInput): Promise<void> {
  if (!ENV) throw new Error("Messages aren’t set up on this site.");
  const { db } = await timeout(load(), 8000);
  const { error } = await timeout(
    Promise.resolve(
      db.rpc("submit_message", { p_name: m.name, p_email: m.email, p_reason: m.reason, p_body: m.body, p_website: m.website || null }),
    ),
    10000,
  );
  if (error) {
    if (error.code === "P0001") throw new Error(error.message); // our own friendly rate-limit text
    if (error.code === "23514") throw new Error("Something in the form isn’t valid. Check your email address and message length.");
    throw new Error("The message couldn’t be sent.");
  }
}
