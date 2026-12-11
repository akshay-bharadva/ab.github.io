import { describe, expect, it } from "vitest";
import type { Note } from "./db";
import { backlinks, filterNotes, folders, linksIn, snippet, wikiToMarkdown } from "./notes";

let n = 0;
const note = (over: Partial<Note>): Note => ({
  id: `n${++n}`,
  title: "",
  body_md: "",
  folder: "",
  tags: [],
  pinned: false,
  journal_date: null,
  created_at: "2026-12-01T00:00:00Z",
  updated_at: `2026-12-0${(n % 9) + 1}T00:00:00Z`,
  archived_at: null,
  ...over,
});

describe("notes", () => {
  const ideas = note({ title: "Ideas", body_md: "See [[Reading list]] and [[ reading LIST ]] and [[Trips]]", folder: "Personal", updated_at: "2026-12-05T00:00:00Z" });
  const reading = note({ title: "Reading list", body_md: "# Books\n\n- *Dune*", folder: "Personal", pinned: true, updated_at: "2026-12-01T00:00:00Z" });
  const journal = note({ title: "Fri 11 Dec", body_md: "Read from [[reading list]] today", journal_date: "2026-12-11", updated_at: "2026-12-11T00:00:00Z" });
  const work = note({ title: "Work log", folder: "Work", tags: ["standup"], updated_at: "2026-12-10T00:00:00Z" });
  const all = [ideas, reading, journal, work];

  it("finds wiki links once each, trimmed", () => {
    expect(linksIn(ideas.body_md)).toEqual(["Reading list", "reading LIST", "Trips"]);
  });

  it("backlinks match titles regardless of case", () => {
    expect(backlinks(reading, all).map((x) => x.title).sort()).toEqual(["Fri 11 Dec", "Ideas"]);
    expect(backlinks(work, all)).toEqual([]);
  });

  it("an untitled note has no backlinks", () => {
    expect(backlinks(note({ title: "  " }), [note({ body_md: "[[ ]]" })])).toEqual([]);
  });

  it("turns [[links]] into fragment links the preview can catch", () => {
    expect(wikiToMarkdown("go [[Reading list]]")).toBe("go [Reading list](#note:Reading%20list)");
  });

  it("lists folders once, sorted", () => {
    expect(folders(all)).toEqual(["Personal", "Work"]);
  });

  it("all: pinned first, then newest", () => {
    expect(filterNotes(all, { kind: "all" }, "").map((x) => x.title)).toEqual(["Reading list", "Fri 11 Dec", "Work log", "Ideas"]);
  });

  it("journal: by day, newest first; folder and search", () => {
    expect(filterNotes(all, { kind: "journal" }, "").map((x) => x.title)).toEqual(["Fri 11 Dec"]);
    expect(filterNotes(all, { kind: "folder", name: "Personal" }, "").map((x) => x.title)).toEqual(["Reading list", "Ideas"]);
    expect(filterNotes(all, { kind: "all" }, "STANDUP").map((x) => x.title)).toEqual(["Work log"]);
    expect(filterNotes(all, { kind: "all" }, "dune").map((x) => x.title)).toEqual(["Reading list"]);
  });

  it("snippet skips headings markup and empty lines", () => {
    expect(snippet("\n\n# Books\n- x")).toBe("Books");
    expect(snippet("See [[Trips]] *soon*")).toBe("See Trips soon");
  });
});
