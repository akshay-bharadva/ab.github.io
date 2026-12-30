import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { LATEST_SCHEMA_VERSION, missingMigrations } from "./schema-version";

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
