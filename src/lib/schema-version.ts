// The newest database schema this code expects: the highest app.schema_version
// written by supabase/migrations/. A test keeps it equal to the migrations, so
// adding one without updating this number fails the checks.
export const LATEST_SCHEMA_VERSION = 26;

/** The migration versions a database at `have` still needs, oldest first. */
export function missingMigrations(have: number, latest = LATEST_SCHEMA_VERSION): number[] {
  return have >= latest ? [] : Array.from({ length: latest - Math.max(have, 0) }, (_, i) => Math.max(have, 0) + i + 1);
}
