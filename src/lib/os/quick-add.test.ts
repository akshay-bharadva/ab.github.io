import { describe, expect, it } from "vitest";
import { parseQuickAdd } from "./quick-add";

// Friday 11 December 2026, mid-afternoon.
const NOW = new Date(2026, 11, 11, 15, 30);
const p = (s: string) => parseQuickAdd(s, NOW);

describe("parseQuickAdd", () => {
  it("keeps plain titles untouched", () => {
    expect(p("Buy milk")).toMatchObject({ title: "Buy milk", due_on: null, due_time: null, priority: 4, tags: [], project: null });
  });

  it("reads the full example", () => {
    expect(p("Call mom tmrw 5pm p1 #family +home")).toMatchObject({
      title: "Call mom",
      due_on: "2026-12-12",
      due_time: "17:00",
      priority: 1,
      tags: ["family"],
      project: "home",
    });
  });

  it.each([
    ["today", "2026-12-11"],
    ["tomorrow", "2026-12-12"],
    ["mon", "2026-12-14"],
    ["fri", "2026-12-18"], // today is Friday: the next one
    ["next week", "2026-12-14"],
    ["in 3 days", "2026-12-14"],
    ["in 2 weeks", "2026-12-25"],
    ["dec 24", "2026-12-24"],
    ["24th december", "2026-12-24"],
    ["jan 5", "2027-01-05"], // already passed this year
    ["2027-03-01", "2027-03-01"],
  ])("date: %s", (word, day) => {
    const r = p(`Do it ${word}`);
    expect(r.due_on).toBe(day);
    expect(r.title).toBe("Do it");
  });

  it.each([
    ["5pm", "17:00"],
    ["5:30pm", "17:30"],
    ["12am", "00:00"],
    ["12pm", "12:00"],
    ["at 9", "09:00"],
    ["17:45", "17:45"],
    ["@8am", "08:00"],
  ])("time: %s", (word, time) => {
    const r = p(`Standup ${word} tomorrow`);
    expect(r.due_time).toBe(time);
    expect(r.due_on).toBe("2026-12-12");
    expect(r.title).toBe("Standup");
  });

  it("a time alone means today", () => {
    expect(p("Gym 6pm")).toMatchObject({ due_on: "2026-12-11", due_time: "18:00", title: "Gym" });
  });

  it("doesn't eat numbers that aren't dates or times", () => {
    expect(p("Read chapter 12 of the book")).toMatchObject({ title: "Read chapter 12 of the book", due_on: null, due_time: null });
    expect(p("Buy 2 bags of rice")).toMatchObject({ title: "Buy 2 bags of rice", due_on: null });
    expect(p("Ship v2 to p95 users")).toMatchObject({ title: "Ship v2 to p95 users", priority: 4 });
  });

  it("rejects impossible dates instead of guessing", () => {
    expect(p("Party feb 31").due_on).toBeNull();
    expect(p("Party 2026-02-30").due_on).toBeNull();
  });

  it("collects several tags, deduplicated and lowercased", () => {
    expect(p("Plan trip #Travel #family #travel").tags).toEqual(["travel", "family"]);
  });

  it("only the first date counts; the rest stays in the title", () => {
    expect(p("Move meeting from mon to tue")).toMatchObject({ due_on: "2026-12-14", title: "Move meeting from to tue" });
  });

  it("falls back to the raw text if everything was a token", () => {
    expect(p("tomorrow").title).toBe("tomorrow");
  });

  it("lists what it found, for the preview", () => {
    expect(p("Pay rent dec 1 p2 #home").found.map((f) => f.kind).sort()).toEqual(["date", "priority", "tag"]);
  });
});
