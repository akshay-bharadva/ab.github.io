import { describe, expect, it } from "vitest";
import { finishCheer, goalPace, hostOf, matches, parseTags, safeUrl, shelf, yearStats, type Highlight, type Source } from "./library";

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

describe("goalPace", () => {
  it("says when the goal is reached", () => {
    expect(goalPace(12, 12, "2026-06-01").tone).toBe("done");
  });
  it("is on pace around the expected count", () => {
    // 1 July is about half way: 6 of 12 expected.
    expect(goalPace(6, 12, "2026-07-01")).toEqual({ line: "Right on pace.", tone: "even" });
  });
  it("counts how far ahead", () => {
    expect(goalPace(9, 12, "2026-07-01")).toEqual({ line: "3 ahead of pace.", tone: "ahead" });
  });
  it("says how often one more gets there when behind", () => {
    const p = goalPace(2, 12, "2026-07-01");
    expect(p.tone).toBe("behind");
    expect(p.line).toBe("4 behind pace. One every 3 weeks gets you there.");
    expect(goalPace(8, 12, "2026-12-16").line).toBe("4 behind pace. One every 4 days gets you there.");
    expect(goalPace(0, 24, "2026-12-30").line).toBe("Nothing finished yet this year. It may not all fit this year, and every one still counts.");
    expect(goalPace(0, 12, "2026-12-16").line).toBe("Nothing finished yet this year. One a day gets you there.");
  });
});

describe("finishCheer", () => {
  const done = (title: string, started: string | null, finished: string) => src({ title, status: "done", started_on: started, finished_on: finished });
  it("says how long it took and its number this year", () => {
    const a = done("A", "2026-03-01", "2026-03-12");
    const c = finishCheer([done("Old", null, "2025-05-01"), a], a, null, "2026-03-12");
    expect(c.title).toBe("Finished “A”");
    expect(c.body).toContain("Took you 12 days.");
    expect(c.body).toContain("Number 1 this year.");
    expect(c.goalHit).toBe(false);
  });
  it("marks the one that reaches the goal, and the ones after", () => {
    const xs = [done("A", null, "2026-01-02"), done("B", "2026-02-01", "2026-02-01")];
    const hit = finishCheer(xs, xs[1], 2, "2026-02-01");
    expect(hit.goalHit).toBe(true);
    expect(hit.body).toContain("All in one day.");
    expect(hit.body).toContain("goal of 2 reached");
    expect(finishCheer(xs, xs[1], 3, "2026-02-01").body).toContain("1 to go");
    const after = finishCheer(xs, xs[1], 1, "2026-02-01");
    expect(after.goalHit).toBe(false);
    expect(after.body).toContain("bonus");
  });
});
