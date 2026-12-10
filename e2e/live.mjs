// End-to-end test of live mode (tiers 2 and 3) against a mock Supabase API.
//   npm run e2e:live
// Starts the mock, builds the site in live mode, serves out/ like GitHub
// Pages (unknown paths get 404.html), and drives headless Chrome through:
// built page, edit after build, publish after build, unknown slug, outage.
import { spawn, spawnSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import { launch } from "./cdp.mjs";

const MOCK = 8787;
const SITE = 4174;
const root = path.resolve(import.meta.dirname, "..");
const out = path.join(root, "out");
const base = `http://localhost:${SITE}`;
const control = (action, body = {}) =>
  fetch(`http://localhost:${MOCK}/__control/${action}`, { method: "POST", body: JSON.stringify(body) });

let failures = 0;
function check(name, ok, detail = "") {
  console.log(`${ok ? "✓" : "✗"} ${name}${detail ? `  (${detail})` : ""}`);
  if (!ok) failures++;
}

// ── 1. mock API ──
const mock = spawn(process.execPath, [path.join(root, "e2e/mock-supabase.mjs")], {
  env: { ...process.env, PORT: String(MOCK) },
  stdio: "ignore",
});
for (let i = 0; i < 50; i++) {
  try {
    await fetch(`http://localhost:${MOCK}/rest/v1/posts`);
    break;
  } catch {
    await new Promise((r) => setTimeout(r, 100));
  }
}

let server;
let browser;
try {
  // ── 2. live-mode build ──
  if (!process.argv.includes("--no-build")) {
    console.log("building in live mode…");
    const build = spawnSync("npx", ["next", "build"], {
      cwd: root,
      shell: true,
      encoding: "utf8",
      env: {
        ...process.env,
        NEXT_PUBLIC_BASE_PATH: "",
        NEXT_PUBLIC_SUPABASE_URL: `http://localhost:${MOCK}`,
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_e2e",
      },
    });
    if (build.status !== 0) throw new Error(`build failed:\n${build.stdout}\n${build.stderr}`);
    check("build ran in live mode", /\[content\] live mode/.test(build.stdout));
  }

  // ── 3. GitHub-Pages-like static server ──
  const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".txt": "text/plain", ".json": "application/json", ".woff2": "font/woff2", ".ico": "image/x-icon", ".xml": "application/xml" };
  server = http
    .createServer((req, res) => {
      const p = decodeURIComponent(new URL(req.url, base).pathname);
      let file = path.join(out, p);
      if (existsSync(file) && statSync(file).isDirectory()) file = path.join(file, "index.html");
      let status = 200;
      if (!file.startsWith(out) || !existsSync(file)) {
        file = path.join(out, "404.html");
        status = 404;
      }
      res.writeHead(status, { "Content-Type": types[path.extname(file)] ?? "application/octet-stream" });
      res.end(readFileSync(file));
    })
    .listen(SITE);

  browser = await launch();
  const b = browser;
  const h1s = () => b.eval(`[...document.querySelectorAll('h1')].filter(h=>h.offsetParent!==null).map(h=>h.textContent).join(' | ')`);
  const notFoundVisible = `[...document.querySelectorAll('h1')].some(h=>h.textContent.includes('doesn’t exist') && h.offsetParent!==null)`;

  // Built page, database unchanged: no swap.
  await b.goto(`${base}/blog/hello-db/`, 3000);
  check("built post renders the built version", (await h1s()) === "Hello from the database");
  check("…and is not replaced when nothing changed", !(await b.eval(`!!document.querySelector('[data-live]')`)));

  // Tier 2: edited after the build.
  await control("touch", { slug: "hello-db", title: "Edited after the build", body_md: "## Fresh\n\nNew text from the database." });
  await b.goto(`${base}/blog/hello-db/`, 200);
  const swapped = await b.waitFor(`document.querySelector('[data-live="updated"] h1')?.textContent`, 10000);
  check("tier 2: edited post swaps in the new version", swapped === "Edited after the build", swapped);
  check("…including the new body", await b.eval(`document.body.textContent.includes('New text from the database')`));

  // Tier 3: published after the build. Watch for a 404 flash while resolving.
  await control("publish", { slug: "fresh-post", title: "Published after the build", body_md: "## Hi\n\n```python\nprint('x')\n```" });
  await b.goto(`${base}/blog/fresh-post/`, 0);
  let flashed = false;
  const t0 = Date.now();
  let resolved = "";
  while (Date.now() - t0 < 12000) {
    const [flash, title] = await b.eval(`[${notFoundVisible}, document.querySelector('article h1')?.textContent ?? '']`).catch(() => [false, ""]);
    if (flash && !(await b.eval(`document.readyState === 'loading'`).catch(() => true))) flashed = true;
    if (title) {
      resolved = title;
      break;
    }
    await new Promise((r) => setTimeout(r, 40));
  }
  check("tier 3: new post opens at its URL", resolved === "Published after the build", `${Date.now() - t0} ms`);
  check("…without flashing the 404 text first", !flashed);
  check("…with highlighted code", await b.eval(`!!document.querySelector('pre.shiki')`));
  check("…and the page title updated", (await b.eval("document.title")).startsWith("Published after the build"));

  // Unknown slug: falls back to the 404 page.
  await b.goto(`${base}/blog/not-a-real-post/`, 200);
  check("unknown slug shows the 404 page", Boolean(await b.waitFor(notFoundVisible, 10000)));
  await b.goto(`${base}/nothing/here/`, 1500);
  check("non-content path shows the 404 page immediately", await b.eval(notFoundVisible));

  // Outage: the database hangs (like a paused project).
  await control("down");
  await b.goto(`${base}/blog/hello-db/`, 1500);
  check("outage: built post still renders", (await h1s()).length > 0 && !(await b.eval(notFoundVisible)));
  await b.goto(`${base}/blog/during-outage/`, 200);
  const tOut = Date.now();
  const gaveUp = await b.waitFor(notFoundVisible, 15000);
  check("outage: unknown URL gives up and shows 404", Boolean(gaveUp), `${Date.now() - tOut} ms`);
  check("…and stops asking for a while", await b.eval(`Number(sessionStorage.getItem('live:down-until')) > Date.now()`));
  await b.goto(`${base}/blog/during-outage-2/`, 300);
  check("…so the next 404 shows instantly", await b.eval(notFoundVisible));
  await control("up");

  const errors = b.logs.filter((l) => l.startsWith("exception"));
  check("no uncaught exceptions", errors.length === 0, errors.join("; "));
} finally {
  await browser?.close();
  server?.close();
  mock.kill();
}

console.log(failures ? `\n${failures} check(s) failed` : "\nall live-mode checks passed");
console.log("Note: out/ now holds a live-mode build pointed at the mock. Run `npm run build` before previewing.");
process.exit(failures ? 1 : 0);
