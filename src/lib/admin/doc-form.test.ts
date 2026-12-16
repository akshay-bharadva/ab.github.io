import { describe, expect, it } from "vitest";
import { about } from "../../../content/about";
import { home } from "../../../content/home";
import { now } from "../../../content/now";
import { site } from "../../../content/site";
import { uses } from "../../../content/uses";
import { clean, errorsUnder, formOf, getAt, setAt, validate, type FieldSpec } from "./doc-form";
import { DOCS, docConfig } from "./doc-specs";
import { DOCUMENT_SCHEMAS } from "../content/supabase";

const FILES: Record<string, unknown> = { site, home, about, now, uses };

describe("setAt / getAt", () => {
  it("copies only along the path", () => {
    const v = { a: { b: [1, 2] }, c: { d: 1 } };
    const next = setAt(v, ["a", "b", 1], 9);
    expect(next.a.b).toEqual([1, 9]);
    expect(v.a.b).toEqual([1, 2]);
    expect(next.c).toBe(v.c);
    expect(getAt(next, ["a", "b", 1])).toBe(9);
  });
  it("creates missing objects", () => {
    expect(setAt({} as Record<string, unknown>, ["x", "y"], 1)).toEqual({ x: { y: 1 } });
  });
});

describe("clean", () => {
  it("drops empty strings, empty optional objects and blank list entries", () => {
    expect(clean({ a: "", b: "x", c: { d: "", e: "  " }, f: ["", "y"], g: 0, h: false })).toEqual({ b: "x", f: ["y"], g: 0, h: false });
  });
});

describe("document specs", () => {
  it.each(DOCS.map((d) => d.key))("%s: the repo file opens in the editor and saves back unchanged", (key) => {
    const config = docConfig(key)!;
    const r = validate(config, formOf(config, FILES[key]));
    expect(r.ok, JSON.stringify(!r.ok && r.errors)).toBe(true);
    if (r.ok) expect(r.stored).toEqual(DOCUMENT_SCHEMAS[config.key].parse(FILES[key]));
  });

  it("every field in every spec names a key the schema has", () => {
    // Unwrap optional/default/array wrappers down to an object's shape.
    const shapeOf = (schema: unknown): Record<string, unknown> | null => {
      let s = schema as { def?: { type?: string; innerType?: unknown; element?: unknown; shape?: unknown }; shape?: Record<string, unknown> };
      for (let i = 0; i < 6 && s?.def; i++) {
        if (s.def.type === "object") return s.shape ?? null;
        s = (s.def.innerType ?? s.def.element) as typeof s;
      }
      return null;
    };
    const missing: string[] = [];
    const walk = (fields: FieldSpec[], schema: unknown, where: string) => {
      for (const f of fields) {
        let node: unknown = schema;
        for (const part of f.key.split(".")) node = shapeOf(node)?.[part];
        if (!node) missing.push(`${where}.${f.key}`);
        else if (f.kind === "list" || f.kind === "group") walk(f.fields, node, `${where}.${f.key}`);
      }
    };
    for (const d of DOCS) for (const sec of d.sections) walk(sec.fields, d.schema, d.key);
    expect(missing).toEqual([]);
  });

  it("puts a missing required field's error on that field", () => {
    const config = docConfig("about")!;
    const job = (company: string) => ({ company, roles: [{ title: "Engineer", start: "2024-01" }], highlights: [], stack: [] });
    const form = formOf(config, { ...structuredClone(about), experience: [job(""), job("Acme")] }) as { experience: { company: string }[] };
    const r = validate(config, form);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errors["experience.0.company"]).toBe("Required");
      expect(errorsUnder(r.errors, ["experience", 0])).toBe(1);
      expect(errorsUnder(r.errors, ["experience", 1])).toBe(0);
    }
  });

  it("refuses javascript: links and off-site nav paths", () => {
    const config = docConfig("site")!;
    let form = formOf(config, structuredClone(site));
    form = setAt(form, ["socials", 0, "url"], "javascript:alert(1)");
    form = setAt(form, ["nav", 0, "href"], "//evil.example");
    const r = validate(config, form);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errors["socials.0.url"]).toBeTruthy();
      expect(r.errors["nav.0.href"]).toMatch(/path on this site/);
    }
  });

  it("uses: edited as { groups } but stored as the plain array", () => {
    const config = docConfig("uses")!;
    const r = validate(config, formOf(config, uses));
    expect(r.ok && Array.isArray(r.stored)).toBe(true);
  });

  it("an empty optional button is removed, a half-filled one is an error", () => {
    const config = docConfig("home")!;
    const empty = validate(config, setAt(formOf(config, home), ["hero", "secondaryCta"], { label: "", href: "" }));
    expect(empty.ok && (empty.stored as typeof home).hero.secondaryCta).toBeUndefined();
    const half = validate(config, setAt(formOf(config, home), ["hero", "secondaryCta"], { label: "Hi", href: "" }));
    expect(!half.ok && half.errors["hero.secondaryCta.href"]).toBe("Required");
  });
});
