#!/usr/bin/env node
// Runs supabase/migrations + supabase/tests against a throwaway Postgres in Docker.
// Usage: npm run test:db   (needs Docker)
import { execFileSync, spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const name = `portfolio-db-test-${process.pid}`;
const image = process.env.PG_IMAGE ?? "postgres:17-alpine";

function sh(args, input) {
  const r = spawnSync("docker", args, { input, encoding: "utf8" });
  return r;
}

function psql(sql, label) {
  const r = sh(["exec", "-i", name, "psql", "-U", "postgres", "-v", "ON_ERROR_STOP=1", "-q", "-X"], sql);
  if (r.status !== 0) {
    console.error(`\n✗ ${label}\n${r.stderr || r.stdout}`);
    throw new Error(`${label} failed`);
  }
  return r.stdout;
}

// Plain Postgres has no pg_net; the shim provides net.http_post instead.
const forPlainPostgres = (sql) => sql.replace(/create extension if not exists pg_net[^;]*;/gi, "-- pg_net: shimmed");

execFileSync("docker", ["run", "-d", "--rm", "--name", name, "-e", "POSTGRES_PASSWORD=test", image], { stdio: "ignore" });
try {
  // Wait for Postgres to accept connections. The image restarts once after
  // first-boot setup, so require a few consecutive successful queries.
  for (let i = 0, ok = 0; ok < 3; i++) {
    const r = sh(["exec", "-i", name, "psql", "-U", "postgres", "-X", "-q", "-c", "select 1"]);
    ok = r.status === 0 ? ok + 1 : 0;
    if (i > 60) throw new Error("Postgres did not start");
    await new Promise((r) => setTimeout(r, 500));
  }

  const tests = path.join(root, "supabase", "tests");
  const migrations = path.join(root, "supabase", "migrations");
  psql(readFileSync(path.join(tests, "00_supabase_shims.sql"), "utf8"), "shims");
  for (const f of readdirSync(migrations).filter((f) => f.endsWith(".sql")).sort()) {
    psql(forPlainPostgres(readFileSync(path.join(migrations, f), "utf8")), `migration ${f}`);
    console.log(`✓ migration ${f}`);
  }
  // Numeric order, so 100_ runs after 90_ (a plain sort puts it before 10_).
  for (const f of readdirSync(tests).filter((f) => f.endsWith(".sql") && !f.startsWith("00_")).sort((a, b) => a.localeCompare(b, "en", { numeric: true }))) {
    const out = psql(readFileSync(path.join(tests, f), "utf8"), `test ${f}`);
    console.log(`✓ ${f}${out.includes("ALL SQL TESTS PASSED") ? " (all assertions passed)" : ""}`);
  }

  // Backup and restore, for real: scripts/backup.sh inside the container,
  // then decrypt the newest file and restore it into an empty database.
  if (!process.argv.includes("--no-backup")) {
    const run = (cmd, label) => {
      const r = sh(["exec", "-i", name, "bash", "-c", cmd]);
      if (r.status !== 0) throw new Error(`${label} failed:\n${r.stderr || r.stdout}`);
      return r.stdout;
    };
    sh(["exec", name, "apk", "add", "--no-cache", "-q", "age", "bash"]);
    sh(["cp", path.join(root, "scripts", "backup.sh"), `${name}:/backup.sh`]);
    psql("insert into os.tasks (title) values ('Survives a restore');", "backup fixture");
    run("age-keygen -o /key.txt 2>/dev/null", "age-keygen");
    const env = "DB_URL=postgres://postgres:test@localhost/postgres AGE_RECIPIENT=$(age-keygen -y /key.txt) OUT_DIR=/bk KEEP=2";
    for (let i = 0; i < 3; i++) run(`${env} bash /backup.sh && sleep 1`, `backup run ${i + 1}`);
    const files = run("ls /bk", "list backups").trim().split("\n");
    if (files.length !== 2) throw new Error(`expected 2 kept backups, found ${files.length}`);
    if (run("grep -l 'Survives a restore' /bk/* || true", "plaintext check").trim())
      throw new Error("backup files contain plain text");
    const logged = psql("select count(*) from app.backups;", "backup log").match(/\d+/)?.[0];
    // The empty database gets the platform stand-ins a Supabase project has
    // (auth.uid() and friends); role creation fails harmlessly, roles are cluster-wide.
    sh(["cp", path.join(root, "supabase", "tests", "00_supabase_shims.sql"), `${name}:/shims.sql`]);
    run(
      [
        "age --decrypt --identity /key.txt --output /r.dump /bk/$(ls /bk | sort | tail -1)",
        "psql -U postgres -q -c 'create database restored'",
        "psql -U postgres -q -d restored -f /shims.sql >/dev/null 2>&1 || true",
        "pg_restore -U postgres -d restored --no-owner /r.dump 2>/tmp/restore.log || true",
      ].join(" && "),
      "restore",
    );
    const check = run(
      `psql -U postgres -d restored -tAX -c "select (select count(*) from os.tasks where title = 'Survives a restore') || ',' || (select relrowsecurity from pg_class where oid = 'os.tasks'::regclass) || ',' || (select count(*) from public.posts)"`,
      "restore check",
    ).trim();
    const [tasks, rls, posts] = check.split(",");
    if (tasks !== "1" || rls !== "true" || Number(posts) < 1) throw new Error(`restored database is wrong: ${check}`);
    // The path docs/BACKUPS.md gives for a new Supabase project: migrations first, then data only.
    const { writeFileSync, mkdtempSync } = await import("node:fs");
    const os = await import("node:os");
    const all = readdirSync(migrations).filter((f) => f.endsWith(".sql")).sort().map((f) => forPlainPostgres(readFileSync(path.join(migrations, f), "utf8"))).join("\n");
    const tmpFile = path.join(mkdtempSync(path.join(os.tmpdir(), "restore-")), "migrations.sql");
    writeFileSync(tmpFile, all);
    sh(["cp", tmpFile, `${name}:/migrations.sql`]);
    run(
      [
        "psql -U postgres -q -c 'create database fresh'",
        "psql -U postgres -q -d fresh -f /shims.sql >/dev/null 2>&1 || true",
        "psql -U postgres -q -d fresh -v ON_ERROR_STOP=1 -f /migrations.sql >/dev/null",
        "pg_restore -U postgres -d fresh --data-only --no-owner /r.dump 2>/tmp/data.log || true",
      ].join(" && "),
      "data-only restore",
    );
    const fresh = run(`psql -U postgres -d fresh -tAX -c "select count(*) from os.tasks where title = 'Survives a restore'"`, "data-only check").trim();
    if (fresh !== "1") throw new Error(`data-only restore lost the task: ${fresh}\n${run("cat /tmp/data.log", "log")}`);
    console.log(`✓ backup: encrypted, pruned to 2, logged ${logged} runs, restored with RLS on (${posts} posts)`);
  }
} finally {
  sh(["rm", "-f", name]);
}
