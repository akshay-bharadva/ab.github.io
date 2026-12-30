// The admin's Supabase client. Separate from the visitors' read-only client
// (src/lib/live.ts) and loaded only on /admin pages.
//
// The session lives in sessionStorage, not localStorage: a project site on
// <user>.github.io shares its origin with every other Pages site of that
// user, and localStorage would hand the session to all of them for weeks.
// sessionStorage is per tab and gone when the tab closes.
import type { SupabaseClient } from "@supabase/supabase-js";
import { readSupabaseEnv } from "../content/probe";
import { nextScreen, type AdminFacts, type AdminScreen } from "./flow";

const ENV = readSupabaseEnv({
  NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
});

export const adminConfigured = ENV !== null;

let clientPromise: Promise<SupabaseClient> | undefined;

/** Said on window when the database answers a request from this tab with 401. */
export const SESSION_REJECTED = "admin-session-rejected";

// A sign-out the person asked for (the button, the idle lock), so the gate
// doesn't treat it as a session that ended on its own.
let deliberate = false;
export const signingOutOnPurpose = () => deliberate;

/** Signs this tab (or every device) out, on purpose. */
export async function signOutOnPurpose(scope: "local" | "global" = "local"): Promise<void> {
  deliberate = true;
  try {
    const db = await adminClient();
    await db.auth.signOut({ scope });
  } finally {
    // The SIGNED_OUT event is sent during signOut; after that, back to normal.
    setTimeout(() => (deliberate = false), 0);
  }
}

// Where the person was when their session ended, to go back after signing in.
const RETURN_KEY = "admin-return";

/** Remembers an admin page to return to after signing in again. */
export function rememberReturn(path: string): void {
  if (isReturnPath(path)) sessionStorage.setItem(RETURN_KEY, path);
}

/** The page to return to after signing in, once; null if none (or not an admin page). */
export function takeReturn(): string | null {
  const path = sessionStorage.getItem(RETURN_KEY);
  sessionStorage.removeItem(RETURN_KEY);
  return path && isReturnPath(path) ? path : null;
}

/** Only an admin page past the sign-in steps: never another site, never a loop. */
export function isReturnPath(path: string): boolean {
  return /^\/admin\/(?!login\/|mfa\/)[\w\-/]*(\?[\w\-=&%.]*)?(#[\w\-]*)?$/.test(path) && !path.includes("//");
}

/** How long a database request may take before it counts as failed. */
export const REQUEST_TIMEOUT_MS = 15_000;

/**
 * fetch with a time limit. A paused or unreachable project otherwise leaves
 * requests hanging forever and the admin on a spinner. File uploads and
 * downloads (storage) are left alone: a big file can take minutes.
 */
export function timedFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  if (url.includes("/storage/v1/")) return fetch(input, init);
  const limit = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  // AbortSignal.any is missing on older Safari: there, a caller's own signal wins.
  const signal = !init?.signal ? limit : typeof AbortSignal.any === "function" ? AbortSignal.any([init.signal, limit]) : init.signal;
  return fetch(input, { ...init, signal }).then((res) => {
    // The database refused this tab's session: the gate checks it and, if it
    // has really ended, takes the tab to the login (use-admin-gate.ts).
    if (res.status === 401 && url.includes("/rest/v1/") && typeof window !== "undefined") window.dispatchEvent(new Event(SESSION_REJECTED));
    return res;
  });
}

export function adminClient(): Promise<SupabaseClient> {
  if (!ENV) return Promise.reject(new Error("Supabase is not configured"));
  return (clientPromise ??= import("@supabase/supabase-js").then(({ createClient }) =>
    createClient(ENV.url, ENV.key, {
      auth: {
        storage: window.sessionStorage,
        storageKey: "admin-auth",
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
      },
      global: { fetch: timedFetch },
    }),
  ));
}

export type AdminStatus = NonNullable<AdminFacts["status"]>;

/** Gathers what nextScreen() needs. Network errors propagate to the caller. */
export async function currentFacts(): Promise<AdminFacts> {
  if (!ENV) return { configured: false, signedIn: false, verifiedFactors: 0 };
  const db = await adminClient();
  const { data: sessionData } = await db.auth.getSession();
  if (!sessionData.session) return { configured: true, signedIn: false, verifiedFactors: 0 };

  const [status, factors] = await Promise.all([db.rpc("admin_status"), db.auth.mfa.listFactors()]);
  // A stored session the server no longer accepts (signed out everywhere,
  // deleted user, expired refresh): forget it and start at the login.
  const rejected = (s: number | undefined) => s === 401 || s === 403;
  if (rejected(status.status) || rejected(factors.error?.status)) {
    await db.auth.signOut({ scope: "local" });
    return { configured: true, signedIn: false, verifiedFactors: 0 };
  }
  if (status.error) throw new Error(status.error.message);
  if (factors.error) throw new Error(factors.error.message);
  return {
    configured: true,
    signedIn: true,
    status: status.data as AdminStatus,
    verifiedFactors: factors.data.totp.length,
  };
}

export async function currentScreen(): Promise<AdminScreen> {
  return nextScreen(await currentFacts());
}

/** A request that never got an answer, in words, or null if it isn't one. */
export function networkProblem(message: string): { message: string; fix: string } | null {
  const m = message.toLowerCase();
  if (m.includes("timed out") || m.includes("timeout") || m.includes("aborted"))
    return { message: "The database isn’t answering.", fix: "A free Supabase project pauses after a week without visits: restore it from the Supabase dashboard, then try again." };
  if (m.includes("failed to fetch") || m.includes("networkerror") || m.includes("load failed") || m.includes("network"))
    return { message: "Couldn’t reach the database.", fix: "Check your connection, then reload." };
  return null;
}

/** Generic wording on purpose: never reveal whether the email exists. */
export function friendlyAuthError(message: string): string {
  const m = message.toLowerCase();
  if (m.includes("invalid login") || m.includes("invalid credentials") || m.includes("email not confirmed"))
    return "That email and password don’t match.";
  if (m.includes("rate limit") || m.includes("too many")) return "Too many attempts. Wait a few minutes and try again.";
  if (m.includes("invalid totp") || m.includes("invalid code") || m.includes("expired"))
    return "That code didn’t work. Codes change every 30 seconds; try the current one.";
  const net = networkProblem(message);
  if (net) return `${net.message} ${net.fix}`;
  return "Something went wrong. Try again.";
}
