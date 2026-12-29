// Analytics: the public site's anonymous page-view beacon, the admin report, the owner's opt-out; life insights from seeded data.

export async function analyticsSuite(ctx) {
  const b = ctx.browser;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const q = (s) => JSON.stringify(s);
  const MOCK = "http://localhost:8787";
  let jwt = null;
  const api = async (path, init = {}) => {
    const r = await fetch(`${MOCK}/rest/v1/${path}`, {
      ...init,
      headers: { apikey: "x", Authorization: `Bearer ${jwt}`, "Content-Type": "application/json", "Accept-Profile": "os", "Content-Profile": "os", Prefer: "return=representation", ...(init.headers ?? {}) },
    });
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  const rows = async (path) => (await api(path)).body ?? [];
  const eventually = async (fn, ms = 4000) => {
    for (let t = 0; t < ms / 100; t++) {
      if (await fn()) return true;
      await sleep(100);
    }
    return false;
  };
  const open = async (path) => {
    await b.goto(`${ctx.base}${path}?v=${Date.now()}`, 200);
    await b.waitFor(`!!document.querySelector('main h1') && !document.querySelector('main .animate-pulse')`, 15000);
    await sleep(250);
  };
  const text = (sel) => b.eval(`document.querySelector(${q(sel)})?.innerText ?? ''`);
  const utc = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
  const local = (n) => {
    const d = new Date(Date.now() - n * 864e5);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };

  await open("/admin/analytics/");
  jwt = await b.eval(`JSON.parse(sessionStorage.getItem('admin-auth')).access_token`);
  ctx.check("analytics: starts empty, and says what isn't counted", (await text("main")).includes("No views counted yet"));

  // A real visit: headless Chrome looks like a robot (and is skipped), so pose as a person for this.
  await b.send("Emulation.setUserAgentOverride", { userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15" });
  const { identifier } = await b.send("Page.addScriptToEvaluateOnNewDocument", { source: "Object.defineProperty(navigator, 'webdriver', { get: () => false })" });
  const visit = async (path, referrer) => {
    await b.send("Page.navigate", { url: `${ctx.base}${path}`, ...(referrer ? { referrer } : {}) });
    await b.waitFor(`document.readyState === 'complete' && !!document.querySelector('main')`, 15000);
  };
  // http, not https: browsers drop an https referrer on the way to an http page, and the test site is http.
  await visit("/about/", "http://www.news.ycombinator.com/item?id=1");
  const counted = await eventually(async () => (await rows("site_views")).some((v) => v.path === "/about/" && v.referrer === "news.ycombinator.com" && v.views === 1));
  ctx.check("analytics: a visit counts its page and the referring site's host", counted, JSON.stringify(await rows("site_views")));
  const stored = await rows("site_views");
  ctx.check("analytics: nothing about the visitor is stored", stored.every((v) => Object.keys(v).sort().join() === "day,path,referrer,views"), JSON.stringify(stored[0]));
  await visit("/", "");
  await eventually(async () => (await rows("site_views")).some((v) => v.path === "/"));

  // Opt out in this browser: further visits aren't counted.
  await open("/admin/analytics/");
  await b.eval(`document.querySelector('[data-testid=ignore-me]').click()`);
  ctx.check("analytics: the owner can stop counting their own visits", (await b.eval(`localStorage.getItem('analytics:ignore')`)) === "1");
  await visit("/about/", "");
  await sleep(1500);
  ctx.check("analytics: …and then isn't counted", (await rows("site_views")).filter((v) => v.path === "/about/").reduce((a, v) => a + v.views, 0) === 1);
  await b.send("Page.removeScriptToEvaluateOnNewDocument", { identifier });
  await b.send("Emulation.setUserAgentOverride", { userAgent: "" });

  // Counts come only through track_view; bad paths are dropped.
  const forged = await api("site_views", { method: "POST", body: JSON.stringify({ day: utc(0), path: "/fake/", views: 999 }) });
  ctx.check("analytics: even the owner can't write counts directly", forged.status === 403);
  await fetch(`${MOCK}/rest/v1/rpc/track_view`, { method: "POST", headers: { apikey: "x", "Content-Type": "application/json" }, body: JSON.stringify({ p_path: "/admin/tasks/", p_referrer: "" }) });
  ctx.check("analytics: admin pages are never counted", !(await rows("site_views")).some((v) => v.path.startsWith("/admin")));

  // A month of history for the report.
  const past = [];
  for (let i = 1; i <= 40; i++) past.push({ day: utc(i), path: i % 3 ? "/blog/first-post/" : "/work/", referrer: i % 5 ? "" : "google.com", views: i <= 6 ? 10 : 2 });
  await fetch(`${MOCK}/__control/views`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ rows: past }) });
  await open("/admin/analytics/");
  await b.waitFor(`!!document.querySelector('[data-testid=views-chart]')`);
  const expected30 = past.filter((_, k) => k + 1 <= 29).reduce((a, v) => a + v.views, 0) + 2; // + today's two visits
  const stats = await text("[data-testid=site-stats]");
  // The figure whose label says "views": its value is the <dd> after that <dt>.
  const viewsNow = () => b.eval(`Number(([...document.querySelectorAll('[data-testid=site-stats] dt')].find(d => / views|^views/.test(d.textContent))?.nextElementSibling?.textContent.match(/[\\d,]+/)?.[0] ?? '').replace(/,/g, ''))`);
  ctx.check("analytics: the report adds up the last 30 days", (await viewsNow()) === expected30, `${expected30} expected: ${stats.replace(/\n/g, " | ")}`);
  ctx.check("analytics: a column per day", (await b.eval(`document.querySelectorAll('[data-testid=views-chart] .group').length`)) === 30);
  ctx.check("analytics: top pages, posts and referrers", (await text("[data-testid=top-pages]")).includes("/blog/first-post/") && (await text("[data-testid=top-posts]")).includes("first-post") && (await text("[data-testid=top-referrers]")).includes("news.ycombinator.com") && (await text("[data-testid=top-referrers]")).includes("google.com"));
  await b.eval(`(() => { const s = document.querySelector('select[aria-label=Range]'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, '7'); s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  const expected7 = past.filter((_, k) => k + 1 <= 6).reduce((a, v) => a + v.views, 0) + 2;
  await b.waitFor(`document.querySelectorAll('[data-testid=views-chart] .group').length === 7`);
  ctx.check("analytics: the range can be changed", (await viewsNow()) === expected7, `${expected7} expected: ${await text("[data-testid=site-stats]")}`);
  await b.eval(`document.querySelector('[data-testid=ignore-me]').click()`);

  // ── Life insights ──
  await open("/admin/mind/insights/");
  ctx.check("insights: wait for enough check-ins before showing anything", (await text("main")).includes("Not enough check-ins yet") && !(await b.eval(`!!document.querySelector('[data-testid=comparisons]')`)));
  // Earlier suites leave check-ins behind: start from a known set.
  for (const c of await rows("checkins")) await api(`checkins?id=eq.${c.id}`, { method: "DELETE" });
  const habit = (await api("habits", { method: "POST", body: JSON.stringify({ name: "Walk", created_at: new Date(Date.now() - 60 * 864e5).toISOString() }) })).body[0];
  for (let i = 0; i < 20; i++) {
    await api("checkins", { method: "POST", body: JSON.stringify({ day: local(i), mood: i % 2 ? 2 : 4 }) });
    if (i % 2 === 0) await api("habit_logs", { method: "POST", body: JSON.stringify({ habit_id: habit.id, day: local(i), value: 1 }) });
  }
  const urge = (await api("urges", { method: "POST", body: JSON.stringify({ name: "Doomscrolling" }) })).body[0];
  for (let i = 0; i < 10; i++) {
    const at = new Date(Date.now() - i * 864e5);
    at.setHours(i < 8 ? 21 : 9, 30, 0, 0);
    await api("urge_logs", { method: "POST", body: JSON.stringify({ urge_id: urge.id, at: at.toISOString(), before: 6 }) });
  }
  await open("/admin/mind/insights/");
  await b.waitFor(`!!document.querySelector('[data-testid=comparisons]')`);
  const found = await text("[data-testid=comparisons]");
  ctx.check("insights: finds a habit pattern and says it plainly", found.includes("On days you did “Walk”, your mood averaged 4, against 2 on other days (+2)."), found);
  ctx.check("insights: says it's a pattern, not proof", (await text("main")).includes("A pattern, not proof"));
  ctx.check("insights: draws the mood trend", await b.eval(`!!document.querySelector('[data-testid=mood-trend] svg path') && document.querySelectorAll('[data-testid=mood-trend] svg circle').length >= 20`));
  ctx.check("insights: shows when urges come", (await text("[data-testid=urge-times]")).includes("Most come in the evening"));
}
