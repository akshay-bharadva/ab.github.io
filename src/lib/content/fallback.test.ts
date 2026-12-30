import { describe, expect, it, vi } from "vitest";
import { lazyRepo, withFallback } from "./fallback";
import type { ContentRepository, PostSummary } from "./types";

const post = (slug: string) => ({ slug }) as unknown as PostSummary;

function repo(overrides: Partial<ContentRepository>, name: string): ContentRepository {
  const fail = (m: string) => async () => {
    throw new Error(`${name}.${m} not stubbed`);
  };
  return {
    site: fail("site"),
    home: fail("home"),
    about: fail("about"),
    now: fail("now"),
    uses: fail("uses"),
    projects: async () => [],
    project: async () => null,
    posts: async () => [],
    post: async () => null,
    ...overrides,
  } as ContentRepository;
}

const local = repo(
  {
    site: async () => ({ name: "Local" }) as never,
    posts: async () => [post("local-post")],
    post: async (s) => (s === "local-post" ? ({ slug: s, html: "local" } as never) : null),
  },
  "local",
);

describe("withFallback", () => {
  it("uses the database when it answers", async () => {
    const db = repo({ site: async () => ({ name: "DB" }) as never }, "db");
    expect((await withFallback(db, local).site()).name).toBe("DB");
  });

  it("falls back when the database errors, and says why", async () => {
    const onFallback = vi.fn();
    const db = repo({ site: async () => Promise.reject(new Error("boom")) }, "db");
    expect((await withFallback(db, local, { onFallback }).site()).name).toBe("Local");
    expect(onFallback).toHaveBeenCalledWith("site", expect.objectContaining({ message: "boom" }));
  });

  it("falls back when the database is too slow", async () => {
    const db = repo({ site: () => new Promise(() => {}) }, "db");
    expect((await withFallback(db, local, { timeoutMs: 20 }).site()).name).toBe("Local");
  });

  it("uses repo files when a database table is empty", async () => {
    const r = withFallback(repo({}, "db"), local);
    expect((await r.posts()).map((p) => p.slug)).toEqual(["local-post"]);
    expect(await r.post("local-post")).toMatchObject({ html: "local" });
  });

  it("with emptyIsReal, an empty table means none, never the repo files", async () => {
    const onFallback = vi.fn();
    const r = withFallback(repo({}, "db"), local, { emptyIsReal: true, onFallback });
    expect(await r.posts()).toEqual([]);
    expect(await r.post("local-post")).toBeNull();
    expect(onFallback).not.toHaveBeenCalled();
  });

  it("keeps list and detail on the same source", async () => {
    const db = repo(
      {
        posts: async () => [post("db-post")],
        post: async (s) => (s === "db-post" ? ({ slug: s, html: "db" } as never) : null),
      },
      "db",
    );
    const r = withFallback(db, local);
    expect((await r.posts()).map((p) => p.slug)).toEqual(["db-post"]);
    expect(await r.post("db-post")).toMatchObject({ html: "db" });
    // A local-only slug is not served once the database owns the collection.
    expect(await r.post("local-post")).toBeNull();
  });

  it("asks the database for the list only once", async () => {
    const posts = vi.fn(async () => [post("db-post")]);
    const r = withFallback(repo({ posts }, "db"), local);
    await Promise.all([r.posts(), r.posts(), r.post("db-post")]);
    expect(posts).toHaveBeenCalledTimes(1);
  });

  it("serves the repo copy if one item read fails mid-build", async () => {
    const db = repo(
      {
        posts: async () => [post("local-post")],
        post: async () => Promise.reject(new Error("flaky")),
      },
      "db",
    );
    expect(await withFallback(db, local).post("local-post")).toMatchObject({ html: "local" });
  });
});

describe("lazyRepo", () => {
  it("resolves its source once, on first use", async () => {
    const resolve = vi.fn(async () => local);
    const r = lazyRepo(resolve);
    expect(resolve).not.toHaveBeenCalled();
    await Promise.all([r.site(), r.posts()]);
    expect(resolve).toHaveBeenCalledTimes(1);
  });
});
