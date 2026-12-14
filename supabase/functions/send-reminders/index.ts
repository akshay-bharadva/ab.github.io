// Supabase Edge Function: sends due reminders as Web Push notifications.
// Called every minute by pg_cron (supabase/setup/reminders-cron.sql).
// Setup and secrets: docs/REMINDERS.md.
//
// Deploy with JWT verification off (the cron call carries its own secret):
//   supabase functions deploy send-reminders --no-verify-jwt
import { dispatch, type Target } from "../_shared/dispatch.ts";
import { sendPush } from "../_shared/webpush.ts";

const env = (name: string) => Deno.env.get(name) ?? "";

/** Compares secrets without leaking how much of them matched through timing. */
function sameSecret(a: string, b: string) {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("POST only", { status: 405 });
  const secret = env("CRON_SECRET");
  if (secret.length < 32 || !sameSecret(req.headers.get("x-cron-secret") ?? "", secret)) return new Response("unauthorized", { status: 401 });

  const url = env("SUPABASE_URL");
  // Prefer a new-style secret key (sb_secret_…, set as SERVICE_KEY); fall back to the legacy service_role JWT.
  const key = env("SERVICE_KEY") || env("SUPABASE_SERVICE_ROLE_KEY");
  const vapid = { publicKey: env("VAPID_PUBLIC_KEY"), privateKey: env("VAPID_PRIVATE_KEY"), subject: env("VAPID_SUBJECT") };
  if (!url || !key || !vapid.publicKey || !vapid.privateKey || !vapid.subject) return new Response("missing configuration: see docs/REMINDERS.md", { status: 500 });

  const headers: Record<string, string> = { apikey: key, "Content-Type": "application/json" };
  // New-style keys aren't JWTs: they go in the apikey header only.
  if (!key.startsWith("sb_")) headers.Authorization = `Bearer ${key}`;

  const rpc = async <T,>(name: string, args: Record<string, unknown> = {}): Promise<T> => {
    const res = await fetch(`${url}/rest/v1/rpc/${name}`, { method: "POST", headers, body: JSON.stringify(args) });
    if (!res.ok) throw new Error(`${name}: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
    const text = await res.text();
    return (text ? JSON.parse(text) : undefined) as T;
  };

  try {
    const report = await dispatch({ rpc, send: (t: Target, payload: string) => sendPush(t, payload, vapid) });
    return Response.json(report);
  } catch (e) {
    console.error("send-reminders failed:", e);
    return new Response("failed", { status: 500 });
  }
});
