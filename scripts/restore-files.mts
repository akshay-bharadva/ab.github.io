// Restores Drive's files from the encrypted backup (docs/BACKUPS.md) into
// the os-files bucket, after the database has been restored:
//
//   SUPABASE_URL=… SUPABASE_SECRET_KEY=… AGE_IDENTITY=~/age-key.txt IN_DIR=vault/files \
//     node scripts/restore-files.mts
//
// Restores every file in manifest.json that is still in Drive's records
// (not marked gone), under its own id, so the database's rows find it again.
// Files already in the bucket are left alone, so it's safe to run twice.
// Decrypted bytes go from `age` straight into the upload.
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

const BUCKET = "os-files";
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const URL_ = (process.env.SUPABASE_URL || "").replace(/\/+$/, "");
const KEY = process.env.SUPABASE_SECRET_KEY || "";
const IDENTITY = process.env.AGE_IDENTITY || "";
const IN = process.env.IN_DIR || "";
const AGE = process.env.AGE_BIN || "age";

function fail(msg: string, code = 1): never {
  console.error(`restore-files: ${msg}`);
  process.exit(code);
}
if (!URL_ || !KEY || !IDENTITY || !IN) fail("set SUPABASE_URL, SUPABASE_SECRET_KEY, AGE_IDENTITY and IN_DIR.", 2);
const manifestPath = path.join(IN, "manifest.json");
if (!existsSync(manifestPath)) fail(`no manifest.json in ${IN}.`, 2);
const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as { files: Record<string, { size: number; type: string; gone?: string }> };

function decrypt(file: string): Promise<Buffer> {
  const [cmd, args] = AGE.endsWith(".mjs") ? [process.execPath, [AGE]] : [AGE, []];
  return new Promise((res, rej) => {
    const p = spawn(cmd, [...args, "--decrypt", "--identity", IDENTITY, file], { stdio: ["ignore", "pipe", "pipe"] });
    const out: Buffer[] = [];
    let err = "";
    p.stdout.on("data", (d) => out.push(d));
    p.stderr.on("data", (d) => (err += d));
    p.on("error", rej);
    p.on("close", (code) => (code === 0 ? res(Buffer.concat(out)) : rej(new Error(err.trim() || `age exit ${code}`))));
  });
}

let restored = 0;
let skipped = 0;
const failed: string[] = [];
for (const [name, e] of Object.entries(manifest.files)) {
  if (e.gone || !ID.test(name)) continue;
  try {
    const bytes = await decrypt(path.join(IN, `${name}.age`));
    if (e.size >= 0 && bytes.length !== e.size) throw new Error(`decrypted ${bytes.length} bytes, expected ${e.size}`);
    const r = await fetch(`${URL_}/storage/v1/object/${BUCKET}/${name}`, {
      method: "POST",
      headers: { apikey: KEY, "Content-Type": e.type || "application/octet-stream", "x-upsert": "false" },
      body: new Uint8Array(bytes),
    });
    if (r.status === 409 || (r.status === 400 && /exists/i.test(await r.text()))) skipped++;
    else if (!r.ok) throw new Error(`upload: HTTP ${r.status}`);
    else restored++;
  } catch (err) {
    failed.push(name);
    console.error(`restore-files: ${name}: ${(err as Error).message}`);
  }
}
console.log(`Restored ${restored} file(s); ${skipped} were already there.`);
if (failed.length) fail(`${failed.length} file(s) couldn't be restored.`);
