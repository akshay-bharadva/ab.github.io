// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { friendlyAuthError, isReturnPath, networkProblem, SESSION_REJECTED, timedFetch } from "./client";

describe("networkProblem", () => {
  it("names a request that timed out, and says how to wake a paused project", () => {
    const p = networkProblem("TimeoutError: signal timed out");
    expect(p?.message).toBe("The database isn’t answering.");
    expect(p?.fix).toMatch(/Supabase dashboard/);
  });
  it("names a connection that failed", () => {
    expect(networkProblem("TypeError: Failed to fetch")?.message).toBe("Couldn’t reach the database.");
    expect(networkProblem("Load failed")?.message).toBe("Couldn’t reach the database."); // Safari
  });
  it("leaves other errors alone", () => {
    expect(networkProblem("duplicate key value violates unique constraint")).toBeNull();
  });
});

describe("friendlyAuthError", () => {
  it("uses the same words for an unreachable database", () => {
    expect(friendlyAuthError("signal timed out")).toMatch(/^The database isn’t answering\./);
  });
  it("still never says whether an email exists", () => {
    expect(friendlyAuthError("Invalid login credentials")).toBe("That email and password don’t match.");
  });
});

describe("timedFetch", () => {
  afterEach(() => vi.unstubAllGlobals());
  const capture = () => {
    const calls: (RequestInit | undefined)[] = [];
    vi.stubGlobal("fetch", (_: unknown, init?: RequestInit) => (calls.push(init), Promise.resolve(new Response("{}"))));
    return calls;
  };

  it("gives database requests a time limit", async () => {
    const calls = capture();
    await timedFetch("https://x.supabase.co/rest/v1/tasks");
    expect(calls[0]?.signal).toBeInstanceOf(AbortSignal);
  });
  it("keeps the caller's own signal working", async () => {
    const calls = capture();
    const own = new AbortController();
    await timedFetch("https://x.supabase.co/rest/v1/tasks", { signal: own.signal });
    own.abort();
    expect(calls[0]?.signal?.aborted).toBe(true);
  });
  it("leaves file uploads and downloads without a limit", async () => {
    const calls = capture();
    await timedFetch("https://x.supabase.co/storage/v1/object/os-files/a.jpg", { method: "POST" });
    expect(calls[0]?.signal).toBeUndefined();
  });
});

describe("session rejected", () => {
  afterEach(() => vi.unstubAllGlobals());
  const answer = (status: number) => vi.stubGlobal("fetch", () => Promise.resolve(new Response("{}", { status })));
  const heard = () => {
    const seen = { n: 0 };
    const on = () => seen.n++;
    window.addEventListener(SESSION_REJECTED, on);
    return { seen, stop: () => window.removeEventListener(SESSION_REJECTED, on) };
  };

  it("says so when the database answers 401", async () => {
    answer(401);
    const h = heard();
    await timedFetch("https://x.supabase.co/rest/v1/tasks");
    h.stop();
    expect(h.seen.n).toBe(1);
  });
  it("stays quiet for other answers and for sign-in requests", async () => {
    const h = heard();
    answer(403);
    await timedFetch("https://x.supabase.co/rest/v1/tasks");
    answer(401);
    await timedFetch("https://x.supabase.co/auth/v1/token?grant_type=password");
    h.stop();
    expect(h.seen.n).toBe(0);
  });
});

describe("isReturnPath", () => {
  it("accepts admin pages, with their query and hash", () => {
    for (const p of ["/admin/", "/admin/tasks/", "/admin/tasks/?view=board", "/admin/money/#budget", "/admin/whiteboard/?id=6f1c-2a"]) expect(isReturnPath(p), p).toBe(true);
  });
  it("refuses the sign-in steps, other sites and anything odd", () => {
    for (const p of ["/admin/login/", "/admin/mfa/", "/admin/mfa/setup/", "https://evil.example/admin/", "//evil.example/admin/", "/admin//evil", "/blog/", "/admin/<script>", "admin/tasks/"]) expect(isReturnPath(p), p).toBe(false);
  });
});
