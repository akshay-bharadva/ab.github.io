// Turns your private seed data into one SQL file for the Supabase SQL Editor.
//
//   npm run seed:personal                 reads seed/personal.ts, writes seed/personal.sql
//   npm run seed:personal -- other.ts     reads another data file
//
// seed/ is gitignored: your data never reaches the public repository. The
// PersonalOS tables are owner-only (RLS) and the secret key has no access to
// them by design, so the seed runs as SQL in the dashboard, like a migration.
//
// Safe to re-run: every row gets a fixed id derived from its `key`, so a
// second run updates the same rows instead of adding copies. Rows you add in
// the app are never touched. Columns you leave out keep their current value.
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { ORDER, toSql, type Seed } from "./seed-personal-sql.mts";

async function main(): Promise<number> {
  const root = path.resolve(import.meta.dirname, "..");
  const file = path.resolve(root, process.argv.slice(2).find((a) => !a.startsWith("-")) ?? "seed/personal.ts");
  let seed: Seed;
  try {
    seed = (await import(pathToFileURL(file).href)).seed;
  } catch (e) {
    console.error(`Couldn't load ${path.relative(root, file)}: ${(e as Error).message}`);
    return 1;
  }
  if (!seed) {
    console.error(`${path.relative(root, file)} must export \`const seed\`.`);
    return 1;
  }
  const sql = toSql(seed);
  const target = file.replace(/\.[cm]?ts$/, ".sql");
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, sql);
  const counts = ORDER.filter((t) => seed[t]?.length).map((t) => `${t} ${seed[t]!.length}`);
  console.log(`✓ Wrote ${path.relative(root, target)}\n  ${counts.join(" · ")}\nOpen Supabase → SQL Editor, paste the file and run it.`);
  return 0;
}

void main().then((code) => (process.exitCode = code));
