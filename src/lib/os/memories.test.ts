import { describe, expect, it } from "vitest";
import { addMonths, byMonth, daysBetween, formatDay, fromNow, letterState, onThisDay, openOptions, sortAhead } from "./memories";

describe("dates", () => {
  it("counts days across months and DST", () => {
    expect(daysBetween("2026-03-28", "2026-03-30")).toBe(2);
    expect(daysBetween("2026-12-14", "2027-12-14")).toBe(365);
    expect(daysBetween("2027-01-01", "2026-12-31")).toBe(-1);
  });
  it("adds months, keeping the end of the month", () => {
    expect(addMonths("2026-08-31", 6)).toBe("2027-02-28");
    expect(addMonths("2027-11-30", 3)).toBe("2028-02-29");
    expect(addMonths("2026-12-14", 12)).toBe("2027-12-14");
    expect(openOptions("2026-12-14").map((o) => o.day)).toEqual(["2027-03-14", "2027-06-14", "2027-12-14", "2031-12-14"]);
  });
  it("shows the year only when it isn't this one", () => {
    expect(formatDay("2026-12-14", "2026-12-14")).toBe("Mon 14 Dec");
    expect(formatDay("2027-12-14", "2026-12-14")).toBe("Tue, 14 Dec 2027");
    expect(formatDay("2026-12-14", "2026-01-01", false)).toBe("14 Dec");
  });
  it("says how far off something is", () => {
    expect([fromNow(0), fromNow(1), fromNow(-1), fromNow(12), fromNow(90), fromNow(365), fromNow(1826), fromNow(-30)]).toEqual(["today", "tomorrow", "yesterday", "in 12 days", "in 3 months", "in 1 year", "in 5 years", "30 days ago"]);
  });
});

describe("on this day", () => {
  const m = (day: string) => ({ day });
  it("finds earlier years only, nearest first", () => {
    const hits = onThisDay([m("2026-12-14"), m("2020-12-14"), m("2025-12-14"), m("2025-12-15"), m("2025-11-14")], "2026-12-14");
    expect(hits.map((h) => [h.day, h.yearsAgo])).toEqual([["2025-12-14", 1], ["2020-12-14", 6]]);
  });
  it("brings back 29 February on the 28th in other years", () => {
    expect(onThisDay([m("2024-02-29")], "2027-02-28")).toHaveLength(1);
    expect(onThisDay([m("2024-02-29")], "2028-02-28")).toHaveLength(0);
    expect(onThisDay([m("2024-02-29")], "2028-02-29")).toHaveLength(1);
  });
});

describe("letters", () => {
  it("stay sealed until their day", () => {
    expect(letterState({ open_on: "2027-12-14", opened_at: null }, "2026-12-14")).toEqual({ state: "sealed", days: 365 });
    expect(letterState({ open_on: "2026-12-14", opened_at: null }, "2026-12-14")).toEqual({ state: "ready" });
    expect(letterState({ open_on: "2026-01-01", opened_at: "2026-01-02T08:00:00Z" }, "2026-12-14")).toEqual({ state: "open" });
  });
});

describe("lists", () => {
  it("groups memories by month, newest first", () => {
    const g = byMonth([
      { day: "2026-11-02", created_at: "a" },
      { day: "2026-12-01", created_at: "b" },
      { day: "2026-12-09", created_at: "c" },
    ]);
    expect(g.map(([k, v]) => [k, v.map((x) => x.day)])).toEqual([["December 2026", ["2026-12-09", "2026-12-01"]], ["November 2026", ["2026-11-02"]]]);
  });
  it("puts dated plans first, done ones last", () => {
    const s = sortAhead([
      { day: null, done_at: null, created_at: "1" },
      { day: "2027-03-01", done_at: null, created_at: "2" },
      { day: "2027-01-10", done_at: "x", created_at: "3" },
      { day: "2027-01-10", done_at: null, created_at: "4" },
    ]);
    expect(s.map((x) => x.created_at)).toEqual(["4", "2", "1", "3"]);
  });
});
