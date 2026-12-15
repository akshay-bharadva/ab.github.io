// The Drive file backup and restore, end to end against a fake Storage API,
// with a stand-in for `age` (real encryption is age's job; this checks
// what goes in and out, the manifest, and that nothing is redone).
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const KEY = "sb_secret_test";
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
type Obj = { bytes: Buffer; type: string };
const bucket = new Map<string, Obj>();
let truncate: string | null = null;
let server: Server;
let base = "";
const dir = mkdtempSync(path.join(tmpdir(), "files-backup-"));
const out = path.join(dir, "vault");
const fakeAge = path.join(dir, "fake-age.mjs");

// "Encrypts" by base64-reversing behind a header naming the recipient; decrypts with a matching identity file.
writeFileSync(
  fakeAge,
  `import { readFileSync, writeFileSync } from "node:fs";
const a = process.argv.slice(2);
const opt = (k) => a[a.indexOf(k) + 1];
if (a.includes("--encrypt")) {
  const chunks = [];
  for await (const c of process.stdin) chunks.push(c);
  writeFileSync(opt("--output"), "FAKEAGE " + opt("--recipient") + "\\n" + Buffer.concat(chunks).reverse().toString("base64"));
} else {
  const [head, body] = readFileSync(a.at(-1), "utf8").split("\\n");
  if (head !== "FAKEAGE " + readFileSync(opt("--identity"), "utf8").trim()) { console.error("no identity matched"); process.exit(1); }
  process.stdout.write(Buffer.from(body, "base64").reverse());
}
`,
);
const identity = path.join(dir, "key.txt");
writeFileSync(identity, "age1testrecipient\n");

function run(script: string, env: Record<string, string>): Promise<{ code: number; out: string; err: string }> {
  return new Promise((res) => {
    const p = spawn(process.execPath, ["--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", path.join("scripts", script)], { env: { ...process.env, SUPABASE_URL: base, SUPABASE_SECRET_KEY: KEY, AGE_BIN: fakeAge, ...env } });
    let o = "";
    let e = "";
    p.stdout.on("data", (d) => (o += d));
    p.stderr.on("data", (d) => (e += d));
    p.on("close", (code) => res({ code: code ?? 1, out: o, err: e }));
  });
}
const backup = (env: Record<string, string> = {}) => run("backup-files.mts", { AGE_RECIPIENT: "age1testrecipient", OUT_DIR: out, ...env });
const manifest = () => JSON.parse(readFileSync(path.join(out, "manifest.json"), "utf8")).files;

beforeAll(async () => {
  server = createServer(async (req, res) => {
    if (req.headers.apikey !== KEY) return res.writeHead(401).end("{}");
    const u = new URL(req.url!, "http://x");
    if (req.method === "POST" && u.pathname === "/storage/v1/object/list/os-files") {
      const listing = [{ name: "a-folder", id: null, metadata: null }, ...[...bucket].map(([name, o]) => ({ name, id: name, metadata: { size: o.bytes.length, mimetype: o.type } }))];
      return res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(listing));
    }
    const name = u.pathname.replace("/storage/v1/object/os-files/", "");
    if (req.method === "GET") {
      const o = bucket.get(name);
      if (!o) return res.writeHead(404).end();
      return res.writeHead(200, { "Content-Type": o.type }).end(name === truncate ? o.bytes.subarray(1) : o.bytes);
    }
    if (req.method === "POST") {
      if (bucket.has(name)) return res.writeHead(409).end('{"error":"Duplicate"}');
      const chunks: Buffer[] = [];
      for await (const c of req) chunks.push(c as Buffer);
      bucket.set(name, { bytes: Buffer.concat(chunks), type: String(req.headers["content-type"]) });
      return res.writeHead(200).end("{}");
    }
    res.writeHead(404).end();
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const a = server.address();
  base = `http://127.0.0.1:${typeof a === "object" && a ? a.port : 0}`;
  bucket.set(id(1), { bytes: Buffer.from("a secret photo"), type: "image/webp" });
  bucket.set(id(2), { bytes: Buffer.from("receipt pdf bytes"), type: "application/pdf" });
  bucket.set(id(3), { bytes: Buffer.alloc(300_000, 7), type: "image/png" });
});
afterAll(() => server.close());

describe("Drive file backup", () => {
  it("refuses a private key, missing settings, or the wrong secret", async () => {
    expect((await backup({ AGE_RECIPIENT: "AGE-SECRET-KEY-1XYZ" })).code).toBe(2);
    expect((await backup({ OUT_DIR: "" })).code).toBe(2);
    const wrong = await backup({ SUPABASE_SECRET_KEY: "sb_secret_wrong" });
    expect(wrong.code).toBe(1);
    expect(wrong.err).toMatch(/HTTP 401/);
  });

  it("encrypts every file once, with a manifest of ids, sizes and types", async () => {
    const r = await backup();
    expect(r.code, r.err).toBe(0);
    expect(r.out).toMatch(/3 new/);
    expect(readdirSync(out).sort()).toEqual([`${id(1)}.age`, `${id(2)}.age`, `${id(3)}.age`, "manifest.json"]);
    expect(readFileSync(path.join(out, `${id(1)}.age`), "utf8")).not.toContain("secret photo");
    expect(manifest()[id(2)]).toMatchObject({ size: 17, type: "application/pdf" });
    expect(JSON.stringify(manifest())).not.toMatch(/photo|receipt/);
  });

  it("only adds new files later, never re-encrypting old ones", async () => {
    const before = statSync(path.join(out, `${id(1)}.age`)).mtimeMs;
    bucket.set(id(4), { bytes: Buffer.from("new memory"), type: "image/jpeg" });
    const r = await backup();
    expect(r.out).toMatch(/1 new/);
    expect(statSync(path.join(out, `${id(1)}.age`)).mtimeMs).toBe(before);
  });

  it("keeps a file deleted from Drive for a while, then removes it", async () => {
    bucket.delete(id(2));
    expect((await backup()).out).toMatch(/1 newly gone/);
    expect(manifest()[id(2)].gone).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(existsSync(path.join(out, `${id(2)}.age`))).toBe(true);
    expect((await backup({ KEEP_DAYS: "0" })).out).toMatch(/1 removed/);
    expect(existsSync(path.join(out, `${id(2)}.age`))).toBe(false);
    expect(manifest()[id(2)]).toBeUndefined();
  });

  it("doesn't keep a download that came back short", async () => {
    bucket.set(id(5), { bytes: Buffer.from("will be cut"), type: "text/plain" });
    truncate = id(5);
    const r = await backup();
    truncate = null;
    expect(r.code).toBe(1);
    expect(r.err).toMatch(/expected 11/);
    expect(existsSync(path.join(out, `${id(5)}.age`))).toBe(false);
    expect(existsSync(path.join(out, `${id(5)}.age.part`))).toBe(false);
    expect((await backup()).out).toMatch(/1 new/); // tried again next run
  });

  it("leaves the backup alone if the bucket suddenly looks empty", async () => {
    const saved = new Map(bucket);
    bucket.clear();
    const r = await backup({ KEEP_DAYS: "0" });
    for (const [k, v] of saved) bucket.set(k, v);
    expect(r.err).toMatch(/looks empty/);
    expect(Object.keys(manifest())).toHaveLength(4);
  });
});

describe("Drive file restore", () => {
  it("puts every kept file back under its id, with its type, and skips ones already there", async () => {
    const original = new Map(bucket);
    bucket.clear();
    bucket.set(id(1), original.get(id(1))!); // already there
    const r = await run("restore-files.mts", { AGE_IDENTITY: identity, IN_DIR: out });
    expect(r.code, r.err).toBe(0);
    expect(r.out).toMatch(/Restored 3 file\(s\); 1 were already there/);
    for (const n of [1, 3, 4, 5]) expect(bucket.get(id(n))!.bytes.equals(original.get(id(n))!.bytes)).toBe(true);
    expect(bucket.get(id(3))!.type).toBe("image/png");
    expect(bucket.has(id(2))).toBe(false);
  });

  it("fails clearly with the wrong key", async () => {
    const wrong = path.join(dir, "wrong.txt");
    writeFileSync(wrong, "age1someoneelse\n");
    bucket.clear();
    const r = await run("restore-files.mts", { AGE_IDENTITY: wrong, IN_DIR: out });
    expect(r.code).toBe(1);
    expect(r.err).toMatch(/no identity matched/);
  });
});
