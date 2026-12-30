import { describe, expect, it } from "vitest";
import { joinReflection, REFLECTION_FIELDS, splitReflection } from "./review-note";
import { REVIEW_TEMPLATE } from "./weekly";

const OLD = "## What went well\n\nShipped\n\n## What didn’t\n\nSleep\n\n## Next week’s focus\n\nRest\n";

describe("splitReflection", () => {
  it("reads the blank template as three empty fields", () => {
    expect(splitReflection(REVIEW_TEMPLATE)).toEqual({ well: "", notWell: "", other: "" });
  });
  it("reads a review saved before the fields, keeping its other section under Anything else", () => {
    expect(splitReflection(OLD)).toEqual({ well: "Shipped", notWell: "Sleep", other: "## Next week’s focus\n\nRest" });
  });
  it("reads a straight apostrophe too", () => {
    expect(splitReflection("## What didn't\n\nLate nights\n").notWell).toBe("Late nights");
  });
  it("keeps text above the first heading and custom headings in Anything else", () => {
    expect(splitReflection("Loose line\n\n## Ideas\n\nA\n").other).toBe("Loose line\n\n## Ideas\n\nA");
  });
  it("is empty for an empty note", () => {
    expect(splitReflection("")).toEqual({ well: "", notWell: "", other: "" });
  });
});

describe("joinReflection", () => {
  it("writes the three headings in order", () => {
    expect(joinReflection({ well: "A", notWell: "", other: "C" })).toBe("## What went well\n\nA\n\n## What didn’t\n\n\n\n## Anything else\n\nC\n");
  });
  it("doesn't nest its own Anything else heading when read back", () => {
    expect(splitReflection(joinReflection({ well: "", notWell: "", other: "C" })).other).toBe("C");
  });
  it("round-trips every shape without losing text", () => {
    for (const md of [REVIEW_TEMPLATE, OLD, "Loose line\n\n## Ideas\n\nA\n", "## What went well\n\n- one\n- two\n"]) {
      const once = splitReflection(md);
      expect(splitReflection(joinReflection(once))).toEqual(once);
    }
  });
});

describe("text that looks like a heading", () => {
  it("stays in the field it was typed in", () => {
    const parts = { well: "## Big win\n\nShipped it", notWell: "", other: "## Ideas" };
    expect(splitReflection(joinReflection(parts))).toEqual(parts);
  });
});

describe("indentation", () => {
  it("keeps the first line's indent, so indented Markdown survives a save", () => {
    const parts = { well: "    code block\nnext", notWell: "", other: "" };
    expect(splitReflection(joinReflection(parts)).well).toBe("    code block\nnext");
  });
});

describe("REFLECTION_FIELDS", () => {
  it("labels the three fields, each with its own id", () => {
    expect(REFLECTION_FIELDS.map((f) => [f.key, f.label, f.id])).toEqual([
      ["well", "What went well", "review-well"],
      ["notWell", "What didn’t", "review-not-well"],
      ["other", "Anything else", "review-other"],
    ]);
  });
});
