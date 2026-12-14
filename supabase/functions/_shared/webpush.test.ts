import { describe, expect, it } from "vitest";
import { b64url, encryptPayload, fromB64url, sendPush, vapidAuth } from "./webpush";

// RFC 8291 §5 and Appendix A: the published example, byte for byte.
const RFC = {
  plaintext: "When I grow up, I want to be a watermelon",
  auth: "BTBZMqHH6r4Tts7J_aSIgg",
  uaPublic: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
  uaPrivate: "q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94",
  asPublic: "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8",
  asPrivate: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw",
  salt: "DGv6ra1nlYgDCS1FRnbzlw",
  header: "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8",
  ciphertext: "8pfeW0KbunFT06SuDKoJH9Ql87S1QUrdirN6GcG7sFz1y1sqLgVi1VhjVkHsUoEsbI_0LpXMuGvnzQ",
};

// WebCrypto wants ArrayBuffer-backed sources.
const ab = (u: Uint8Array): ArrayBuffer => u.slice().buffer as ArrayBuffer;

/** The receiving side of RFC 8291, written independently of the sender, for round trips. */
async function decrypt(body: Uint8Array, uaPublic: Uint8Array, uaPrivate: CryptoKey, auth: Uint8Array): Promise<string> {
  const salt = body.slice(0, 16);
  const idlen = body[20];
  const asPublic = body.slice(21, 21 + idlen);
  const asKey = await crypto.subtle.importKey("raw", ab(asPublic), { name: "ECDH", namedCurve: "P-256" }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: asKey }, uaPrivate, 256));
  const derive = async (s: Uint8Array, ikm: Uint8Array, info: Uint8Array, n: number) =>
    new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: ab(s), info: ab(info) }, await crypto.subtle.importKey("raw", ab(ikm), "HKDF", false, ["deriveBits"]), n * 8));
  const te = new TextEncoder();
  const ikm = await derive(auth, shared, new Uint8Array([...te.encode("WebPush: info\0"), ...uaPublic, ...asPublic]), 32);
  const cek = await derive(salt, ikm, te.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await derive(salt, ikm, te.encode("Content-Encoding: nonce\0"), 12);
  const key = await crypto.subtle.importKey("raw", ab(cek), "AES-GCM", false, ["decrypt"]);
  const plain = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: ab(nonce) }, key, ab(body.slice(21 + idlen))));
  expect(plain.at(-1)).toBe(2); // last-record delimiter
  return new TextDecoder().decode(plain.slice(0, -1));
}

describe("encryptPayload (RFC 8291)", () => {
  it("reproduces the RFC's example exactly", async () => {
    const body = await encryptPayload({ p256dh: RFC.uaPublic, auth: RFC.auth }, RFC.plaintext, { publicKey: RFC.asPublic, privateKey: RFC.asPrivate, salt: RFC.salt });
    expect(b64url(body)).toBe(b64url(new Uint8Array([...fromB64url(RFC.header), ...fromB64url(RFC.ciphertext)])));
  });

  it("round-trips with fresh keys and a random salt", async () => {
    const ua = (await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"])) as CryptoKeyPair;
    const uaPublic = new Uint8Array(await crypto.subtle.exportKey("raw", ua.publicKey));
    const auth = crypto.getRandomValues(new Uint8Array(16));
    const message = JSON.stringify({ title: "Worry time", body: "Your parked worries are waiting. 15 minutes, then let them go. ✨" });
    const a = await encryptPayload({ p256dh: b64url(uaPublic), auth: b64url(auth) }, message);
    const b = await encryptPayload({ p256dh: b64url(uaPublic), auth: b64url(auth) }, message);
    expect(b64url(a)).not.toBe(b64url(b)); // new key pair and salt every time
    expect(await decrypt(a, uaPublic, ua.privateKey, auth)).toBe(message);
  });

  it("refuses malformed subscription keys", async () => {
    await expect(encryptPayload({ p256dh: b64url(new Uint8Array(33)), auth: RFC.auth }, "x")).rejects.toThrow("uncompressed");
    await expect(encryptPayload({ p256dh: RFC.uaPublic, auth: b64url(new Uint8Array(8)) }, "x")).rejects.toThrow("16 bytes");
  });
});

async function vapidPair() {
  const pair = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
  const publicKey = b64url(new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey)));
  const privateKey = (await crypto.subtle.exportKey("jwk", pair.privateKey)).d!;
  return { publicKey, privateKey, subject: "mailto:owner@example.com", verifyKey: pair.publicKey };
}

describe("vapidAuth (RFC 8292)", () => {
  it("signs a JWT for the push service's origin that verifies with the public key", async () => {
    const v = await vapidPair();
    const now = Date.parse("2026-12-14T10:00:00Z");
    const header = await vapidAuth("https://fcm.googleapis.com/fcm/send/abc123", v, now);
    const m = header.match(/^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/)!;
    expect(m[4]).toBe(v.publicKey);
    const claims = JSON.parse(new TextDecoder().decode(fromB64url(m[2])));
    expect(claims).toEqual({ aud: "https://fcm.googleapis.com", exp: now / 1000 + 12 * 3600, sub: "mailto:owner@example.com" });
    const ok = await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, v.verifyKey, ab(fromB64url(m[3])), ab(new TextEncoder().encode(`${m[1]}.${m[2]}`)));
    expect(ok).toBe(true);
  });
});

describe("sendPush", () => {
  const sub = { endpoint: "https://push.example.com/send/1", p256dh: RFC.uaPublic, auth: RFC.auth };
  it("posts an encrypted body with the right headers", async () => {
    const v = await vapidPair();
    let seen: RequestInit | undefined;
    const r = await sendPush(sub, "hi", v, { fetch: (async (_url: string, init: RequestInit) => ((seen = init), new Response(null, { status: 201 }))) as unknown as typeof fetch });
    expect(r).toEqual({ ok: true });
    const h = seen!.headers as Record<string, string>;
    expect([h["Content-Encoding"], h.TTL, h.Authorization.startsWith("vapid t=")]).toEqual(["aes128gcm", "3600", true]);
  });
  it("reports expired subscriptions as gone", async () => {
    const v = await vapidPair();
    const r = await sendPush(sub, "hi", v, { fetch: (async () => new Response("expired", { status: 410 })) as unknown as typeof fetch });
    expect(r).toMatchObject({ ok: false, status: 410, gone: true });
  });
  it("never posts to a non-https endpoint", async () => {
    const v = await vapidPair();
    expect(await sendPush({ ...sub, endpoint: "http://evil.example/x" }, "hi", v)).toMatchObject({ ok: false, gone: true });
  });
});
