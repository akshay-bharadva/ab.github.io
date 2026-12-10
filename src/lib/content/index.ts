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

function createRepo(): ContentRepository {
  const local = createLocalRepo();
  const env = readSupabaseEnv();
  if (!env) {
    logOnce("static mode: Supabase is not configured, using content/ files");
    return local;
  }
  return lazyRepo(async () => {
    const probe = await probeSupabase(env);
    if (!probe.ok) {
      logOnce(`static mode: ${probe.reason}. Using content/ files.`);
      return local;
    }
    logOnce(`live mode: Supabase schema v${probe.schemaVersion}, falling back to content/ per item`);
    return withFallback(createSupabaseRepo(env), local, {
      onFallback: (method, reason) => logOnce(`${method}: using content/ (${reason instanceof Error ? reason.message : String(reason)})`),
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
