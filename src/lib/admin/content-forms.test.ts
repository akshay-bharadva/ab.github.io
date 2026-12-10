import { describe, expect, it } from "vitest";
import {
  emptyPost,
  emptyProject,
  explainDbError,
  formToPost,
  formToProject,
  parseMetrics,
  postToForm,
  projectToForm,
  slugify,
} from "./content-forms";

describe("slugify", () => {
  it("makes URL-safe slugs", () => {
    expect(slugify("Hello, World!")).toBe("hello-world");
    expect(slugify("  Café — déjà vu  ")).toBe("cafe-deja-vu");
    expect(slugify("Next.js 16 & React 19")).toBe("next-js-16-react-19");
    expect(slugify("!!!")).toBe("");
  });
  it("never ends with a hyphen after trimming to length", () => {
    expect(slugify("a ".repeat(60))).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });
});

describe("posts", () => {
  const good = { ...emptyPost(), title: " Hello ", slug: "hello", excerpt: "Short.", body: "# Hi", tags: "a, b, a, , c" };

  it("builds a clean row", () => {
    const { row, errors } = formToPost(good);
    expect(errors).toEqual({});
    expect(row).toMatchObject({ title: "Hello", slug: "hello", tags: ["a", "b", "c"], subtitle: null, published_at: null, status: "draft" });
  });

  it("dates a published post today when no date is given", () => {
    const { row } = formToPost({ ...good, status: "published" });
    expect(row.published_at).toBe(`${new Date().toISOString().slice(0, 10)}T00:00:00Z`);
  });

  it("keeps a chosen publish date", () => {
    expect(formToPost({ ...good, status: "published", publishedOn: "2025-01-02" }).row.published_at).toBe("2025-01-02T00:00:00Z");
  });

  it("flags every constraint the database would reject", () => {
    const { errors } = formToPost({ ...emptyPost(), slug: "Bad Slug", excerpt: "x".repeat(241), canonicalUrl: "example.com", updatedOn: "12/10" });
    expect(Object.keys(errors).sort()).toEqual(["canonicalUrl", "excerpt", "slug", "title", "updatedOn"]);
  });

  it("round-trips through the form", () => {
    const row = formToPost({ ...good, status: "published", publishedOn: "2025-01-02", canonicalUrl: "https://x.dev/a" }).row;
    expect(formToPost(postToForm(row)).row).toEqual(row);
  });
});

describe("projects", () => {
  const good = { ...emptyProject(), title: "Checkout", slug: "checkout", summary: "Faster checkout.", role: "Lead", start: "2025-03" };

  it("builds a clean row", () => {
    const { row, errors } = formToProject({ ...good, metrics: "−38% | checkout time\n2× | conversion", liveUrl: "https://shop.dev", teamSize: "4" });
    expect(errors).toEqual({});
    expect(row).toMatchObject({
      team_size: 4,
      end_month: null,
      metrics: [
        { value: "−38%", label: "checkout time" },
        { value: "2×", label: "conversion" },
      ],
      links: { live: "https://shop.dev" },
    });
  });

  it("flags bad values", () => {
    const { errors } = formToProject({
      ...good,
      start: "March",
      end: "2024-01",
      teamSize: "2.5",
      repoUrl: "github.com/x",
      cover: "/media/a.png",
      metrics: "no pipe here",
      order: "x",
    });
    expect(Object.keys(errors).sort()).toEqual(["coverAlt", "metrics", "order", "repoUrl", "start", "teamSize"]);
  });

  it("rejects an end before the start", () => {
    expect(formToProject({ ...good, end: "2025-01" }).errors.end).toMatch(/before/);
  });

  it("limits metrics to three", () => {
    expect(formToProject({ ...good, metrics: "1|a\n2|b\n3|c\n4|d" }).errors.metrics).toMatch(/three/);
  });

  it("round-trips through the form", () => {
    const row = formToProject({ ...good, metrics: "1 | a", repoUrl: "https://github.com/x", end: "2025-09", status: "published", publishedOn: "2025-10-01" }).row;
    expect(formToProject(projectToForm(row)).row).toEqual(row);
  });
});

describe("parseMetrics", () => {
  it("keeps pipes inside labels and reports bad lines", () => {
    expect(parseMetrics("1 | a | b\n\nbad\n|x")).toEqual({ metrics: [{ value: "1", label: "a | b" }], bad: [3, 4] });
  });
});

describe("explainDbError", () => {
  it("explains duplicate slugs and permission problems", () => {
    expect(explainDbError({ code: "23505" })).toMatch(/slug/);
    expect(explainDbError({ code: "42501" })).toMatch(/Sign in/);
  });
});
