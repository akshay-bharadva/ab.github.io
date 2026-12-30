import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { LATEST_SCHEMA_VERSION, missingMigrations, pickMigrations } from "./schema-version";

describe("LATEST_SCHEMA_VERSION", () => {
  it("matches the newest schema_version the migrations write", () => {
    const dir = path.resolve(import.meta.dirname, "../../supabase/migrations");
    const versions = readdirSync(dir)
      .filter((f) => f.endsWith(".sql"))
      .flatMap((f) => [...readFileSync(path.join(dir, f), "utf8").matchAll(/schema_version\s*\(version,\s*note\)\s*values\s*\((\d+)/gi)].map((m) => Number(m[1])));
    expect(versions.length).toBeGreaterThan(0);
    expect(LATEST_SCHEMA_VERSION).toBe(Math.max(...versions));
  });
  it("is what the mock database used by the end-to-end tests reports", () => {
    const mock = readFileSync(path.resolve(import.meta.dirname, "../../e2e/mock-supabase.mjs"), "utf8");
    const reported = [...mock.matchAll(/schema_version:\s*(\d+)/g)].map((m) => Number(m[1]));
    expect(reported.length).toBeGreaterThan(0);
    expect(new Set(reported)).toEqual(new Set([LATEST_SCHEMA_VERSION]));
  });
});

describe("missingMigrations", () => {
  it("lists what a database behind still needs", () => {
    expect(missingMigrations(24, 26)).toEqual([25, 26]);
  });
  it("is empty when up to date or ahead", () => {
    expect(missingMigrations(26, 26)).toEqual([]);
    expect(missingMigrations(27, 26)).toEqual([]);
  });
});

describe("pickMigrations", () => {
  const v = (n: number) => `insert into app.schema_version (version, note) values (${n}, 'x');`;
  const files = [
    { name: "003_c.sql", sql: v(3) },
    { name: "001_a.sql", sql: v(1) },
    { name: "002_trigger.sql", sql: "create table t();" },
    { name: "002_b.sql", sql: v(2) },
  ];
  it("takes every file, in order, for a new database", () => {
    expect(pickMigrations(files).map((f) => f.name)).toEqual(["001_a.sql", "002_b.sql", "002_trigger.sql", "003_c.sql"]);
  });
  it("takes only what a database behind still needs", () => {
    expect(pickMigrations(files, 2).map((f) => f.name)).toEqual(["002_trigger.sql", "003_c.sql"]);
    expect(pickMigrations(files, 3)).toEqual([]);
  });
  it("runs a file without a version with the next file that has one", () => {
    const picked = pickMigrations(files, 1);
    expect(picked.map((f) => [f.name, f.version])).toEqual([
      ["002_b.sql", 2],
      ["002_trigger.sql", 3],
      ["003_c.sql", 3],
    ]);
  });
  it("covers the real migrations, ending at the latest version", () => {
    const dir = path.resolve(import.meta.dirname, "../../supabase/migrations");
    const real = readdirSync(dir).filter((f) => f.endsWith(".sql")).map((name) => ({ name, sql: readFileSync(path.join(dir, name), "utf8") }));
    const all = pickMigrations(real);
    expect(all).toHaveLength(real.length);
    expect(all.at(-1)?.version).toBe(LATEST_SCHEMA_VERSION);
    expect(pickMigrations(real, LATEST_SCHEMA_VERSION)).toEqual([]);
    expect(pickMigrations(real, 1).some((f) => f.name.includes("rebuild_on_publish"))).toBe(true);
  });
});
