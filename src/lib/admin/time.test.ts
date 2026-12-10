import { describe, expect, it } from "vitest";
import { daysSince, timeAgo } from "./time";

const now = Date.parse("2026-12-10T12:00:00Z");
const ago = (s: number) => new Date(now - s * 1000).toISOString();

describe("timeAgo", () => {
  it("reads naturally at every scale", () => {
    expect(timeAgo(ago(10), now)).toBe("just now");
    expect(timeAgo(ago(5 * 60), now)).toBe("5 minutes ago");
    expect(timeAgo(ago(3 * 3600), now)).toBe("3 hours ago");
    expect(timeAgo(ago(26 * 3600), now)).toBe("yesterday");
    expect(timeAgo(ago(3 * 86400), now)).toBe("3 days ago");
    expect(timeAgo("2026-11-02T10:00:00Z", now)).toBe("Nov 2");
    expect(timeAgo("2025-11-02T10:00:00Z", now)).toBe("Nov 2, 2025");
  });
  it("handles missing or bad input", () => {
    expect(timeAgo(null, now)).toBe("—");
    expect(timeAgo("nope", now)).toBe("—");
  });
});

describe("daysSince", () => {
  it("counts whole days", () => {
    expect(daysSince(ago(3.5 * 86400), now)).toBe(3);
    expect(daysSince(null, now)).toBe(Infinity);
  });
});
