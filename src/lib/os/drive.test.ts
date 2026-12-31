import { describe, expect, it } from "vitest";
import { asWebp, cleanName, columnsFor, fitWithin, folderPath, formatBytes, kindOf, shouldShrink, storedType, subtree, uniqueName, usage, type Folder } from "./drive";

describe("formatBytes", () => {
  it("reads naturally", () => {
    expect([formatBytes(512), formatBytes(2048), formatBytes(1_572_864), formatBytes(250 * 1024 * 1024), formatBytes(1024 ** 3)]).toEqual(["512 B", "2 KB", "1.5 MB", "250 MB", "1.0 GB"]);
  });
});

describe("safe types", () => {
  it("stores anything a browser could run as plain bytes", () => {
    expect(storedType("text/html", "page.html")).toBe("application/octet-stream");
    expect(storedType("image/svg+xml", "logo.svg")).toBe("application/octet-stream");
    expect(storedType("text/plain", "trick.html")).toBe("application/octet-stream");
    expect(storedType("", "data.bin")).toBe("application/octet-stream");
    expect(storedType("image/jpeg", "photo.jpg")).toBe("image/jpeg");
    expect(storedType("application/pdf", "doc.pdf")).toBe("application/pdf");
  });
  it("previews only safe kinds", () => {
    expect(kindOf({ mime: "image/png", name: "a.png" })).toBe("image");
    expect(kindOf({ mime: "image/svg+xml", name: "a.svg" })).toBe("other");
    expect(kindOf({ mime: "application/pdf", name: "a.pdf" })).toBe("pdf");
    expect(kindOf({ mime: "video/mp4", name: "a.mp4" })).toBe("video");
    expect(kindOf({ mime: "", name: "notes.md" })).toBe("text"); // shown as plain text, never run
    expect(kindOf({ mime: "text/markdown", name: "notes.md" })).toBe("text");
    expect(kindOf({ mime: "text/html", name: "x.txt" })).toBe("text"); // its source, as text
  });
});

describe("photos", () => {
  it("fits within the longest side", () => {
    expect(fitWithin(4000, 3000)).toEqual({ w: 2000, h: 1500 });
    expect(fitWithin(1200, 4800)).toEqual({ w: 500, h: 2000 });
    expect(fitWithin(800, 600)).toEqual({ w: 800, h: 600 });
  });
  it("shrinks big photos, never GIFs", () => {
    expect(shouldShrink("image/jpeg", 3_000_000, 4000, 3000)).toBe(true);
    expect(shouldShrink("image/png", 2_000_000, 1000, 800)).toBe(true);
    expect(shouldShrink("image/jpeg", 300_000, 1600, 1200)).toBe(false);
    expect(shouldShrink("image/gif", 9_000_000, 4000, 3000)).toBe(false);
    expect(asWebp("IMG_0042.JPG")).toBe("IMG_0042.webp");
  });
});

describe("names", () => {
  it("cleans names", () => {
    expect(cleanName(" a/b\\c.txt ")).toBe("a-b-c.txt");
    expect(cleanName("   ")).toBe("untitled");
    const long = cleanName(`${"x".repeat(300)}.pdf`);
    expect([long.length, long.endsWith(".pdf")]).toEqual([255, true]);
  });
  it("numbers clashes", () => {
    expect(uniqueName("photo.jpg", ["other.jpg"])).toBe("photo.jpg");
    expect(uniqueName("photo.jpg", ["Photo.JPG", "photo (2).jpg"])).toBe("photo (3).jpg");
    expect(uniqueName("README", ["README"])).toBe("README (2)");
  });
});

describe("folders", () => {
  const f = (id: string, parent_id: string | null): Folder => ({ id, name: id.toUpperCase(), parent_id, created_at: "", updated_at: "" });
  const all = [f("a", null), f("b", "a"), f("c", "b"), f("d", null)];
  it("builds a path from the top", () => {
    expect(folderPath(all, "c").map((x) => x.id)).toEqual(["a", "b", "c"]);
    expect(folderPath(all, null)).toEqual([]);
  });
  it("lays out one column per level, each marking the folder opened from it", () => {
    expect(columnsFor(all, null)).toEqual([{ id: null, name: "Drive", selected: null, rail: false }]);
    expect(columnsFor(all, "b")).toEqual([
      { id: null, name: "Drive", selected: "a", rail: true },
      { id: "a", name: "A", selected: "b", rail: false },
      { id: "b", name: "B", selected: null, rail: false },
    ]);
  });
  it("keeps the last two columns full and folds the rest to strips", () => {
    expect(columnsFor(all, "c").map((c) => c.rail)).toEqual([true, true, false, false]);
    expect(columnsFor(all, "c", 3).map((c) => c.rail)).toEqual([true, false, false, false]);
  });
  it("starts again from the top when the folder is gone", () => {
    expect(columnsFor(all, "missing")).toEqual([{ id: null, name: "Drive", selected: null, rail: false }]);
  });
  it("finds everything inside a folder", () => {
    expect([...subtree(all, "a")].sort()).toEqual(["a", "b", "c"]);
    expect([...subtree(all, "d")]).toEqual(["d"]);
  });
  it("adds up usage against 1 GB", () => {
    expect(usage([{ size: 512 * 1024 ** 2 }, { size: 0 }]).share).toBe(0.5);
  });
});
