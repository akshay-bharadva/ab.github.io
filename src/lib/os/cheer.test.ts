import { describe, expect, it } from "vitest";
import { allDoneCheer, dayProgress, dayRun, streakCheer } from "./cheer";

describe("cheers", () => {
  it("celebrates milestones as they're reached", () => {
    expect(streakCheer("Read", { current: 6, best: 6 }, { current: 7 })).toEqual({ title: "7 days of Read in a row", body: "A whole week." });
    expect(streakCheer("Read", { current: 2, best: 2 }, { current: 3 })?.title).toBe("3 days of Read in a row");
    expect(streakCheer("Gym", { current: 3, best: 5 }, { current: 4 }, "week")?.body).toBe("About a month.");
  });
  it("celebrates a new best, once there's a best worth beating", () => {
    expect(streakCheer("Read", { current: 9, best: 9 }, { current: 10 })).toEqual({ title: "New best: 10 days of Read", body: "Your longest run so far was 9." });
    expect(streakCheer("Read", { current: 1, best: 1 }, { current: 2 })).toBeNull();
  });
  it("stays quiet when nothing grew, or on an ordinary day", () => {
    expect(streakCheer("Read", { current: 7, best: 7 }, { current: 7 })).toBeNull();
    expect(streakCheer("Read", { current: 8, best: 20 }, { current: 9 })).toBeNull();
    expect(streakCheer("Read", { current: 5, best: 9 }, { current: 0 })).toBeNull();
  });
  it("words finishing the day and measures it", () => {
    expect(allDoneCheer(1).title).toBe("Done for today");
    expect(allDoneCheer(4).body).toBe("All 4 habits ticked off. Enjoy the rest of your day.");
    expect([dayProgress(1, 4), dayProgress(0, 0), dayProgress(5, 4)]).toEqual([0.25, 0, 1]);
  });

  it("measures runs of days from any list", () => {
    const days = ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-13", "2026-12-14", "2026-12-14"];
    expect(dayRun(days, "2026-12-15")).toEqual({ current: 2, best: 4 });
    expect(dayRun([...days, "2026-12-15"], "2026-12-15")).toEqual({ current: 3, best: 4 });
    expect(dayRun([], "2026-12-15")).toEqual({ current: 0, best: 0 });
  });
});
