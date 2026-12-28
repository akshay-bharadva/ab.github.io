import { describe, expect, it } from "vitest";
import { AREAS, changes, daysSince, lowest, snapshots, wedgePath, type LifeRating } from "./wheel";

const r = (day: string, area: string, score: number): LifeRating => ({ id: `${day}-${area}`, day, area, score, note: "", created_at: "", updated_at: "" });

describe("life wheel", () => {
  const rows = [r("2026-11-01", "Health", 5), r("2026-11-01", "Money", 6), r("2026-12-27", "Health", 7), r("2026-12-27", "Money", 3), r("2026-12-27", "Fun", 3), r("2026-12-27", "Work", 8)];

  it("groups ratings by day, newest first, with an average", () => {
    const s = snapshots(rows);
    expect(s.map((x) => x.day)).toEqual(["2026-12-27", "2026-11-01"]);
    expect(s[0].scores).toEqual({ Health: 7, Money: 3, Fun: 3, Work: 8 });
    expect(s[0].average).toBe(5.3);
    expect(snapshots([])).toEqual([]);
  });

  it("finds the lowest areas, ties included, in wheel order", () => {
    expect(lowest(snapshots(rows)[0])).toEqual([{ area: "Money", score: 3 }, { area: "Fun", score: 3 }]);
    expect(lowest(undefined)).toEqual([]);
  });

  it("lists big changes since the time before", () => {
    const [now, before] = snapshots(rows);
    expect(changes(now, before)).toEqual([{ area: "Money", from: 6, to: 3 }, { area: "Health", from: 5, to: 7 }]);
    expect(changes(now, undefined)).toEqual([]);
  });

  it("counts days since a rating", () => {
    expect(daysSince("2026-11-27", "2026-12-27")).toBe(30);
  });

  it("draws a wedge from the centre to the score", () => {
    expect(AREAS).toHaveLength(8);
    const d = wedgePath(0, 8, 50, 100, 100, 0);
    // First wedge starts straight up (12 o'clock) and sweeps 45° clockwise.
    expect(d).toBe("M 100 100 L 100.00 50.00 A 50 50 0 0 1 135.36 64.64 Z");
    expect(wedgePath(0, 8, 0, 100, 100)).toBe("");
  });
});
