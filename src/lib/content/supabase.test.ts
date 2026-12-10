import { describe, expect, it } from "vitest";
import { renderMarkdown } from "./markdown";
import { toPostSummary, toProjectSummary } from "./supabase";

describe("database row mapping", () => {
  it("maps a project row to the same shape as a markdown file", () => {
    const p = toProjectSummary({
      slug: "checkout",
      title: "Checkout",
      subtitle: null,
      summary: "Faster checkout",
      kind: "case_study",
      status: "published",
      role: "Lead",
      company: null,
      team_size: 3,
      start_month: "2024-03",
      end_month: null,
      featured: true,
      sort_order: 1,
      cover: null,
      cover_alt: null,
      stack: ["Next.js"],
      tags: [],
      metrics: [{ label: "LCP", value: "1.3 s" }],
      links: {},
      toc: true,
    });
    expect(p).toMatchObject({ slug: "checkout", teamSize: 3, start: "2024-03", featured: true, order: 1 });
    expect(p).not.toHaveProperty("company", null);
  });

  it("turns a timestamp into the post date and counts reading time", () => {
    const p = toPostSummary({
      slug: "hello",
      title: "Hello",
      excerpt: "x",
      status: "published",
      published_at: "2026-12-10T09:30:00+00:00",
      content_updated_on: null,
      tags: ["a"],
      featured: false,
      canonical_url: null,
      toc: true,
      body_md: "word ".repeat(460),
    });
    expect(p).toMatchObject({ slug: "hello", publishedAt: "2026-12-10", readingMinutes: 2 });
  });

  it("rejects rows that break the content contract", () => {
    expect(() => toPostSummary({ slug: "Bad Slug", title: "t", excerpt: "x", published_at: "2026-01-01" })).toThrow(/slug/);
  });
});

describe("untrusted markdown", () => {
  it("drops scripts, event handlers and javascript: links", async () => {
    const src = '<script>alert(1)</script>\n\n<img src=x onerror="alert(1)">\n\n[click](javascript:alert(1))';
    const { html } = await renderMarkdown(src, { trusted: false, basePath: "" });
    expect(html).not.toMatch(/<script|onerror|javascript:/i);
  });

  it("still highlights code and builds heading anchors", async () => {
    const { html, headings } = await renderMarkdown("## Title\n\n```ts\nconst a = 1;\n```", { trusted: false, basePath: "" });
    expect(headings).toEqual([{ id: "title", text: "Title", depth: 2 }]);
    expect(html).toContain("shiki");
  });
});
