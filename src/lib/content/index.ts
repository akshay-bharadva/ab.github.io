import { lazyRepo, withFallback } from "./fallback";
import { createLocalRepo } from "./local";
import { probeSupabase, readSupabaseEnv } from "./probe";
import { createSupabaseRepo } from "./supabase";
import type { ContentRepository } from "./types";

export type { ContentRepository } from "./types";

const seen = new Set<string>();
function logOnce(message: string) {
  if (seen.has(message)) return;
  seen.add(message);
  console.info(`[content] ${message}`);
}

/**
 * CONTENT_SOURCE=database: your content lives only in Supabase and content/
 * holds the example files. Then a build that would fall back to them (the
 * database paused, unreachable or out of date) stops with the reason,
 * instead of publishing someone else's example site over yours. The site
 * already deployed stays up. An empty table is fine: no posts yet means none.
 */
const databaseOnly = () => process.env.CONTENT_SOURCE === "database";

function refuse(what: string): never {
  throw new Error(`[content] CONTENT_SOURCE=database, but ${what}. Stopping rather than publishing the example files in content/. Wake or fix the database (or unset CONTENT_SOURCE) and build again.`);
}

function createRepo(): ContentRepository {
  const local = createLocalRepo();
  const env = readSupabaseEnv();
  if (!env) {
    if (databaseOnly()) refuse("Supabase is not configured for this build");
    logOnce("static mode: Supabase is not configured, using content/ files");
    return local;
  }
  return lazyRepo(async () => {
    const probe = await probeSupabase(env);
    if (!probe.ok) {
      if (databaseOnly()) refuse(`the database can't be used (${probe.reason})`);
      logOnce(`static mode: ${probe.reason}. Using content/ files.`);
      return local;
    }
    logOnce(`live mode: Supabase schema v${probe.schemaVersion}, falling back to content/ per item`);
    return withFallback(createSupabaseRepo(env), local, {
      // No posts in the database means no posts, not the example ones.
      emptyIsReal: databaseOnly(),
      onFallback: (method, reason) => {
        const why = reason instanceof Error ? reason.message : String(reason);
        if (databaseOnly()) refuse(`"${method}" couldn't be read from the database (${why})`);
        logOnce(`${method}: using content/ (${why})`);
      },
    });
  });
}

// One repository (and one health probe) per build process.
let repo: ContentRepository | undefined;

/**
 * The single entry point pages use for content. Static-first: with no
 * Supabase settings, or a database that is missing, paused, slow, out of
 * date or empty, this serves the files in content/. See ARCHITECTURE.md §1.
 */
export function getRepo(): ContentRepository {
  return (repo ??= createRepo());
}

let revision: Promise<string | undefined> | undefined;

/**
 * Fingerprint of the database content this build was made from, or undefined
 * when it was built from repo files. Live pages compare it with the database's
 * current answer (public.content_revision) to know if anything changed.
 */
export function contentRevision(): Promise<string | undefined> {
  return (revision ??= (async () => {
    const env = readSupabaseEnv();
    if (!env) return undefined;
    try {
      const res = await fetch(`${env.url}/rest/v1/rpc/content_revision`, {
        method: "POST",
        headers: { apikey: env.key, "Content-Type": "application/json" },
        body: "{}",
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) {
        logOnce(`content revision unavailable (HTTP ${res.status}); pages will check the database after loading`);
        return undefined;
      }
      const value: unknown = await res.json();
      return typeof value === "string" ? value : undefined;
    } catch (e) {
      logOnce(`content revision unavailable (${e instanceof Error ? e.message : String(e)})`);
      return undefined;
    }
  })());
}
