import { describe, expect, it } from "vitest";
import { withLocalDay } from "./local-day";

describe("withLocalDay", () => {
  // 8 pm on 28 Dec, local time: in UTC that's often already the 29th.
  const evening = new Date(2026, 11, 28, 20, 0);

  it("fills the day column with the local date", () => {
    expect(withLocalDay("topics", { title: "Subjunctive" }, evening)).toEqual({ title: "Subjunctive", due_on: "2026-12-28" });
    expect(withLocalDay("urges", { name: "Scrolling" }, evening)).toEqual({ name: "Scrolling", started_on: "2026-12-28" });
  });

  it("keeps a date the screen chose", () => {
    expect(withLocalDay("memories", { title: "Lake", day: "2026-06-01" }, evening)).toEqual({ title: "Lake", day: "2026-06-01" });
  });

  it("leaves other tables alone", () => {
    const row = { title: "Call bank" };
    expect(withLocalDay("tasks", row, evening)).toBe(row);
  });
});
