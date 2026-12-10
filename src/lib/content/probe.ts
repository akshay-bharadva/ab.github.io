// "Is Supabase set up, and can we trust it?" (docs/ARCHITECTURE.md §1.2)
// Any failed check means static mode: the site keeps working from repo files.

/** The database schema version this code was written against. */
export const REQUIRED_SCHEMA_VERSION = 1;

export type SupabaseEnv = { url: string; key: string };

export type Modules = { documents: string[]; projects: boolean; posts: boolean };

export type ProbeResult =
  | { ok: true; schemaVersion: number; modules: Modules }
  | { ok: false; reason: string };

/** Reads the two public settings. Missing either one simply means static mode. */
export function readSupabaseEnv(env: Record<string, string | undefined> = process.env): SupabaseEnv | null {
  const url = env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();
  if (!url || !key) return null;
  return { url: url.replace(/\/+$/, ""), key };
}

/**
 * A secret key in a NEXT_PUBLIC_ variable would be published inside the
 * site's JavaScript for anyone to read. That is never a "fall back quietly"
 * situation: stop the build.
 */
export function assertPublicKey(key: string) {
  if (key.startsWith("sb_secret_") || looksLikeServiceRoleJwt(key)) {
    throw new Error(
      "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY holds a SECRET key. It would be published in the site's JavaScript. " +
        "Use the publishable key (sb_publishable_…) and rotate the secret key in the Supabase dashboard now.",
    );
  }
}

function looksLikeServiceRoleJwt(key: string): boolean {
  const parts = key.split(".");
  if (parts.length !== 3) return false;
  try {
    const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8")) as { role?: string };
    return payload.role === "service_role";
  } catch {
    return false;
  }
}

function checkShape({ url, key }: SupabaseEnv): string | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return `NEXT_PUBLIC_SUPABASE_URL is not a URL ("${url}")`;
  }
  if (parsed.protocol !== "https:" && parsed.hostname !== "localhost" && parsed.hostname !== "127.0.0.1") {
    return "NEXT_PUBLIC_SUPABASE_URL must use https";
  }
  if (!key.startsWith("sb_publishable_") && key.split(".").length !== 3) {
    return "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY doesn't look like a Supabase publishable key";
  }
  return null;
}

type ProbeOptions = { fetch?: typeof fetch; timeoutMs?: number };

export async function probeSupabase(env: SupabaseEnv | null, { fetch: doFetch = fetch, timeoutMs = 8000 }: ProbeOptions = {}): Promise<ProbeResult> {
  if (!env) return { ok: false, reason: "Supabase is not configured" };
  assertPublicKey(env.key);
  const shapeProblem = checkShape(env);
  if (shapeProblem) return { ok: false, reason: shapeProblem };

  let res: Response;
  try {
    res = await doFetch(`${env.url}/rest/v1/rpc/site_health`, {
      method: "POST",
      // New-style keys are not JWTs: they go in `apikey` only, never as a Bearer token.
      headers: { apikey: env.key, "Content-Type": "application/json" },
      body: "{}",
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (e) {
    const timedOut = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");
    return { ok: false, reason: timedOut ? `no answer within ${timeoutMs} ms (paused or unreachable?)` : `request failed: ${String(e)}` };
  }
  if (res.status === 404) return { ok: false, reason: "site_health() not found: run the migrations in supabase/migrations" };
  if (!res.ok) return { ok: false, reason: `health check returned HTTP ${res.status}` };

  let body: { schema_version?: unknown; modules?: Partial<Modules> };
  try {
    body = await res.json();
  } catch {
    return { ok: false, reason: "health check did not return JSON" };
  }
  const version = typeof body.schema_version === "number" ? body.schema_version : NaN;
  if (!(version >= REQUIRED_SCHEMA_VERSION)) {
    return { ok: false, reason: `database schema is v${body.schema_version ?? "?"}, this site needs v${REQUIRED_SCHEMA_VERSION}: run the migrations` };
  }
  const m = body.modules ?? {};
  return {
    ok: true,
    schemaVersion: version,
    modules: {
      documents: Array.isArray(m.documents) ? m.documents.filter((d): d is string => typeof d === "string") : [],
      projects: m.projects === true,
      posts: m.posts === true,
    },
  };
}
