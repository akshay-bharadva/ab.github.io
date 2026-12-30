// The newest database schema this code expects: the highest app.schema_version
// written by supabase/migrations/. A test keeps it equal to the migrations, so
// adding one without updating this number fails the checks.
export const LATEST_SCHEMA_VERSION = 26;

/** The migration versions a database at `have` still needs, oldest first. */
export function missingMigrations(have: number, latest = LATEST_SCHEMA_VERSION): number[] {
  return have >= latest ? [] : Array.from({ length: latest - Math.max(have, 0) }, (_, i) => Math.max(have, 0) + i + 1);
}

export interface MigrationFile {
  name: string;
  sql: string;
}

const VERSION_WRITE = /schema_version\s*\(version,\s*note\)\s*values\s*\((\d+)/gi;

/**
 * The migrations a database at `since` still needs, in file-name order, each
 * with the schema version it brings the database to. A file that writes no
 * version belongs with the next file that does, so it runs before that one.
 * `since` 0 (a new database) takes every file.
 */
export function pickMigrations(files: MigrationFile[], since = 0): { name: string; version: number; sql: string }[] {
  const sorted = [...files].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  const own = sorted.map((f) => Math.max(0, ...[...f.sql.matchAll(VERSION_WRITE)].map((m) => Number(m[1]))));
  const versions: number[] = [];
  let next = Infinity;
  for (let i = sorted.length - 1; i >= 0; i--) {
    if (own[i] > 0) next = own[i];
    versions[i] = own[i] > 0 ? own[i] : next;
  }
  return sorted.map((f, i) => ({ ...f, version: versions[i] })).filter((f) => f.version > since);
}
