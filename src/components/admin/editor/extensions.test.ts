// @vitest-environment happy-dom
import { Editor } from "@tiptap/core";
import { describe, expect, it } from "vitest";
import { filterBlocks, BLOCKS } from "./blocks";
import { baseExtensions, fitsVisual, tidy, type EditorKind } from "./extensions";

const roundTrip = (md: string, kind: EditorKind = "post") => {
  const editor = new Editor({ extensions: baseExtensions(kind), content: md, contentType: "markdown" });
  const out = editor.getMarkdown();
  const json = editor.getJSON();
  editor.destroy();
  return { out, json };
};

describe("editor markdown", () => {
  it("round-trips everyday writing", () => {
    const md = [
      "# Title",
      "",
      "Some **bold**, _italic_, ~~struck~~ and `code` with a [link](https://example.com).",
      "",
      "## Lists",
      "",
      "- one",
      "- two",
      "  - nested",
      "",
      "1. first",
      "2. second",
      "",
      "- [ ] open",
      "- [x] done",
      "",
      "> A quote",
      "",
      "```ts",
      "const x = 1;",
      "```",
      "",
      "---",
      "",
      "| a | b |",
      "| --- | --- |",
      "| 1 | 2 |",
      "",
      "![alt](/media/pic.png)",
    ].join("\n");
    const { out } = roundTrip(md);
    expect(roundTrip(out).out).toBe(out); // stable after one pass
    expect(tidy(out)).toContain("| a   | b   |\n| --- | --- |");
    expect(tidy(out)).not.toMatch(/\n{3}/);
    expect(fitsVisual(md, "post")).toBe(true);
  });

  it("keeps [[note links]] exactly", () => {
    const { out, json } = roundTrip("See [[Reading list]] and [[Trips]].", "note");
    expect(out.trim()).toBe("See [[Reading list]] and [[Trips]].");
    expect(JSON.stringify(json)).toContain('"wikiLink"');
  });

  it("drops scripts and unsafe links", () => {
    const editor = new Editor({ extensions: baseExtensions("post"), content: '<img src=x onerror="alert(1)"><script>alert(2)</script>\n\n[click](javascript:alert(3))', contentType: "markdown" });
    const html = editor.getHTML();
    editor.destroy();
    expect(html).not.toMatch(/onerror|<script|javascript:/i);
  });

  it("keeps brackets and other punctuation in plain text", () => {
    const md = "Costs [about] 5 * 3 = 15_000 and a_b_c, #not-a-heading.";
    expect(fitsVisual(md, "post")).toBe(true);
    expect(roundTrip(roundTrip(md).out).out).toBe(roundTrip(md).out);
  });

  it("sends pages with raw HTML or footnotes to the Markdown view", () => {
    expect(fitsVisual("Hello <span style='color:red'>red</span> world", "post")).toBe(false);
    expect(fitsVisual("A claim.[^1]\n\n[^1]: The source.", "post")).toBe(false);
    expect(fitsVisual("a <b>bold</b> c", "post")).toBe(false);
    expect(fitsVisual("Ref [link][r]\n\n[r]: https://x.y", "post")).toBe(false);
    expect(fitsVisual("", "note")).toBe(true);
    // HTML inside code is just code.
    expect(fitsVisual("Use `<div>` here.\n\n```html\n<p>hi</p>\n```", "post")).toBe(true);
    expect(fitsVisual("Mail <https://example.com>", "post")).toBe(true);
    expect(fitsVisual("See https://example.com/a_b for more", "note")).toBe(true);
    expect(roundTrip("#### Four").out.trim()).toBe("#### Four");
  });

  it("finds blocks by name, keyword or shortcut word", () => {
    expect(filterBlocks(BLOCKS, "h")[0].id).toBe("h1");
    expect(filterBlocks(BLOCKS, "check").map((b) => b.id)).toEqual(["todo"]);
    expect(filterBlocks(BLOCKS, "list").map((b) => b.id).slice(0, 3)).toEqual(["bullet", "numbered", "todo"]);
    expect(filterBlocks(BLOCKS, "zzz")).toEqual([]);
  });
});
