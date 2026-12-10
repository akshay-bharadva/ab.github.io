// A small, declarative form model for the site documents (site, home, about,
// now, uses). The editor renders a spec; values stay in the same shape the
// zod schemas expect, so saving is "clean, validate, store".
import type { z } from "zod";

export type Option = { value: string; label: string };

export type FieldSpec =
  | { kind: "text"; key: string; label: string; hint?: string; placeholder?: string; multiline?: number; max?: number; wide?: boolean }
  | { kind: "number"; key: string; label: string; hint?: string; min?: number; max?: number }
  | { kind: "select"; key: string; label: string; hint?: string; options: Option[] }
  | { kind: "toggle"; key: string; label: string; hint?: string }
  /** string[] edited as text: one per line, or comma-separated. */
  | { kind: "strings"; key: string; label: string; hint?: string; separator: "line" | "comma"; placeholder?: string; wide?: boolean }
  /** string[] picked from a list of choices, up to `max`. */
  | { kind: "picker"; key: string; label: string; hint?: string; max?: number; choices: "projects" }
  | { kind: "group"; key: string; label: string; hint?: string; fields: FieldSpec[]; optional?: boolean }
  | {
      kind: "list";
      key: string;
      label: string;
      hint?: string;
      itemName: string;
      fields: FieldSpec[];
      empty: () => Record<string, unknown>;
      /** Short label for a collapsed item. */
      summary: (item: Record<string, unknown>) => string;
      max?: number;
      min?: number;
      /** New items go first (dated feeds). */
      addToTop?: boolean;
    };

export type Section = { title: string; description?: string; fields: FieldSpec[] };

export type DocConfig = {
  key: "site" | "home" | "about" | "now" | "uses";
  title: string;
  description: string;
  /** Where visitors see it. */
  publicPath: string;
  file: string;
  sections: Section[];
  /** Validates the form value (which may wrap the stored value, see `uses`). */
  schema: z.ZodTypeAny;
  toForm?: (stored: unknown) => Record<string, unknown>;
  fromForm?: (form: Record<string, unknown>) => unknown;
};

export type Path = (string | number)[];
export const pathKey = (p: Path) => p.join(".");

export function getAt(value: unknown, path: Path): unknown {
  return path.reduce<unknown>((v, k) => (v == null ? undefined : (v as Record<string | number, unknown>)[k]), value);
}

/** Immutable set: copies only the objects and arrays along the path. */
export function setAt<T>(value: T, path: Path, next: unknown): T {
  if (path.length === 0) return next as T;
  const [head, ...rest] = path;
  const base = (value ?? (typeof head === "number" ? [] : {})) as Record<string | number, unknown>;
  const copy = (Array.isArray(base) ? [...base] : { ...base }) as Record<string | number, unknown>;
  copy[head] = setAt(base[head], rest, next);
  return copy as T;
}

/**
 * What gets validated and stored: empty strings and empty optional objects
 * are removed, so "no location" is absent rather than "". Empty strings in
 * string lists are dropped. Required fields left empty then fail validation
 * with "Required" on the right field.
 */
export function clean(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(clean).filter((v) => v !== undefined && v !== "");
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      const c = clean(v);
      if (c === undefined || c === "") continue;
      if (c && typeof c === "object" && !Array.isArray(c) && Object.keys(c).length === 0) continue;
      out[k] = c;
    }
    return out;
  }
  if (typeof value === "string") return value.trim() === "" ? undefined : value;
  if (typeof value === "number" && Number.isNaN(value)) return undefined;
  return value;
}

export type Errors = Record<string, string>;

/** zod issues → { "experience.0.company": "Required" }, first message per field. */
export function issuesToErrors(issues: z.core.$ZodIssue[]): Errors {
  const errors: Errors = {};
  for (const i of issues) {
    const key = pathKey(i.path as Path);
    if (errors[key]) continue;
    const missing = i.code === "invalid_type" && /received undefined/.test(i.message);
    errors[key] = missing ? "Required" : i.code === "too_big" && "maximum" in i ? tooBig(i as { origin?: string; maximum: number | bigint }) : i.message;
  }
  return errors;
}

function tooBig(i: { origin?: string; maximum: number | bigint }) {
  if (i.origin === "string") return `Keep it under ${i.maximum} characters`;
  if (i.origin === "array") return `At most ${i.maximum}`;
  return `At most ${i.maximum}`;
}

/** How many errors sit at or under a path (for collapsed list items and sections). */
export function errorsUnder(errors: Errors, path: Path): number {
  const p = pathKey(path);
  return Object.keys(errors).filter((k) => k === p || k.startsWith(p + ".")).length;
}

export function validate(config: DocConfig, form: Record<string, unknown>): { ok: true; stored: unknown } | { ok: false; errors: Errors } {
  const r = config.schema.safeParse(clean(form));
  if (!r.success) return { ok: false, errors: issuesToErrors(r.error.issues) };
  return { ok: true, stored: config.fromForm ? config.fromForm(r.data as Record<string, unknown>) : r.data };
}

export const formOf = (config: DocConfig, stored: unknown) => (config.toForm ? config.toForm(stored) : (stored as Record<string, unknown>));
