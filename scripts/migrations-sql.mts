// Joins the database migrations into one file to paste into the Supabase
// SQL Editor, instead of running each file in supabase/migrations/ by hand.
//
//   npm run db:sql                  every migration: a new database
//   npm run db:sql -- --since 24    only what a database at schema v24 still
//                                   needs (Site overview shows the version)
//
// Writes supabase/migrations.bundle.sql (gitignored) and prints what it holds.
// It never connects to a database.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { LATEST_SCHEMA_VERSION, pickMigrations } from "../src/lib/schema-version";

const root = path.resolve(import.meta.dirname, "..");
const dir = path.join(root, "supabase", "migrations");
const out = path.join(root, "supabase", "migrations.bundle.sql");

const args = process.argv.slice(2);
const at = args.indexOf("--since");
const raw = at >= 0 ? args[at + 1] : "0";
const since = Number(raw);
if (!/^\d+$/.test(raw ?? "") || !Number.isSafeInteger(since)) {
  console.error(`--since needs the database's schema version, a whole number (got ${raw ?? "nothing"}).`);
  process.exit(1);
}

const files = readdirSync(dir)
  .filter((name) => name.endsWith(".sql"))
  .map((name) => ({ name, sql: readFileSync(path.join(dir, name), "utf8") }));
const picked = pickMigrations(files, since);

if (picked.length === 0) {
  console.log(`Nothing to run: a database at v${since} is up to date (latest is v${LATEST_SCHEMA_VERSION}).`);
  process.exit(0);
}

const header = [
  `-- ${since === 0 ? "Every migration, for a new database" : `Migrations after schema v${since}`}: ${picked.length} file${picked.length > 1 ? "s" : ""}, up to v${LATEST_SCHEMA_VERSION}.`,
  "-- Made by `npm run db:sql`. Paste it all into Supabase → SQL Editor and run it once.",
  "-- If it stops on an error, fix the cause, then run",
  "-- `npm run db:sql -- --since <the version Site overview shows>` and paste that.",
  "",
].join("\n");
const body = picked.map((f) => `-- ===== ${f.name} =====\n${f.sql.trimEnd()}\n`).join("\n");
writeFileSync(out, `${header}\n${body}`, "utf8");

console.log(`Wrote ${path.relative(root, out)}: ${picked.length} migration${picked.length > 1 ? "s" : ""}, ${picked[0].name} … ${picked.at(-1)!.name}.`);
console.log("Paste it into Supabase → SQL Editor and run it.");
