// Service worker for the installed admin app. Scope: the /admin/ folder it
// is served from.
//
// What it caches, and what it never does:
// - Pages: network first; the last copy of a page is kept so the app still
//   opens offline. Pages are static shells: no personal data is in them.
// - Next.js build files (/_next/static/…): cache first. Their names change
//   with every build, so a cached copy is never out of date.
// - It never touches requests to other origins (Supabase), so your data is
//   never stored on the device by the app; and never non-GET requests.
const VERSION = "v1";
const PAGES = `admin-pages-${VERSION}`;
const ASSETS = `admin-assets-${VERSION}`;
const MAX_ASSETS = 300;
const START = new URL("./", self.location).href;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(PAGES)
      .then((c) => c.add(START))
      .catch(() => {})
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("admin-") && k !== PAGES && k !== ASSETS).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function trim(cache) {
  const keys = await cache.keys();
  await Promise.all(keys.slice(0, Math.max(0, keys.length - MAX_ASSETS)).map((k) => cache.delete(k)));
}

const OFFLINE = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Offline</title>
<body style="font:15px system-ui;display:grid;place-items:center;min-height:100vh;margin:0;background:#111113;color:#eee;text-align:center">
<div><p style="font-weight:600">You’re offline</p><p style="opacity:.7">The admin needs a connection to reach your data. It will work again once you’re back online.</p>
<button onclick="location.reload()" style="font:inherit;padding:.5em 1em;border-radius:8px;border:0">Try again</button></div>`;

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // Supabase and anything else: straight to the network.

  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(PAGES).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(async () => (await caches.match(req, { ignoreSearch: true })) ?? (await caches.match(START)) ?? new Response(OFFLINE, { headers: { "Content-Type": "text/html; charset=utf-8" } })),
    );
    return;
  }

  if (url.pathname.includes("/_next/static/")) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ??
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(ASSETS).then((c) => c.put(req, copy).then(() => trim(c)));
            }
            return res;
          }),
      ),
    );
  }
});
