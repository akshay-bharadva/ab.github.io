import { describe, expect, it } from "vitest";
import { buildExport, csvCell, EXPORT_TABLES, exportFilename, tableId, toCsv } from "./export";

describe("csvCell", () => {
  it("quotes commas, quotes and line breaks", () => {
    expect(csvCell("plain")).toBe("plain");
    expect(csvCell('say "hi", ok')).toBe('"say ""hi"", ok"');
    expect(csvCell("two\nlines")).toBe('"two\nlines"');
    expect(csvCell(" padded ")).toBe('" padded "');
  });
  it("writes empty for null, JSON for arrays and objects", () => {
    expect(csvCell(null)).toBe("");
    expect(csvCell(["a", "b"])).toBe('"[""a"",""b""]"');
    expect(csvCell(true)).toBe("true");
  });
  it("defuses spreadsheet formulas but keeps negative numbers", () => {
    expect(csvCell("=HYPERLINK(\"http://x\")")).toBe("\"'=HYPERLINK(\"\"http://x\"\")\"");
    expect(csvCell("+1 call me")).toBe("'+1 call me");
    expect(csvCell("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(csvCell("-cmd")).toBe("'-cmd");
    expect(csvCell("-42.00")).toBe("-42.00");
    expect(csvCell(-3)).toBe("-3");
  });
});

describe("toCsv", () => {
  it("has a BOM, a header from every column seen, and CRLF lines", () => {
    expect(toCsv([{ a: 1, b: "x" }, { a: 2, c: null }])).toBe("﻿a,b,c\r\n1,x,\r\n2,,\r\n");
  });
  it("is just a BOM and blank header for no rows", () => {
    expect(toCsv([])).toBe("﻿\r\n");
  });
});

describe("buildExport", () => {
  it("keys tables by schema and lists the missing ones", () => {
    const now = new Date("2026-12-14T10:00:00Z");
    const out = buildExport({ "os.tasks": { rows: [{ id: "1" }] }, "os.topics": { missing: true } }, 12, now);
    expect(out).toEqual({ format: "personalos-export", version: 1, exported_at: "2026-12-14T10:00:00.000Z", schema_version: 12, missing: ["os.topics"], counts: { "os.tasks": 1 }, tables: { "os.tasks": [{ id: "1" }] } });
  });
  it("covers every table once", () => {
    const ids = EXPORT_TABLES.map(tableId);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain("public.projects");
    expect(ids).toContain("os.projects");
  });
  it("names files safely", () => {
    expect(exportFilename("os.tasks", "csv", new Date(2026, 11, 14))).toBe("os.tasks-2026-12-14.csv");
    expect(exportFilename("my data/all", "json", new Date(2026, 0, 2))).toBe("my-data-all-2026-01-02.json");
  });
});
