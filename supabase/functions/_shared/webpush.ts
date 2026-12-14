// Web Push with nothing but WebCrypto, so the same code runs in Supabase Edge
// Functions (Deno) and in Node tests.
//
// - Payload encryption: RFC 8291 (Message Encryption for Web Push) using the
//   "aes128gcm" content coding of RFC 8188, one record.
// - Sender identity: RFC 8292 (VAPID), an ES256-signed JWT.

export type Subscription = { endpoint: string; p256dh: string; auth: string };
export type VapidKeys = { publicKey: string; privateKey: string; subject: string };

const enc = new TextEncoder();

export function b64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function fromB64url(s: string): Uint8Array {
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

const concat = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let i = 0;
  for (const p of parts) {
    out.set(p, i);
    i += p.length;
  }
  return out;
};

// WebCrypto wants BufferSource; a fresh ArrayBuffer keeps every runtime's types happy.
const buf = (u: Uint8Array): ArrayBuffer => u.slice().buffer as ArrayBuffer;

async function hkdf(salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, length: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", buf(ikm), "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: buf(salt), info: buf(info) }, key, length * 8));
}

/** A P-256 key pair from its raw private scalar (32 bytes) and uncompressed public point (65 bytes). */
function jwk(publicRaw: Uint8Array, privateRaw?: Uint8Array): JsonWebKey {
  return { kty: "EC", crv: "P-256", x: b64url(publicRaw.slice(1, 33)), y: b64url(publicRaw.slice(33, 65)), ...(privateRaw ? { d: b64url(privateRaw) } : {}), ext: true };
}

type Ephemeral = { publicRaw: Uint8Array; privateKey: CryptoKey };

async function ephemeralKeys(fixed?: { publicKey: string; privateKey: string }): Promise<Ephemeral> {
  if (fixed) {
    const publicRaw = fromB64url(fixed.publicKey);
    return { publicRaw, privateKey: await crypto.subtle.importKey("jwk", jwk(publicRaw, fromB64url(fixed.privateKey)), { name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"]) };
  }
  const pair = (await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"])) as CryptoKeyPair;
  return { publicRaw: new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey)), privateKey: pair.privateKey };
}

/**
 * The encrypted request body for one push message (RFC 8291 §3.4).
 * `fixed` pins the sender's key pair and salt: for tests against the RFC's example only.
 */
export async function encryptPayload(sub: Pick<Subscription, "p256dh" | "auth">, plaintext: string, fixed?: { publicKey: string; privateKey: string; salt: string }): Promise<Uint8Array> {
  const uaPublic = fromB64url(sub.p256dh);
  const authSecret = fromB64url(sub.auth);
  if (uaPublic.length !== 65 || uaPublic[0] !== 4) throw new Error("p256dh must be an uncompressed P-256 point");
  if (authSecret.length !== 16) throw new Error("auth must be 16 bytes");

  const as = await ephemeralKeys(fixed);
  const uaKey = await crypto.subtle.importKey("jwk", jwk(uaPublic), { name: "ECDH", namedCurve: "P-256" }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, as.privateKey, 256));

  // IKM = HKDF(auth_secret, ecdh_secret, "WebPush: info" 0x00 ua_public as_public, 32)
  const ikm = await hkdf(authSecret, shared, concat(enc.encode("WebPush: info\0"), uaPublic, as.publicRaw), 32);
  const salt = fixed ? fromB64url(fixed.salt) : crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, enc.encode("Content-Encoding: nonce\0"), 12);

  // One record: the plaintext, then the 0x02 delimiter that marks the last record.
  const record = concat(enc.encode(plaintext), new Uint8Array([2]));
  const key = await crypto.subtle.importKey("raw", buf(cek), "AES-GCM", false, ["encrypt"]);
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: buf(nonce) }, key, buf(record)));

  // Header: salt (16) | record size (uint32, 4096) | key id length (1) | key id = as_public (65)
  const header = concat(salt, new Uint8Array([0, 0, 0x10, 0]), new Uint8Array([65]), as.publicRaw);
  return concat(header, sealed);
}

/** The VAPID Authorization header value for an endpoint (RFC 8292). Valid for 12 hours. */
export async function vapidAuth(endpoint: string, vapid: VapidKeys, now = Date.now()): Promise<string> {
  const header = b64url(enc.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const claims = b64url(enc.encode(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: vapid.subject })));
  const key = await crypto.subtle.importKey("jwk", jwk(fromB64url(vapid.publicKey), fromB64url(vapid.privateKey)), { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  // WebCrypto signs ECDSA in the raw r||s form that JWS expects.
  const sig = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, buf(enc.encode(`${header}.${claims}`))));
  return `vapid t=${header}.${claims}.${b64url(sig)}, k=${vapid.publicKey}`;
}

export type SendResult = { ok: true } | { ok: false; status: number; gone: boolean; detail: string };

/** Sends one push message. `gone` means the subscription no longer exists and should be deleted. */
export async function sendPush(sub: Subscription, payload: string, vapid: VapidKeys, opts: { ttl?: number; fetch?: typeof fetch } = {}): Promise<SendResult> {
  if (!/^https:\/\//.test(sub.endpoint)) return { ok: false, status: 0, gone: true, detail: "endpoint is not https" };
  const body = await encryptPayload(sub, payload);
  const res = await (opts.fetch ?? fetch)(sub.endpoint, {
    method: "POST",
    headers: {
      Authorization: await vapidAuth(sub.endpoint, vapid),
      "Content-Encoding": "aes128gcm",
      "Content-Type": "application/octet-stream",
      TTL: String(opts.ttl ?? 3600),
      Urgency: "normal",
    },
    body: buf(body),
  });
  if (res.ok) return { ok: true };
  return { ok: false, status: res.status, gone: res.status === 404 || res.status === 410, detail: (await res.text().catch(() => "")).slice(0, 200) };
}
