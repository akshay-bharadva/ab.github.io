import { describe, expect, it } from "vitest";
import { hostOf, matches, parseTags, safeUrl, shelf, yearStats, type Highlight, type Source } from "./library";

let n = 0;
const src = (over: Partial<Source> = {}): Source => ({
  id: `s${++n}`,
  kind: "book",
  title: "Untitled",
  author: "",
  url: null,
  status: "want",
  rating: null,
  started_on: null,
  finished_on: null,
  tags: [],
  notes_md: "",
  created_at: "2026-12-01T00:00:00Z",
  updated_at: "2026-12-01T00:00:00Z",
  archived_at: null,
  ...over,
});

describe("safeUrl", () => {
  it("keeps http(s) and adds https:// to bare domains", () => {
    expect(safeUrl("https://example.com/a?b=1")).toBe("https://example.com/a?b=1");
    expect(safeUrl("example.com/article")).toBe("https://example.com/article");
    expect(safeUrl("  www.youtube.com/watch?v=x ")).toBe("https://www.youtube.com/watch?v=x");
  });
  it("refuses other schemes and junk", () => {
    expect(safeUrl("javascript:alert(1)")).toBeNull();
    expect(safeUrl("JaVaScRiPt:alert(1)")).toBeNull();
    expect(safeUrl("data:text/html,<script>")).toBeNull();
    expect(safeUrl("file:///etc/passwd")).toBeNull();
    expect(safeUrl("not a link")).toBeNull();
    expect(safeUrl("")).toBeNull();
  });
  it("shows the host without www", () => {
    expect(hostOf("https://www.example.com/x")).toBe("example.com");
  });
});

describe("shelves", () => {
  const a = src({ status: "reading", started_on: "2026-11-01" });
  const b = src({ status: "reading", started_on: "2026-12-01" });
  const c = src({ status: "done", finished_on: "2026-03-01" });
  const d = src({ status: "done", finished_on: "2026-06-01", kind: "course" });
  const e = src({ status: "done", finished_on: "2025-12-30" });
  it("orders each shelf by what matters for it", () => {
    expect(shelf([a, b, c], "reading").map((s) => s.id)).toEqual([b.id, a.id]);
    expect(shelf([c, d, e], "done").map((s) => s.id)).toEqual([d.id, c.id, e.id]);
  });
  it("counts what was finished in a year", () => {
    expect(yearStats([a, b, c, d, e], 2026)).toEqual({ total: 2, byKind: [{ kind: "book", count: 1 }, { kind: "course", count: 1 }] });
  });
});

describe("search", () => {
  const s = src({ title: "Thinking in Systems", author: "Donella Meadows", tags: ["systems"] });
  const h: Highlight[] = [{ id: "h", source_id: s.id, quote: "Leverage points", note: "", location: "", created_at: "", updated_at: "" }];
  it("finds by title, author, tag and highlight, every word", () => {
    expect(matches(s, "meadows")).toBe(true);
    expect(matches(s, "#systems")).toBe(true);
    expect(matches(s, "leverage", h)).toBe(true);
    expect(matches(s, "thinking leverage", h)).toBe(true);
    expect(matches(s, "thinking cooking", h)).toBe(false);
  });
  it("parses tags however they're typed", () => {
    expect(parseTags("#Systems, thinking  #systems")).toEqual(["systems", "thinking"]);
  });
});
