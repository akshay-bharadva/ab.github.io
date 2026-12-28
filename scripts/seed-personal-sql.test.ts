import { describe, expect, it } from "vitest";
import { ref, seedId, toSql } from "./seed-personal-sql.mts";

describe("seedId", () => {
  it("is a stable v5-shaped uuid per table and key", () => {
    const id = seedId("tasks", "a");
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(seedId("tasks", "a")).toBe(id);
    expect(seedId("notes", "a")).not.toBe(id);
  });
});

describe("toSql", () => {
  it("asks for the schema its tables need", () => {
    expect(toSql({ projects: [{ key: "p", name: "P" }] })).toContain("need schema 24");
    const sql = toSql({ life_ratings: [{ key: "h", day: "2026-12-27", area: "Health", score: 6 }] });
    expect(sql).toContain("need schema 25");
    expect(sql).toContain("on conflict (day, area) do update");
  });

  it("upserts by id, resolves references and keeps parents first", () => {
    const sql = toSql({
      tasks: [{ key: "t", title: "It's done", project_id: ref("projects", "p"), tags: ["a", 'b"c'] }],
      projects: [{ key: "p", name: "P" }],
    });
    const project = sql.indexOf("insert into os.projects");
    const task = sql.indexOf("insert into os.tasks");
    expect(project).toBeGreaterThan(0);
    expect(task).toBeGreaterThan(project);
    expect(sql).toContain(`'${seedId("projects", "p")}'`);
    expect(sql).toContain("'It''s done'");
    expect(sql).toContain(`'{"a","b\\"c"}'`);
    expect(sql).toMatch(/on conflict \(id\) do update set title = excluded\.title/);
    expect(sql.trim().endsWith("commit;")).toBe(true);
  });

  it("matches categories by name and kind, and looks them up for references", () => {
    const sql = toSql({
      categories: [{ key: "rent", name: "Rent" }],
      budgets: [{ key: "b", category_id: ref("categories", "rent"), month: "2027-01-01", amount: 700 }],
    });
    expect(sql).toContain("values ('expense', 'Rent') on conflict (name, kind) do nothing");
    expect(sql).toContain("(select id from os.categories where name = 'Rent' and kind = 'expense')");
    expect(sql).toContain("on conflict (category_id, month) do update set amount = excluded.amount");
  });

  it("never overwrites progress-only columns on a re-run", () => {
    const sql = toSql({ subjects: [{ key: "s", name: "S" }], topics: [{ key: "t", subject_id: ref("subjects", "s"), title: "T", due_on: "2027-01-01" }] });
    expect(sql).toMatch(/insert into os\.topics \(id, subject_id, title, due_on\).*do update set subject_id = excluded\.subject_id, title = excluded\.title;/);
  });

  it("explains bad input", () => {
    expect(() => toSql({ tasks: [{ key: "t", title: "x", project_id: ref("projects", "nope") }] })).toThrow(/Unknown reference projects:nope/);
    expect(() => toSql({ projects: [{ key: "p", name: "a" }, { key: "p", name: "b" }] })).toThrow(/Duplicate key/);
    expect(() => toSql({ nonsense: [] } as never)).toThrow(/Unknown table/);
  });
});
