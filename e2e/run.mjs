// End-to-end tests against a mock Supabase (e2e/mock-supabase.mjs).
//   npm run e2e               build in live mode, run every suite
//   npm run e2e -- --no-build reuse the existing out/ (must be a live build)
// Serves out/ like GitHub Pages (unknown paths get 404.html) and drives
// headless Chrome over the DevTools protocol (e2e/cdp.mjs).
import { spawn, spawnSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import { adminSuite } from "./admin.mjs";
import { launch } from "./cdp.mjs";
import { contentSuite } from "./content.mjs";
import { documentsSuite } from "./documents.mjs";
import { liveSuite } from "./live.mjs";
import { calendarSuite } from "./calendar.mjs";
import { focusSuite } from "./focus.mjs";
import { habitsSuite } from "./habits.mjs";
import { learningSuite } from "./learning.mjs";
import { librarySuite } from "./library.mjs";
import { exportSuite } from "./export.mjs";
import { reviewSuite } from "./review.mjs";
import { todaySuite } from "./today.mjs";
import { moneySuite } from "./money.mjs";
import { backupStatusSuite, osSuite } from "./os.mjs";
import { pagesSuite } from "./pages.mjs";

const MOCK = 8787;
const SITE = 4174;
const root = path.resolve(import.meta.dirname, "..");
const out = path.join(root, "out");

let failures = 0;
const ctx = {
  base: `http://localhost:${SITE}`,
  control: (action, body = {}) => fetch(`http://localhost:${MOCK}/__control/${action}`, { method: "POST", body: JSON.stringify(body) }),
  check(name, ok, detail = "") {
    console.log(`${ok ? "✓" : "✗"} ${name}${detail ? `  (${detail})` : ""}`);
    if (!ok) failures++;
  },
  browser: null,
};

const mock = spawn(process.execPath, [path.join(root, "e2e/mock-supabase.mjs")], { env: { ...process.env, PORT: String(MOCK) }, stdio: "ignore" });
for (let i = 0; i < 50; i++) {
  try {
    await fetch(`http://localhost:${MOCK}/rest/v1/posts`);
    break;
  } catch {
    await new Promise((r) => setTimeout(r, 100));
  }
}

let server;
try {
  if (!process.argv.includes("--no-build")) {
    console.log("building in live mode…");
    const build = spawnSync("npx next build && node scripts/fix-export-segments.mjs", {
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
    ctx.check("build ran in live mode", /\[content\] live mode/.test(build.stdout));
  }

  const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".txt": "text/plain", ".woff2": "font/woff2", ".ico": "image/x-icon", ".xml": "application/xml" };
  server = http
    .createServer((req, res) => {
      const p = decodeURIComponent(new URL(req.url, ctx.base).pathname);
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

  ctx.browser = await launch();
  const only = process.argv.find((a) => a.startsWith("--only="))?.slice(7);
  if (!only || only === "live") {
    console.log("\n— live content —");
    await liveSuite(ctx);
  }
  if (!only || only === "pages") {
    console.log("\n— live pages —");
    await pagesSuite(ctx);
  }
  if (!only || only === "admin") {
    console.log("\n— admin sign-in and MFA —");
    await adminSuite(ctx);
  }
  if (!only || only === "content") {
    console.log("\n— editing content and the inbox —");
    await contentSuite(ctx);
  }
  if (!only || only === "content") {
    console.log("\n— editing pages —");
    await documentsSuite(ctx);
  }
  if (!only || only === "content" || only === "os") {
    console.log("\n— personal: tasks and notes —");
    await osSuite(ctx);
    await habitsSuite(ctx);
    await calendarSuite(ctx);
    await moneySuite(ctx);
    await focusSuite(ctx);
    await librarySuite(ctx);
    await learningSuite(ctx);
    await todaySuite(ctx);
    await reviewSuite(ctx);
    await exportSuite(ctx);
    await backupStatusSuite(ctx);
  }
  // --shots=<dir>: after the suites (still signed in), save admin screens in both modes for a visual check.
  const shots = process.argv.find((a) => a.startsWith("--shots="))?.slice(8);
  if (shots) {
    const b = ctx.browser;
    for (const mode of ["light", "dark"]) {
      await b.eval(`localStorage.setItem('admin-mode', '${mode}')`);
      for (const [name, url] of [["overview", "/admin/"], ["posts", "/admin/posts/"], ["editor", "/admin/posts/edit/"], ["messages", "/admin/messages/"], ["security", "/admin/security/"], ["pages", "/admin/pages/about/"], ["tasks", "/admin/tasks/"], ["notes", "/admin/notes/"], ["habits", "/admin/habits/"], ["calendar", "/admin/calendar/"], ["money", "/admin/money/#transactions"], ["budget", "/admin/money/#budget"], ["focus", "/admin/focus/"], ["library", "/admin/library/"], ["learning", "/admin/learning/"], ["review", "/admin/review/"], ["export", "/admin/export/"]]) {
        await b.goto(`${ctx.base}${url}`, 200);
        await b.waitFor(`!!document.querySelector('main h1, main textarea') && !document.querySelector('.animate-pulse')`, 8000).catch(() => {});
        await new Promise((r) => setTimeout(r, 400));
        await b.screenshot(path.join(shots, `${name}-${mode}.png`));
      }
    }
    console.log(`screenshots saved to ${shots}`);
  }
  const errors = ctx.browser.logs.filter((l) => l.startsWith("exception"));
  ctx.check("no uncaught exceptions", errors.length === 0, errors.join("; "));
} finally {
  await ctx.browser?.close();
  server?.close();
  mock.kill();
}

console.log(failures ? `\n${failures} check(s) failed` : "\nall e2e checks passed");
console.log("Note: out/ now holds a build pointed at the mock. Run `npm run build` before previewing or deploying by hand.");
process.exit(failures ? 1 : 0);
