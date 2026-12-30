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
import { editorSuite } from "./editor.mjs";
import { dailySuite } from "./daily.mjs";
import { documentsSuite } from "./documents.mjs";
import { liveSuite } from "./live.mjs";
import { calendarSuite } from "./calendar.mjs";
import { focusSuite } from "./focus.mjs";
import { habitsSuite } from "./habits.mjs";
import { learningSuite } from "./learning.mjs";
import { librarySuite } from "./library.mjs";
import { driveSuite } from "./drive.mjs";
import { memoriesSuite } from "./memories.mjs";
import { peopleSuite } from "./people.mjs";
import { urgesSuite } from "./urges.mjs";
import { canvasSuite } from "./canvas.mjs";
import { inventorySuite } from "./inventory.mjs";
import { discoverSuite } from "./discover.mjs";
import { analyticsSuite } from "./analytics.mjs";
import { exportSuite } from "./export.mjs";
import { navSuite } from "./nav.mjs";
import { pwaSuite } from "./pwa.mjs";
import { growSuite } from "./grow.mjs";
import { taskRulesSuite } from "./task-rules.mjs";
import { mindSuite } from "./mind.mjs";
import { remindersSuite } from "./reminders.mjs";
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
  // Make the static site unreachable (connections dropped), like being offline, for every
  // request including the service worker's own, which DevTools' offline mode doesn't cover.
  siteOffline: false,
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
const env = {
  ...process.env,
  NEXT_PUBLIC_BASE_PATH: "",
  NEXT_PUBLIC_SUPABASE_URL: `http://localhost:${MOCK}`,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_e2e",
  // Any valid P-256 public key will do (this one is RFC 8291's published example).
  NEXT_PUBLIC_VAPID_PUBLIC_KEY: "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8",
};
try {
  if (!process.argv.includes("--no-build")) {
    console.log("building in live mode…");
    const build = spawnSync("node scripts/copy-excalidraw-assets.mjs && node scripts/clear-fetch-cache.mjs && npx next build && node scripts/fix-export-segments.mjs", {
      cwd: root,
      shell: true,
      encoding: "utf8",
      env,
    });
    if (build.status !== 0) throw new Error(`build failed:\n${build.stdout}\n${build.stderr}`);
    ctx.check("build ran in live mode", /\[content\] live mode/.test(build.stdout));
  }

  const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".txt": "text/plain", ".woff2": "font/woff2", ".ico": "image/x-icon", ".xml": "application/xml", ".png": "image/png", ".webmanifest": "application/manifest+json", ".json": "application/json" };
  server = http
    .createServer((req, res) => {
      if (ctx.siteOffline) return req.socket.destroy();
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
  const solo = { daily: dailySuite, rules: taskRulesSuite, editor: editorSuite, canvas: canvasSuite, inventory: inventorySuite, discover: discoverSuite, analytics: analyticsSuite }[only];
  if (solo) {
    await adminSuite(ctx);
    await contentSuite(ctx);
    await solo(ctx);
  }
  if (!only || only === "content" || only === "os") {
    console.log("\n— personal: tasks and notes —");
    await osSuite(ctx);
    await editorSuite(ctx);
    await habitsSuite(ctx);
    await calendarSuite(ctx);
    await moneySuite(ctx);
    await focusSuite(ctx);
    await librarySuite(ctx);
    await learningSuite(ctx);
    await todaySuite(ctx);
    await reviewSuite(ctx);
    await exportSuite(ctx);
    await remindersSuite(ctx);
    await mindSuite(ctx);
    await growSuite(ctx);
    await driveSuite(ctx);
    await memoriesSuite(ctx);
    await peopleSuite(ctx);
    await urgesSuite(ctx);
    await canvasSuite(ctx);
    await inventorySuite(ctx);
    await discoverSuite(ctx);
    await analyticsSuite(ctx);
    await dailySuite(ctx);
    await taskRulesSuite(ctx);
    await navSuite(ctx);
    await pwaSuite(ctx);
    await backupStatusSuite(ctx);
  }
  // --shots=<dir>: after the suites (still signed in), save admin screens in both modes for a visual check.
  const shots = process.argv.find((a) => a.startsWith("--shots="))?.slice(8);
  if (shots) {
    const b = ctx.browser;
    for (const mode of ["light", "dark"]) {
      await b.eval(`localStorage.setItem('admin-mode', '${mode}')`);
      for (const [name, url] of [["overview", "/admin/"], ["site", "/admin/site/"], ["posts", "/admin/posts/"], ["editor", "/admin/posts/edit/"], ["messages", "/admin/messages/"], ["security", "/admin/security/"], ["pages", "/admin/pages/about/"], ["tasks", "/admin/tasks/"], ["notes", "/admin/notes/"], ["habits", "/admin/habits/"], ["calendar", "/admin/calendar/"], ["money", "/admin/money/#transactions"], ["budget", "/admin/money/#budget"], ["focus", "/admin/focus/"], ["tasks-board", "/admin/tasks/#board"], ["library", "/admin/library/"], ["learning", "/admin/learning/"], ["review", "/admin/review/"], ["export", "/admin/export/"], ["reminders", "/admin/reminders/"], ["mind", "/admin/mind/"], ["mind-pass", "/admin/mind/pass/"], ["mind-worry", "/admin/mind/worry/"], ["mind-untangle", "/admin/mind/untangle/"], ["mind-ground", "/admin/mind/ground/"], ["mind-folp", "/admin/mind/folp/"], ["mind-fomo", "/admin/mind/fomo/"], ["mind-kind", "/admin/mind/kind/"], ["mind-good", "/admin/mind/good/"], ["mind-treats", "/admin/mind/treats/"], ["mind-values", "/admin/mind/values/"], ["mind-wheel", "/admin/mind/wheel/"], ["tasks-customize", "/admin/tasks/customize/"], ["drive", "/admin/drive/"], ["mind-memories", "/admin/mind/memories/"], ["mind-letters", "/admin/mind/letters/"], ["people", "/admin/people/"], ["mind-boundaries", "/admin/mind/boundaries/"], ["mind-urges", "/admin/mind/urges/"], ["whiteboard", "/admin/whiteboard/"], ["mindmaps", "/admin/mindmaps/"], ["inventory", "/admin/inventory/"], ["discover", "/admin/discover/"], ["discover-try", "/admin/discover/#try"], ["analytics", "/admin/analytics/"], ["insights", "/admin/mind/insights/"]]) {
        await b.goto(`${ctx.base}${url}`, 200);
        await b.waitFor(`!!document.querySelector('main h1, main textarea') && !document.querySelector('.animate-pulse')`, 8000).catch(() => {});
        await new Promise((r) => setTimeout(r, 400));
        await b.screenshot(path.join(shots, `${name}-${mode}.png`));
        // Today's lower cards (week goals, the year) sit below the fold.
        if (name === "overview") {
          await b.eval(`document.querySelector('[data-testid=year]')?.scrollIntoView({ block: 'end' })`);
          await new Promise((r) => setTimeout(r, 200));
          await b.screenshot(path.join(shots, `overview-lower-${mode}.png`));
        }
      }
    }
    // The same screens on an iPad (portrait, touch), to check layout and touch sizing.
    await b.eval(`localStorage.setItem('admin-mode', 'light')`);
    await b.send("Emulation.setDeviceMetricsOverride", { width: 820, height: 1180, deviceScaleFactor: 1, mobile: true });
    await b.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
    try {
      const tooWide = [];
      ctx.check("ipad: touch screens are detected as coarse pointers", await b.eval(`matchMedia('(pointer: coarse)').matches`));
      for (const [name, url] of [["overview", "/admin/"], ["tasks", "/admin/tasks/"], ["calendar", "/admin/calendar/"], ["notes", "/admin/notes/"], ["money", "/admin/money/#transactions"], ["review", "/admin/review/"]]) {
        await b.goto(`${ctx.base}${url}`, 200);
        await b.waitFor(`!!document.querySelector('main h1, main textarea') && !document.querySelector('.animate-pulse')`, 8000).catch(() => {});
        await new Promise((r) => setTimeout(r, 400));
        await b.screenshot(path.join(shots, `ipad-${name}.png`));
        // Nothing wider than the screen: sideways scrolling on a tablet is a layout bug.
        const wide = await b.eval(`document.documentElement.scrollWidth - innerWidth`);
        if (wide > 0) tooWide.push(`${name} +${wide}px`);
      }
      ctx.check("ipad: no page scrolls sideways", tooWide.length === 0, tooWide.join(", "));
      // And a phone: Today with the bottom bar, and the capture sheet.
      await b.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
      await b.goto(`${ctx.base}/admin/`, 200);
      await b.waitFor(`!!document.querySelector('main h1') && !document.querySelector('.animate-pulse')`, 8000).catch(() => {});
      await new Promise((r) => setTimeout(r, 400));
      await b.screenshot(path.join(shots, "phone-today.png"));
      await b.eval(`document.querySelector('[data-testid=bottom-bar] [aria-label=Capture]')?.click()`);
      await new Promise((r) => setTimeout(r, 600));
      await b.screenshot(path.join(shots, "phone-capture.png"));
    } finally {
      await b.send("Emulation.setTouchEmulationEnabled", { enabled: false });
      await b.send("Emulation.clearDeviceMetricsOverride");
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
