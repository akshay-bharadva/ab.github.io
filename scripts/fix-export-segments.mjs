// Works around a Windows-only bug in `next build` with `output: "export"`.
//
// Next names each route's prefetch payload after its segment path with dots,
// e.g. out/admin/posts/edit/__next.admin.posts.edit.__PAGE__.txt, and the
// browser asks for exactly that name. On Windows the exporter builds the path
// with backslashes, which its "/" → "." step misses, so the file lands in nested
// folders instead (__next.admin\posts\edit\__PAGE__.txt). The browser's
// request then 404s and Next falls back to full page loads on every in-app
// navigation. This moves those files to the names the browser requests.
// On Linux and macOS (including the GitHub Actions deploy) there is nothing
// to move and it does nothing.
import { existsSync, readdirSync, renameSync, rmSync, statSync } from "node:fs";
import path from "node:path";

const out = path.resolve(process.argv[2] ?? "out");
if (!existsSync(out)) {
  console.error(`fix-export-segments: ${out} doesn't exist; run next build first.`);
  process.exit(1);
}

let moved = 0;
const filesUnder = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? filesUnder(path.join(dir, e.name)) : [path.join(dir, e.name)]));

function walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const full = path.join(dir, entry.name);
    if (entry.name.startsWith("__next.")) {
      // A misplaced payload folder: flatten every file in it to a dotted name beside it.
      for (const file of filesUnder(full)) {
        const dotted = [entry.name, ...path.relative(full, file).split(path.sep)].join(".");
        renameSync(file, path.join(dir, dotted));
        moved++;
      }
      rmSync(full, { recursive: true, force: true });
    } else {
      walk(full);
    }
  }
}

walk(out);
if (moved) console.log(`fix-export-segments: moved ${moved} prefetch file${moved === 1 ? "" : "s"} to the names the browser requests.`);
// Fail loudly if a folder somehow survived, rather than shipping a site that reloads on every click.
const left = (function find(dir) {
  return readdirSync(dir).some((n) => {
    const p = path.join(dir, n);
    return statSync(p).isDirectory() && (n.startsWith("__next.") || find(p));
  });
})(out);
if (left) {
  console.error("fix-export-segments: a __next.* folder is still in the export.");
  process.exit(1);
}
