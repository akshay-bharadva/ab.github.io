import { describe, expect, it } from "vitest";
import { expand, formatRule, nextUp, layoutDay, monthGrid, parseRule, ruleLabel, seriesDays, toTimestamp, type CalEvent, type Rule } from "./calendar";

const rule = (over: Partial<Rule>): Rule => ({ freq: "DAILY", interval: 1, byday: [], count: null, until: null, ...over });
const ev = (over: Partial<CalEvent>): CalEvent => ({
  id: "e",
  calendar_id: "c",
  title: "Event",
  all_day: false,
  starts_at: null,
  ends_at: null,
  start_on: null,
  end_on: null,
  location: "",
  notes: "",
  rrule: null,
  created_at: "",
  updated_at: "",
  ...over,
});
const timed = (day: string, from: string, to: string, over: Partial<CalEvent> = {}) => ev({ starts_at: toTimestamp(day, from), ends_at: toTimestamp(day, to), ...over });

describe("repeat rules", () => {
  it("round-trips the supported subset", () => {
    const r = parseRule("FREQ=WEEKLY;INTERVAL=2;BYDAY=WE,MO;UNTIL=20270630")!;
    expect(r).toEqual({ freq: "WEEKLY", interval: 2, byday: ["WE", "MO"], count: null, until: "2027-06-30" });
    expect(formatRule(r)).toBe("FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE;UNTIL=20270630");
  });
  it("refuses what it doesn't understand", () => {
    expect(parseRule("FREQ=HOURLY")).toBeNull();
    expect(parseRule("FREQ=DAILY;BYMONTH=3")).toBeNull();
    expect(parseRule("INTERVAL=2")).toBeNull();
  });
  it("describes rules in plain words", () => {
    expect(ruleLabel(null)).toBe("Does not repeat");
    expect(ruleLabel(rule({}))).toBe("Daily");
    expect(ruleLabel(rule({ freq: "WEEKLY", byday: ["MO", "TU", "WE", "TH", "FR"] }))).toBe("Every weekday");
    expect(ruleLabel(rule({ freq: "WEEKLY", interval: 2, byday: ["WE", "MO"], count: 10 }))).toBe("Every 2 weeks on Mon, Wed · 10 times");
    expect(ruleLabel(rule({ freq: "MONTHLY" }), "2026-12-15")).toBe("Every month on day 15");
  });
});

describe("seriesDays", () => {
  it("daily with an interval and a count", () => {
    expect(seriesDays("2026-12-01", rule({ interval: 2, count: 3 }), "2027-01-01")).toEqual(["2026-12-01", "2026-12-03", "2026-12-05"]);
  });
  it("weekly on chosen days, from the first one on", () => {
    // 2 Dec 2026 is a Wednesday; Monday of that week is before the start.
    expect(seriesDays("2026-12-02", rule({ freq: "WEEKLY", byday: ["MO", "WE", "FR"] }), "2026-12-09")).toEqual(["2026-12-02", "2026-12-04", "2026-12-07", "2026-12-09"]);
  });
  it("every other week", () => {
    expect(seriesDays("2026-12-07", rule({ freq: "WEEKLY", interval: 2 }), "2027-01-10")).toEqual(["2026-12-07", "2026-12-21", "2027-01-04"]);
  });
  it("monthly skips months without that day; yearly keeps 29 Feb to leap years", () => {
    expect(seriesDays("2026-01-31", rule({ freq: "MONTHLY" }), "2026-05-31")).toEqual(["2026-01-31", "2026-03-31", "2026-05-31"]);
    expect(seriesDays("2028-02-29", rule({ freq: "YEARLY" }), "2033-01-01")).toEqual(["2028-02-29", "2032-02-29"]);
  });
  it("stops at UNTIL (inclusive) and at the range end", () => {
    expect(seriesDays("2026-12-01", rule({ until: "2026-12-03" }), "2027-01-01")).toEqual(["2026-12-01", "2026-12-02", "2026-12-03"]);
    expect(seriesDays("2026-12-01", rule({}), "2026-12-02")).toHaveLength(2);
  });
});

describe("expand", () => {
  it("repeats keep their wall-clock time and skip exceptions", () => {
    const standup = timed("2026-12-07", "09:00", "09:15", { id: "s", rrule: "FREQ=WEEKLY;BYDAY=MO,WE,FR" });
    const occ = expand([standup], [{ id: "x", event_id: "s", occurrence_on: "2026-12-09", created_at: "" }], "2026-12-07", "2026-12-13");
    expect(occ.map((o) => o.startDay)).toEqual(["2026-12-07", "2026-12-11"]);
    expect(occ.every((o) => o.start!.getHours() === 9 && o.end!.getMinutes() === 15)).toBe(true);
    expect(occ[0].repeating).toBe(true);
  });
  it("stays at 09:00 across a daylight-saving change (run with TZ=America/New_York or Europe/London)", () => {
    const weekly = timed("2027-03-01", "09:00", "10:00", { rrule: "FREQ=WEEKLY" });
    const occ = expand([weekly], [], "2027-03-01", "2027-04-05");
    expect(occ).toHaveLength(6);
    expect(occ.every((o) => o.start!.getHours() === 9 && o.end!.getHours() === 10)).toBe(true);
  });
  it("includes multi-day events that started before the range", () => {
    const trip = ev({ id: "t", all_day: true, start_on: "2026-12-05", end_on: "2026-12-08" });
    const [o] = expand([trip], [], "2026-12-07", "2026-12-13");
    expect([o.startDay, o.endDay]).toEqual(["2026-12-05", "2026-12-08"]);
  });
  it("an event ending at midnight doesn't spill into the next day", () => {
    const late = ev({ starts_at: toTimestamp("2026-12-07", "22:00"), ends_at: toTimestamp("2026-12-08", "00:00") });
    expect(expand([late], [], "2026-12-08", "2026-12-08")).toEqual([]);
  });
  it("sorts all-day events first, then by time", () => {
    const occ = expand([timed("2026-12-07", "15:00", "16:00", { id: "b", title: "B" }), ev({ id: "a", title: "A", all_day: true, start_on: "2026-12-07", end_on: "2026-12-07" }), timed("2026-12-07", "09:00", "10:00", { id: "c", title: "C" })], [], "2026-12-07", "2026-12-07");
    expect(occ.map((o) => o.event.title)).toEqual(["A", "C", "B"]);
  });
});

describe("layoutDay", () => {
  it("puts overlapping events side by side, and lone ones full width", () => {
    const events = [
      timed("2026-12-07", "09:00", "10:00", { id: "a" }),
      timed("2026-12-07", "09:30", "11:00", { id: "b" }),
      timed("2026-12-07", "10:00", "10:30", { id: "c" }), // fits under a
      timed("2026-12-07", "14:00", "15:00", { id: "d" }),
    ];
    const placed = layoutDay(expand(events, [], "2026-12-07", "2026-12-07"), "2026-12-07");
    const by = Object.fromEntries(placed.map((p) => [p.occ.event.id, p]));
    expect([by.a.col, by.b.col, by.c.col]).toEqual([0, 1, 0]);
    expect([by.a.cols, by.b.cols, by.c.cols, by.d.cols]).toEqual([2, 2, 2, 1]);
    expect(by.a.top).toBe(540);
    expect(by.a.height).toBe(60);
  });
  it("clips overnight events to the day", () => {
    const night = ev({ starts_at: toTimestamp("2026-12-07", "23:00"), ends_at: toTimestamp("2026-12-08", "02:00") });
    const [p] = layoutDay(expand([night], [], "2026-12-08", "2026-12-08"), "2026-12-08");
    expect([p.top, p.height]).toEqual([0, 120]);
  });
});

describe("monthGrid", () => {
  it("is six Monday-first weeks covering the month", () => {
    const g = monthGrid("2026-12-11");
    expect(g).toHaveLength(6);
    expect(g[0][0]).toBe("2026-11-30");
    expect(g.flat()).toContain("2026-12-31");
  });
});

describe("nextUp", () => {
  const D = "2026-12-16";
  const day = [
    timed(D, "09:00", "09:30", { id: "a", title: "Standup" }),
    timed(D, "14:00", "15:00", { id: "b", title: "Design review" }),
    ev({ id: "c", title: "Holiday", all_day: true, start_on: D, end_on: "2026-12-17" }),
  ];
  const occ = expand(day, [], D, D);
  const at = (t: string) => new Date(toTimestamp(D, t));
  it("says what's on now and until when", () => {
    expect(nextUp(occ, at("09:10"))).toEqual({ line: "Now: Standup, until 09:30.", state: "now" });
  });
  it("counts down the last hour", () => {
    expect(nextUp(occ, at("13:35"))).toEqual({ line: "Design review in 25 min.", state: "soon" });
  });
  it("says how long you're free", () => {
    expect(nextUp(occ, at("10:00"))).toEqual({ line: "Free until 14:00, then Design review.", state: "free" });
  });
  it("says when the day's done, and nothing for only all-day events", () => {
    expect(nextUp(occ, at("16:00"))?.state).toBe("done");
    expect(nextUp(expand([day[2]], [], D, D), at("10:00"))).toBeNull();
  });
  it("mentions overlapping events", () => {
    const both = expand([...day, timed(D, "09:00", "10:00", { id: "d", title: "Call" })], [], D, D);
    expect(nextUp(both, at("09:15"))?.line).toBe("Now: Standup (and 1 more), until 09:30.");
  });
});
