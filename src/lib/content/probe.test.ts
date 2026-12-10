import { describe, expect, it } from "vitest";
import { REQUIRED_SCHEMA_VERSION, assertPublicKey, probeSupabase, readSupabaseEnv } from "./probe";

const env = { url: "https://abc.supabase.co", key: "sb_publishable_123" };
const json = (body: unknown, status = 200) =>
  (async () => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } })) as unknown as typeof fetch;

describe("readSupabaseEnv", () => {
  it("is null unless both settings exist", () => {
    expect(readSupabaseEnv({})).toBeNull();
    expect(readSupabaseEnv({ NEXT_PUBLIC_SUPABASE_URL: "https://x.supabase.co" })).toBeNull();
    expect(
      readSupabaseEnv({ NEXT_PUBLIC_SUPABASE_URL: "https://x.supabase.co/", NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: " k " }),
    ).toEqual({ url: "https://x.supabase.co", key: "k" });
  });
});

describe("assertPublicKey", () => {
  it("stops the build when a secret key is in a public variable", () => {
    expect(() => assertPublicKey("sb_secret_abc")).toThrow(/SECRET key/);
    const payload = Buffer.from(JSON.stringify({ role: "service_role" })).toString("base64url");
    expect(() => assertPublicKey(`x.${payload}.y`)).toThrow(/SECRET key/);
  });
  it("accepts publishable and legacy anon keys", () => {
    expect(() => assertPublicKey("sb_publishable_abc")).not.toThrow();
    const anon = Buffer.from(JSON.stringify({ role: "anon" })).toString("base64url");
    expect(() => assertPublicKey(`x.${anon}.y`)).not.toThrow();
  });
});

describe("probeSupabase", () => {
  it("is static without settings", async () => {
    expect(await probeSupabase(null)).toEqual({ ok: false, reason: "Supabase is not configured" });
  });

  it("rejects a malformed URL or key without calling the network", async () => {
    const never = (async () => {
      throw new Error("should not fetch");
    }) as unknown as typeof fetch;
    expect((await probeSupabase({ url: "not a url", key: env.key }, { fetch: never })).ok).toBe(false);
    expect((await probeSupabase({ url: "http://abc.supabase.co", key: env.key }, { fetch: never })).ok).toBe(false);
    expect((await probeSupabase({ url: env.url, key: "nonsense" }, { fetch: never })).ok).toBe(false);
  });

  it("sends the key only in the apikey header", async () => {
    let headers: Record<string, string> = {};
    const spy = (async (_url: string, init: RequestInit) => {
      headers = init.headers as Record<string, string>;
      return new Response(JSON.stringify({ schema_version: 1, modules: {} }));
    }) as unknown as typeof fetch;
    await probeSupabase(env, { fetch: spy });
    expect(headers.apikey).toBe(env.key);
    expect(headers).not.toHaveProperty("Authorization");
  });

  it("is live with a current schema", async () => {
    const r = await probeSupabase(env, {
      fetch: json({ schema_version: REQUIRED_SCHEMA_VERSION, modules: { documents: ["site"], projects: true, posts: false } }),
    });
    expect(r).toEqual({ ok: true, schemaVersion: 1, modules: { documents: ["site"], projects: true, posts: false } });
  });

  it("is static when migrations haven't run or are behind", async () => {
    expect(await probeSupabase(env, { fetch: json({}, 404) })).toMatchObject({ ok: false, reason: expect.stringMatching(/migrations/) });
    expect(await probeSupabase(env, { fetch: json({ schema_version: 0 }) })).toMatchObject({ ok: false, reason: expect.stringMatching(/needs v1/) });
  });

  it("is static when the database doesn't answer in time (e.g. paused)", async () => {
    const hang = ((_u: string, init: RequestInit) =>
      new Promise((_, reject) => init.signal?.addEventListener("abort", () => reject(init.signal?.reason)))) as unknown as typeof fetch;
    const r = await probeSupabase(env, { fetch: hang, timeoutMs: 30 });
    expect(r).toMatchObject({ ok: false, reason: expect.stringMatching(/no answer within 30 ms/) });
  });

  it("is static on server errors and bad JSON", async () => {
    expect((await probeSupabase(env, { fetch: json({}, 503) })).ok).toBe(false);
    const notJson = (async () => new Response("<html>")) as unknown as typeof fetch;
    expect((await probeSupabase(env, { fetch: notJson })).ok).toBe(false);
  });
});
