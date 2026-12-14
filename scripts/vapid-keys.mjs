// Prints a new VAPID key pair for Web Push (docs/REMINDERS.md). Run once:
//   node scripts/vapid-keys.mjs
// The public key goes in GitHub (NEXT_PUBLIC_VAPID_PUBLIC_KEY) and in the
// function's secrets; the private key only in the function's secrets.
import { webcrypto as crypto } from "node:crypto";

const b64url = (bytes) => Buffer.from(bytes).toString("base64url");
const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
const publicKey = b64url(new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey)));
const { d } = await crypto.subtle.exportKey("jwk", pair.privateKey);
const cron = b64url(crypto.getRandomValues(new Uint8Array(32)));

console.log(`VAPID_PUBLIC_KEY=${publicKey}`);
console.log(`VAPID_PRIVATE_KEY=${d}`);
console.log(`CRON_SECRET=${cron}`);
console.log("\nKeep VAPID_PRIVATE_KEY and CRON_SECRET secret: put them only in Supabase function secrets (and CRON_SECRET in Vault).");
