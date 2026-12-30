import { describe, expect, it } from "vitest";
import { crashDetails } from "./screen-error";

describe("crashDetails", () => {
  const at = new Date("2026-12-29T10:00:00Z");

  it("gives the error, where, when, the browser and the stack", () => {
    const err = new TypeError("Cannot read properties of null (reading 'join')");
    err.stack = "TypeError: Cannot read…\n    at TaskRow (tasks.tsx:12)";
    const text = crashDetails(err, "/admin/tasks/?view=board", "TestBrowser/1", at);
    expect(text.split("\n").slice(0, 5)).toEqual(["TypeError: Cannot read properties of null (reading 'join')", "", "Page: /admin/tasks/?view=board", "Time: 2026-12-29T10:00:00.000Z", "Browser: TestBrowser/1"]);
    expect(text).toContain("at TaskRow (tasks.tsx:12)");
  });

  it("copes with something thrown that isn't an Error", () => {
    const text = crashDetails("plain string", "/admin/", "B", at);
    expect(text.startsWith("plain string\n")).toBe(true);
    expect(text).not.toContain("undefined");
  });
});
