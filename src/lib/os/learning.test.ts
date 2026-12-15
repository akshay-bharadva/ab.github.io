import { describe, expect, it } from "vitest";
import { dueQueue, minutesThisWeek, nextLabel, retention, schedule, sessionWrap, shortInterval, type Topic } from "./learning";

const TODAY = "2026-12-14";
let n = 0;
const topic = (over: Partial<Topic> = {}): Topic => ({
  id: `t${++n}`,
  subject_id: "s",
  title: "Topic",
  notes_md: "",
  status: "learning",
  confidence: null,
  due_on: TODAY,
  interval_days: 0,
  ease: "2.50",
  reps: 0,
  lapses: 0,
  created_at: `2026-12-0${n % 9}T00:00:00Z`,
  updated_at: "",
  archived_at: null,
  ...over,
});

describe("schedule", () => {
  it("first reviews: 1 day for good, 4 for easy", () => {
    expect(schedule(topic(), 2, TODAY)).toMatchObject({ interval_days: 1, due_on: "2026-12-15", reps: 1, ease: 2.5 });
    expect(schedule(topic(), 3, TODAY)).toMatchObject({ interval_days: 4, ease: 2.65 });
  });
  it("Good grows 1 → 6 → × ease", () => {
    let t = topic();
    const seen: number[] = [];
    let day = TODAY;
    for (let i = 0; i < 4; i++) {
      const s = schedule(t, 2, day);
      seen.push(s.interval_days);
      day = s.due_on;
      t = { ...t, ...s, ease: String(s.ease) };
    }
    expect(seen).toEqual([1, 6, 15, 38]);
  });
  it("Again starts over, lowers ease and counts a lapse", () => {
    const t = topic({ reps: 3, interval_days: 15, due_on: TODAY, ease: "2.5" });
    expect(schedule(t, 0, TODAY)).toEqual({ due_on: "2026-12-15", interval_days: 1, ease: 2.3, reps: 0, lapses: 1 });
  });
  it("Hard grows a little and lowers ease, never below 1.3", () => {
    const t = topic({ reps: 3, interval_days: 10, ease: "1.35" });
    expect(schedule(t, 1, TODAY)).toMatchObject({ interval_days: 12, ease: 1.3 });
  });
  it("reviewing early counts only the days waited", () => {
    // Due in 4 days of a 10-day interval: 6 days waited.
    const t = topic({ reps: 3, interval_days: 10, due_on: "2026-12-18" });
    expect(schedule(t, 2, TODAY).interval_days).toBe(15);
  });
  it("never schedules more than a year out", () => {
    expect(schedule(topic({ reps: 9, interval_days: 300, ease: "5" }), 3, TODAY).interval_days).toBe(365);
  });
  it("labels intervals briefly", () => {
    expect([1, 6, 21, 120, 365].map(shortInterval)).toEqual(["1d", "6d", "3w", "4mo", "1y"]);
  });
});

describe("queue and labels", () => {
  const overdue = topic({ due_on: "2026-12-10" });
  const lapsed = topic({ due_on: TODAY, lapses: 3 });
  const fresh = topic({ due_on: TODAY });
  const later = topic({ due_on: "2026-12-20" });
  const paused = topic({ due_on: "2026-12-01", status: "paused" });
  it("is what's due, most overdue first, then most forgotten", () => {
    expect(dueQueue([fresh, later, paused, lapsed, overdue], TODAY).map((t) => t.id)).toEqual([overdue.id, lapsed.id, fresh.id]);
  });
  it("says when it's next", () => {
    expect(nextLabel(overdue, TODAY)).toBe("Due 4 days ago");
    expect(nextLabel(fresh, TODAY)).toBe("Due today");
    expect(nextLabel(later, TODAY)).toBe("In 6 days");
    expect(nextLabel(paused, TODAY)).toBe("Paused");
  });
});

describe("stats", () => {
  it("adds up this week's minutes", () => {
    const s = (studied_on: string, minutes: number) => ({ id: "", topic_id: "", studied_on, minutes, note: "", created_at: "", updated_at: "" });
    expect(minutesThisWeek([s(TODAY, 30), s("2026-12-08", 20), s("2026-12-07", 99)], TODAY)).toBe(50);
  });
  it("measures retention over 30 days", () => {
    const now = Date.parse("2026-12-14T12:00:00Z");
    const r = (grade: number, daysAgo: number) => ({ id: "", topic_id: "", grade, interval_days: 1, created_at: "", reviewed_at: new Date(now - daysAgo * 86_400_000).toISOString() });
    expect(retention([r(2, 1), r(0, 2), r(3, 3), r(2, 4), r(0, 40)], now)).toBe(0.75);
    expect(retention([], now)).toBeNull();
  });
});

describe("the end of a review session", () => {
  it("says what was remembered and whether the day is clear", () => {
    expect(sessionWrap([2, 3, 2], 0, { current: 1, best: 1 })).toEqual({ title: "All 3 remembered", lines: ["They come back when they’re due, a little further apart each time.", "Nothing else is due today."], clear: true });
    const w = sessionWrap([0, 2], 4, { current: 1, best: 5 });
    expect(w.title).toBe("Reviewed 2 topics");
    expect(w.lines).toEqual(["1 to see again tomorrow. The rest come back when they’re due.", "4 more due today, whenever you’re ready."]);
    expect(w.clear).toBe(false);
  });
  it("counts the run of review days, and a new longest", () => {
    expect(sessionWrap([2], 0, { current: 4, best: 9 }).lines.at(-1)).toBe("4 days of reviews in a row.");
    expect(sessionWrap([2], 0, { current: 6, best: 6 }).lines.at(-1)).toBe("6 days of reviews in a row, your longest yet.");
    expect(sessionWrap([2], 0, { current: 1, best: 6 }).lines).not.toContain(expect.stringMatching(/in a row/));
  });
});
