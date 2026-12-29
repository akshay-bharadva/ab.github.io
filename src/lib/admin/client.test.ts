import { afterEach, describe, expect, it, vi } from "vitest";
import { friendlyAuthError, networkProblem, timedFetch } from "./client";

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
