import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// The site can live under a base path (a GitHub project site is served from
// /<repo>/). Next's <Link> adds it; a plain <a href="/..."> doesn't, and the
// link 404s there while working fine on localhost.
function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return sources(p);
    return /\.tsx$/.test(name) && !/\.test\.tsx$/.test(name) ? [p] : [];
  });
}

describe("internal links", () => {
  it("go through <Link>, so the base path is kept", () => {
    const offenders = sources(join(process.cwd(), "src")).flatMap((file) =>
      readFileSync(file, "utf8")
        .split("\n")
        .map((line, i) => ({ line, i }))
        .filter(({ line }) => /<a\s[^>]*href=["{`]+\/(?!\/)/.test(line))
        .map(({ i }) => `${file.slice(process.cwd().length + 1)}:${i + 1}`),
    );
    expect(offenders).toEqual([]);
  });
});
