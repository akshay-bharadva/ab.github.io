import { describe, expect, it } from "vitest";
import { readingMinutes, renderMarkdown } from "./markdown";

describe("renderMarkdown", () => {
  it("prefixes root-relative links and images with the base path", async () => {
    const { html } = await renderMarkdown("[About](/about) ![x](/media/a.png)", { basePath: "/repo" });
    expect(html).toContain('href="/repo/about"');
    expect(html).toContain('src="/repo/media/a.png"');
  });

  it("leaves paths alone when there is no base path", async () => {
    const { html } = await renderMarkdown("[About](/about)", { basePath: "" });
    expect(html).toContain('href="/about"');
  });

  it("opens external links safely in a new tab", async () => {
    const { html } = await renderMarkdown("[x](https://example.com)", { basePath: "" });
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
  });

  it("highlights code with dual light/dark themes", async () => {
    const { html } = await renderMarkdown("```ts\nconst a = 1;\n```", { basePath: "" });
    expect(html).toContain("shiki");
    expect(html).toContain("--shiki-dark");
  });
});

describe("readingMinutes", () => {
  it("never reports zero", () => {
    expect(readingMinutes("")).toBe(1);
  });
  it("is about 230 words a minute", () => {
    expect(readingMinutes("word ".repeat(1150))).toBe(5);
  });
});
