// A tiny stand-in for Supabase's REST API, for end-to-end tests of live mode.
// Answers the URLs supabase-js calls (/rest/v1/<table>, /rest/v1/rpc/<fn>),
// with CORS, from in-memory rows you can change while it runs:
//   POST /__control/publish  {slug,title,excerpt,body_md}  → add/replace a published post
//   POST /__control/touch    {slug,title}                  → edit a post (new updated_at)
//   POST /__control/down     / /__control/up               → simulate an outage
//   POST /__control/owner    {configured:boolean}          → toggle the app.owner row
// Auth (GoTrue) for the admin flow: two accounts, unsigned JWTs carrying
// `aal`, TOTP enrolment, and a fixed valid code (VALID_TOTP).
import http from "node:http";
import { randomUUID } from "node:crypto";

export const VALID_TOTP = "246810";
const ACCOUNTS = {
  "owner@example.com": { id: "00000000-0000-0000-0000-00000000000a", password: "correct horse battery" },
  "stranger@example.com": { id: "00000000-0000-0000-0000-00000000000b", password: "correct horse battery" },
};
const auth = {
  ownerConfigured: true,
  factors: new Map(), // userId -> [{id, friendly_name, factor_type, status, created_at, updated_at}]
  sessions: new Map(), // access_token -> {sub, aal}
};
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
function issue(sub, aal) {
  const now = Math.floor(Date.now() / 1000);
  const token = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({
    sub,
    aal,
    amr: [{ method: aal === "aal2" ? "totp" : "password", timestamp: now }],
    role: "authenticated",
    exp: now + 3600,
    iat: now,
    session_id: randomUUID(),
  })}.mock-signature`;
  auth.sessions.set(token, { sub, aal });
  return {
    access_token: token,
    token_type: "bearer",
    expires_in: 3600,
    expires_at: now + 3600,
    refresh_token: randomUUID(),
    user: userJson(sub),
  };
}
function userJson(sub) {
  const email = Object.keys(ACCOUNTS).find((e) => ACCOUNTS[e].id === sub);
  return { id: sub, aud: "authenticated", role: "authenticated", email, factors: auth.factors.get(sub) ?? [], app_metadata: {}, user_metadata: {}, created_at: "2026-12-01T00:00:00Z" };
}
const bearer = (req) => auth.sessions.get((req.headers.authorization ?? "").replace(/^Bearer /i, ""));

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

let currentReq;
function send(res, status, body) {
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    // "*" does not cover Authorization, so echo what the browser asks for.
    "Access-Control-Allow-Headers": currentReq?.headers["access-control-request-headers"] ?? "*",
    "Access-Control-Allow-Methods": "GET,POST,PATCH,DELETE,OPTIONS",
  });
  res.end(status === 204 ? undefined : JSON.stringify(body));
}

async function readBody(req) {
  let s = "";
  for await (const c of req) s += c;
  return s ? JSON.parse(s) : {};
}

http
  .createServer(async (req, res) => {
    currentReq = req;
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
      } else if (action === "owner") {
        auth.ownerConfigured = body.configured;
      } else if (action === "reset-auth") {
        auth.factors.clear();
        auth.sessions.clear();
        auth.ownerConfigured = true;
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

    // ── Auth ──
    if (url.pathname.startsWith("/auth/v1/")) {
      const route = url.pathname.slice("/auth/v1".length);
      const body = req.method === "POST" ? await readBody(req) : {};
      const session = bearer(req);
      if (route === "/token" && url.searchParams.get("grant_type") === "password") {
        const acct = ACCOUNTS[body.email];
        if (!acct || acct.password !== body.password)
          return send(res, 400, { code: "invalid_credentials", error_code: "invalid_credentials", msg: "Invalid login credentials" });
        return send(res, 200, issue(acct.id, "aal1"));
      }
      if (!session) return send(res, 401, { code: "no_authorization", msg: "This endpoint requires a valid Bearer token" });
      const mine = auth.factors.get(session.sub) ?? [];
      auth.factors.set(session.sub, mine);
      if (route === "/user") return send(res, 200, userJson(session.sub));
      if (route === "/logout") {
        const scope = url.searchParams.get("scope") ?? "global";
        for (const [t, s] of auth.sessions) if (scope === "global" ? s.sub === session.sub : t === (req.headers.authorization ?? "").slice(7)) auth.sessions.delete(t);
        return send(res, 204);
      }
      if (route === "/factors" && req.method === "POST") {
        // Like Supabase: with a verified factor, adding another needs aal2.
        if (mine.some((f) => f.status === "verified") && session.aal !== "aal2")
          return send(res, 422, { code: "insufficient_aal", msg: "AAL2 required to enroll a new factor" });
        const f = { id: randomUUID(), friendly_name: body.friendly_name, factor_type: "totp", status: "unverified", created_at: new Date().toISOString(), updated_at: new Date().toISOString() };
        mine.push(f);
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>`;
        return send(res, 200, { id: f.id, type: "totp", friendly_name: f.friendly_name, totp: { qr_code: svg, secret: "JBSWY3DPEHPK3PXP", uri: "otpauth://totp/mock" } });
      }
      const fm = /^\/factors\/([^/]+)(\/challenge|\/verify)?$/.exec(route);
      if (fm) {
        const f = mine.find((x) => x.id === fm[1]);
        if (!f) return send(res, 404, { code: "mfa_factor_not_found", msg: "Factor not found" });
        if (req.method === "DELETE") {
          if (f.status === "verified" && session.aal !== "aal2") return send(res, 422, { code: "insufficient_aal", msg: "AAL2 required" });
          auth.factors.set(session.sub, mine.filter((x) => x !== f));
          return send(res, 200, { id: f.id });
        }
        if (fm[2] === "/challenge") return send(res, 200, { id: randomUUID(), type: "totp", expires_at: Math.floor(Date.now() / 1000) + 300 });
        if (fm[2] === "/verify") {
          if (body.code !== VALID_TOTP) return send(res, 422, { code: "mfa_verification_failed", msg: "Invalid TOTP code entered" });
          f.status = "verified";
          return send(res, 200, issue(session.sub, "aal2"));
        }
      }
      return send(res, 404, { msg: `mock auth: no route for ${req.method} ${route}` });
    }

    // ── Admin RPCs: same rules as supabase/migrations/20261210000300_admin.sql ──
    if (url.pathname === "/rest/v1/rpc/admin_status" || url.pathname === "/rest/v1/rpc/admin_overview") {
      const session = bearer(req);
      if (!session) return send(res, 401, { code: "42501", message: "permission denied for function" });
      const ownerAccount = auth.ownerConfigured && session.sub === ACCOUNTS["owner@example.com"].id;
      const isOwner = ownerAccount && session.aal === "aal2";
      if (url.pathname.endsWith("admin_status"))
        return send(res, 200, { owner_account: ownerAccount, owner_configured: auth.ownerConfigured, aal: session.aal, is_owner: isOwner });
      if (!isOwner) return send(res, 403, { code: "42501", message: "owner with MFA required" });
      return send(res, 200, {
        posts: { published: db.posts.length, draft: 1 },
        projects: { published: 3 },
        messages_new: 2,
        messages_total: 5,
        last_heartbeat: "2026-12-09T06:17:00+00:00",
        schema_version: 2,
        security_problems: [],
      });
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
