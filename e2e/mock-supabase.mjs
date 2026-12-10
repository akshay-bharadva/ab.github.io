// A tiny stand-in for Supabase's REST API, for end-to-end tests of live mode.
// Answers the URLs supabase-js calls (/rest/v1/<table>, /rest/v1/rpc/<fn>),
// with CORS, from in-memory rows you can change while it runs:
//   POST /__control/publish  {slug,title,excerpt,body_md}  → add/replace a published post
//   POST /__control/touch    {slug,title}                  → edit a post (new updated_at)
//   POST /__control/down     / /__control/up               → simulate an outage
import http from "node:http";

const port = Number(process.env.PORT ?? 54321);
let down = false;

const post = (slug, title, body_md, at = new Date().toISOString()) => ({
  slug,
  title,
  subtitle: null,
  excerpt: `Excerpt for ${title}`,
  status: "published",
  published_at: "2026-12-01T00:00:00+00:00",
  content_updated_on: null,
  tags: ["live"],
  featured: false,
  canonical_url: null,
  toc: true,
  body_md,
  updated_at: at,
});

const db = {
  posts: [post("hello-db", "Hello from the database", "## Built version\n\nThis text was in the database at build time.", "2026-12-01T10:00:00+00:00")],
  projects: [],
  site_documents: [],
};

function filtered(table, query) {
  let rows = db[table] ?? [];
  for (const [k, v] of query) {
    if (k === "select" || k === "order" || k === "limit") continue;
    if (v.startsWith("eq.")) rows = rows.filter((r) => String(r[k]) === v.slice(3));
  }
  const cols = query.get("select");
  if (cols && cols !== "*") {
    const keep = cols.split(",");
    rows = rows.map((r) => Object.fromEntries(keep.filter((c) => c in r).map((c) => [c, r[c]])));
  }
  return rows;
}

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "*",
  "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
};

function send(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json", ...cors });
  res.end(JSON.stringify(body));
}

async function readBody(req) {
  let s = "";
  for await (const c of req) s += c;
  return s ? JSON.parse(s) : {};
}

http
  .createServer(async (req, res) => {
    const url = new URL(req.url, `http://localhost:${port}`);
    if (req.method === "OPTIONS") return send(res, 204, {});

    if (url.pathname.startsWith("/__control/")) {
      const action = url.pathname.slice("/__control/".length);
      const body = await readBody(req);
      if (action === "down") down = true;
      else if (action === "up") down = false;
      else if (action === "publish") {
        db.posts = db.posts.filter((p) => p.slug !== body.slug);
        db.posts.push(post(body.slug, body.title, body.body_md));
      } else if (action === "touch") {
        const p = db.posts.find((x) => x.slug === body.slug);
        Object.assign(p, { title: body.title, body_md: body.body_md ?? p.body_md, updated_at: new Date().toISOString() });
      }
      return send(res, 200, { ok: true, down });
    }

    if (down) {
      // A paused project: requests hang. The site should time out and keep the built page.
      return;
    }

    if (url.pathname === "/rest/v1/rpc/site_health") {
      return send(res, 200, {
        schema_version: 2,
        modules: { documents: [], projects: db.projects.length > 0, posts: db.posts.length > 0 },
      });
    }
    const m = /^\/rest\/v1\/([a-z_]+)$/.exec(url.pathname);
    if (m && req.method === "GET") return send(res, 200, filtered(m[1], url.searchParams));
    send(res, 404, { message: `mock: no route for ${req.method} ${url.pathname}` });
  })
  .listen(port, () => console.log(`mock supabase on http://localhost:${port}`));
