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
  for (const f of readdirSync(tests).filter((f) => f.endsWith(".sql") && !f.startsWith("00_")).sort()) {
    const out = psql(readFileSync(path.join(tests, f), "utf8"), `test ${f}`);
    console.log(`✓ ${f}${out.includes("ALL SQL TESTS PASSED") ? " (all assertions passed)" : ""}`);
  }
} finally {
  sh(["rm", "-f", name]);
}
