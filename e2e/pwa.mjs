// The installable admin app: manifest, icons, service worker and offline behaviour.
export async function pwaSuite(ctx) {
  const b = ctx.browser;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  await b.goto(`${ctx.base}/admin/`, 300);
  const href = await b.eval(`document.querySelector('link[rel=manifest]')?.href ?? ''`);
  const manifest = href ? await (await fetch(href)).json() : {};
  const icons = await Promise.all((manifest.icons ?? []).map(async (i) => (await fetch(new URL(i.src, href))).headers.get("content-type")));
  ctx.check(
    "app: the admin links an installable manifest with working icons",
    manifest.display === "standalone" && manifest.start_url === "./" && icons.length === 3 && icons.every((t) => t?.includes("image/png")) && (manifest.icons ?? []).some((i) => i.purpose === "maskable"),
    JSON.stringify({ href, icons }),
  );
  ctx.check("app: iPad/iPhone get a home-screen icon", Boolean(await b.eval(`document.querySelector('link[rel=apple-touch-icon]')?.href.endsWith('/admin/apple-touch-icon.png')`)));

  await b.goto(`${ctx.base}/`, 300);
  ctx.check("app: the public site has no install prompt", (await b.eval(`!!document.querySelector('link[rel=manifest]')`)) === false);

  // The worker registers and takes control of admin pages.
  await b.goto(`${ctx.base}/admin/tasks/`, 300);
  const controlled = await b.waitFor(`navigator.serviceWorker?.controller?.scriptURL.endsWith('/admin/sw.js')`, 10000);
  ctx.check("app: the service worker controls the admin", Boolean(controlled));

  // Offline: a page visited before still opens; Supabase is never cached.
  await b.goto(`${ctx.base}/admin/tasks/`, 800);
  const cachedApi = await b.eval(`caches.keys().then(async ks => { for (const k of ks) for (const r of await (await caches.open(k)).keys()) if (!r.url.startsWith(location.origin)) return r.url; return ''; })`);
  ctx.check("app: nothing from the database is cached on the device", cachedApi === "", cachedApi);
  ctx.siteOffline = true;
  try {
    await b.goto(`${ctx.base}/admin/tasks/`, 800);
    ctx.check("app: a visited page opens offline", Boolean(await b.waitFor(`location.pathname === '/admin/tasks/' && !!document.querySelector('nav[aria-label=Admin], main')`, 5000)), await b.eval(`document.body.innerText.slice(0, 80)`));
    await b.goto(`${ctx.base}/admin/never-visited/`, 800);
    ctx.check("app: an unvisited page offline opens the cached app instead of an error", Boolean(await b.waitFor(`document.body.innerText.includes('Admin') || document.body.innerText.includes('offline')`, 5000)), await b.eval(`document.body.innerText.slice(0, 80)`));
  } finally {
    ctx.siteOffline = false;
  }
  await sleep(200);
}
