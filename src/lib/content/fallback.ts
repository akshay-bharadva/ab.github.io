import type { ContentRepository } from "./types";

type Options = {
  /** Give up on the primary source after this long. */
  timeoutMs?: number;
  /** Told about every fallback, so builds can log why. */
  onFallback?: (method: string, reason: unknown) => void;
  /**
   * An empty table is the real answer (none yet), not a reason to use the
   * repo files. For CONTENT_SOURCE=database, where those files are examples.
   */
  emptyIsReal?: boolean;
};

function withTimeout<T>(p: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  return Promise.race([
    p,
    new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(`${label}: no answer within ${ms} ms`)), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

/**
 * Wraps a primary source (Supabase) with a fallback (repo files).
 *
 * Rules, chosen so a visitor never sees a broken or blank page:
 *  - Singletons (site, home, …): primary if it answers with valid data, else fallback.
 *  - Collections (projects, posts): one source per collection, decided on the
 *    first call. Primary wins if it answers AND has at least one item; an empty
 *    or failing table means the repo files are used (with emptyIsReal, only a
 *    failing one). List and detail pages then always agree, so every listed
 *    slug has a page.
 */
export function withFallback(primary: ContentRepository, fallback: ContentRepository, { timeoutMs = 8000, onFallback, emptyIsReal = false }: Options = {}): ContentRepository {
  async function attempt<T>(method: string, run: (r: ContentRepository) => Promise<T>): Promise<T> {
    try {
      return await withTimeout(run(primary), timeoutMs, method);
    } catch (e) {
      onFallback?.(method, e);
      return run(fallback);
    }
  }

  function collection<L extends { slug: string }[], I>(
    name: string,
    list: (r: ContentRepository) => Promise<L>,
    item: (r: ContentRepository, slug: string) => Promise<I | null>,
  ) {
    let source: Promise<{ repo: ContentRepository; items: L }> | undefined;
    const choose = () =>
      (source ??= (async () => {
        try {
          const items = await withTimeout(list(primary), timeoutMs, name);
          if (items.length > 0 || emptyIsReal) return { repo: primary, items };
          onFallback?.(name, new Error("no published items in the database"));
        } catch (e) {
          onFallback?.(name, e);
        }
        return { repo: fallback, items: await list(fallback) };
      })());

    return {
      list: async () => (await choose()).items,
      item: async (slug: string) => {
        const { repo } = await choose();
        if (repo === fallback) return item(fallback, slug);
        try {
          return await withTimeout(item(primary, slug), timeoutMs, `${name}/${slug}`);
        } catch (e) {
          // The list came from the database but this one read failed: keep the build alive.
          onFallback?.(`${name}/${slug}`, e);
          return item(fallback, slug);
        }
      },
    };
  }

  const projects = collection("projects", (r) => r.projects(), (r, s) => r.project(s));
  const posts = collection("posts", (r) => r.posts(), (r, s) => r.post(s));

  return {
    site: () => attempt("site", (r) => r.site()),
    home: () => attempt("home", (r) => r.home()),
    about: () => attempt("about", (r) => r.about()),
    now: () => attempt("now", (r) => r.now()),
    uses: () => attempt("uses", (r) => r.uses()),
    projects: projects.list,
    project: projects.item,
    posts: posts.list,
    post: posts.item,
  };
}

/**
 * A repository that decides its source on first use: probe once, then either
 * the database-with-fallback or the repo files alone.
 */
export function lazyRepo(resolve: () => Promise<ContentRepository>): ContentRepository {
  let repo: Promise<ContentRepository> | undefined;
  const get = () => (repo ??= resolve());
  return {
    site: async () => (await get()).site(),
    home: async () => (await get()).home(),
    about: async () => (await get()).about(),
    now: async () => (await get()).now(),
    uses: async () => (await get()).uses(),
    projects: async () => (await get()).projects(),
    project: async (s) => (await get()).project(s),
    posts: async () => (await get()).posts(),
    post: async (s) => (await get()).post(s),
  };
}
