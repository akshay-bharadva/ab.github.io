// Encrypted backup of Drive's files (docs/BACKUPS.md). Run by the weekly
// backup workflow after the database dump:
//
//   SUPABASE_URL=… SUPABASE_SECRET_KEY=… AGE_RECIPIENT=age1… OUT_DIR=vault/files \
//     node scripts/backup-files.mts
//
// Drive never changes a stored file (each object is named by its row's id
// and uploaded once), so this is incremental: each file is downloaded and
// encrypted once, as <id>.age, and later runs only add new ones. A file
// deleted from Drive stays in the backup for KEEP_DAYS (default 90), so a
// mistake can be undone. manifest.json lists ids, sizes and types only: the
// file names are in the (encrypted) database backup.
//
// Bytes go from the download straight into `age`; nothing unencrypted is
// written to disk. No dependencies: Node 24 runs this TypeScript directly.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";

const BUCKET = "os-files";
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const URL_ = (process.env.SUPABASE_URL || "").replace(/\/+$/, "");
const KEY = process.env.SUPABASE_SECRET_KEY || "";
const RECIPIENT = process.env.AGE_RECIPIENT || "";
const OUT = process.env.OUT_DIR || "";
const KEEP_DAYS = Number(process.env.KEEP_DAYS ?? 90);
const AGE = process.env.AGE_BIN || "age";

function fail(msg: string, code = 1): never {
  console.error(`backup-files: ${msg}`);
  process.exit(code);
}
if (!URL_ || !KEY || !OUT) fail("set SUPABASE_URL, SUPABASE_SECRET_KEY and OUT_DIR.", 2);
if (!RECIPIENT.startsWith("age1")) fail("AGE_RECIPIENT must be an age public key (age1…), never the private key.", 2);
if (!(KEEP_DAYS >= 0)) fail("KEEP_DAYS must be a number of days.", 2);

type Entry = { size: number; type: string; added: string; gone?: string };
type Manifest = { version: 1; files: Record<string, Entry> };
type Listed = { name: string; size: number; type: string };

// New-style secret keys go in the apikey header only (they are not JWTs).
const headers = { apikey: KEY };

async function list(): Promise<Listed[]> {
  const out: Listed[] = [];
  for (let offset = 0; ; offset += 1000) {
    const r = await fetch(`${URL_}/storage/v1/object/list/${BUCKET}`, {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ prefix: "", limit: 1000, offset, sortBy: { column: "name", order: "asc" } }),
    });
    if (!r.ok) fail(`listing the bucket failed: HTTP ${r.status}. Check SUPABASE_URL and SUPABASE_SECRET_KEY.`);
    const page = (await r.json()) as { name: string; id: string | null; metadata?: { size?: number; mimetype?: string } | null }[];
    for (const o of page) {
      // Folders come back with a null id; Drive only stores files named by id.
      if (o.id === null || !ID.test(o.name)) continue;
      out.push({ name: o.name, size: Number(o.metadata?.size ?? -1), type: String(o.metadata?.mimetype ?? "application/octet-stream") });
    }
    if (page.length < 1000) return out;
  }
}

/** Downloads one object into `age`, writing <id>.age; checks the size before keeping it. */
async function save(o: Listed): Promise<number> {
  const final = path.join(OUT, `${o.name}.age`);
  const part = `${final}.part`;
  const r = await fetch(`${URL_}/storage/v1/object/${BUCKET}/${o.name}`, { headers });
  if (!r.ok || !r.body) throw new Error(`HTTP ${r.status}`);
  const [cmd, args] = AGE.endsWith(".mjs") ? [process.execPath, [AGE]] : [AGE, []];
  const age = spawn(cmd, [...args, "--encrypt", "--recipient", RECIPIENT, "--output", part], { stdio: ["pipe", "ignore", "pipe"] });
  let err = "";
  age.stderr.on("data", (d) => (err += d));
  const done = new Promise<number>((res, rej) => {
    age.on("error", rej);
    age.on("close", res);
  });
  let bytes = 0;
  try {
    for await (const chunk of r.body as unknown as AsyncIterable<Uint8Array>) {
      bytes += chunk.length;
      if (!age.stdin.write(chunk)) await new Promise((res) => age.stdin.once("drain", res));
    }
  } finally {
    age.stdin.end();
  }
  const code = await done;
  if (code !== 0) {
    rmSync(part, { force: true });
    throw new Error(`age failed: ${err.trim() || `exit ${code}`}`);
  }
  if (o.size >= 0 && bytes !== o.size) {
    rmSync(part, { force: true });
    throw new Error(`got ${bytes} bytes, expected ${o.size}`);
  }
  renameSync(part, final);
  return bytes;
}

const manifestPath = path.join(OUT, "manifest.json");
mkdirSync(OUT, { recursive: true });
const manifest: Manifest = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, "utf8")) : { version: 1, files: {} };
const today = new Date().toISOString().slice(0, 10);

const listed = await list();
const present = new Set(listed.map((o) => o.name));

// New files, four at a time.
const todo = listed.filter((o) => !existsSync(path.join(OUT, `${o.name}.age`)));
let added = 0;
let addedBytes = 0;
const failed: string[] = [];
let next = 0;
await Promise.all(
  Array.from({ length: Math.min(4, todo.length) }, async () => {
    while (next < todo.length) {
      const o = todo[next++];
      try {
        addedBytes += await save(o);
        manifest.files[o.name] = { size: o.size, type: o.type, added: today };
        added++;
      } catch (e) {
        failed.push(o.name);
        console.error(`backup-files: ${o.name}: ${(e as Error).message}`);
      }
    }
  }),
);

// Files back in Drive lose their "gone" mark; files gone from Drive get one,
// and are removed once it's older than KEEP_DAYS. An empty listing with a
// full manifest looks like a mistake (wrong project?), so nothing is marked.
let removed = 0;
let marked = 0;
const suspicious = listed.length === 0 && Object.keys(manifest.files).length > 0;
if (suspicious) console.warn("backup-files: the bucket looks empty; leaving the backup as it is.");
for (const [name, e] of Object.entries(manifest.files)) {
  if (present.has(name)) {
    delete e.gone;
    continue;
  }
  if (suspicious) continue;
  if (!e.gone) {
    e.gone = today;
    marked++;
  }
  if ((Date.parse(today) - Date.parse(e.gone)) / 864e5 >= KEEP_DAYS) {
    rmSync(path.join(OUT, `${name}.age`), { force: true });
    delete manifest.files[name];
    removed++;
  }
}
// Files on disk that the manifest doesn't know (an interrupted run) are added back to it.
for (const o of listed) if (!manifest.files[o.name] && existsSync(path.join(OUT, `${o.name}.age`))) manifest.files[o.name] = { size: o.size, type: o.type, added: today };

const sorted: Manifest = { version: 1, files: Object.fromEntries(Object.entries(manifest.files).sort(([a], [b]) => a.localeCompare(b))) };
writeFileSync(manifestPath, `${JSON.stringify(sorted, null, 1)}\n`);

const kept = Object.keys(sorted.files).length;
const total = Object.keys(sorted.files).reduce((s, n) => s + (existsSync(path.join(OUT, `${n}.age`)) ? statSync(path.join(OUT, `${n}.age`)).size : 0), 0);
const mb = (n: number) => `${(n / 1048576).toFixed(1)} MB`;
console.log(`Files: ${added} new (${mb(addedBytes)}), ${marked} newly gone from Drive, ${removed} removed after ${KEEP_DAYS} days; ${kept} in the backup (${mb(total)} encrypted).`);
if (process.env.GITHUB_OUTPUT) writeFileSync(process.env.GITHUB_OUTPUT, `files_added=${added}\nfiles_kept=${kept}\n`, { flag: "a" });
if (failed.length) fail(`${failed.length} file(s) couldn't be backed up; they'll be tried again next run.`);
