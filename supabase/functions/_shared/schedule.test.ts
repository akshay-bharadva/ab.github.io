import { describe, expect, it } from "vitest";
import { isDue, lastFire, localParts, nextFire, zonedInstant, type Schedule } from "./schedule";

const iso = (ms: number | null) => (ms === null ? null : new Date(ms).toISOString());
const at = (s: string) => Date.parse(s);
const daily = (time: string, tz: string, over: Partial<Schedule> = {}): Schedule => ({ time, days: [1, 2, 3, 4, 5, 6, 7], once_at: null, tz, enabled: true, last_sent_at: null, created_at: "2026-01-01T00:00:00Z", ...over });

describe("zonedInstant", () => {
  it("places wall-clock times in their zone", () => {
    expect(iso(zonedInstant(2026, 12, 14, 8, 0, "Asia/Kolkata"))).toBe("2026-12-14T02:30:00.000Z");
    expect(iso(zonedInstant(2026, 12, 14, 8, 0, "America/New_York"))).toBe("2026-12-14T13:00:00.000Z");
    expect(iso(zonedInstant(2026, 7, 14, 8, 0, "America/New_York"))).toBe("2026-07-14T12:00:00.000Z");
    expect(iso(zonedInstant(2026, 12, 14, 8, 0, "Pacific/Auckland"))).toBe("2026-12-13T19:00:00.000Z");
  });
  it("moves a time in the skipped spring-forward hour an hour later", () => {
    // New York, 8 Mar 2026: 02:00 → 03:00.
    expect(iso(zonedInstant(2026, 3, 8, 2, 30, "America/New_York"))).toBe("2026-03-08T07:30:00.000Z");
    expect(localParts(zonedInstant(2026, 3, 8, 2, 30, "America/New_York"), "America/New_York")).toMatchObject({ hh: 3, mm: 30 });
  });
});

describe("zonedInstant when clocks go back", () => {
  it("picks the first of a time that happens twice", () => {
    // New York, 1 Nov 2026: 02:00 EDT → 01:00 EST, so 01:30 happens twice.
    expect(iso(zonedInstant(2026, 11, 1, 1, 30, "America/New_York"))).toBe("2026-11-01T05:30:00.000Z");
  });
});

describe("repeating reminders", () => {
  it("next and last fire, by weekday", () => {
    // Weekdays at 08:00 in Kolkata. Mon 14 Dec 2026, 09:00 local.
    const s = daily("08:00", "Asia/Kolkata", { days: [1, 2, 3, 4, 5] });
    const now = at("2026-12-14T03:30:00Z");
    expect(iso(lastFire(s, now))).toBe("2026-12-14T02:30:00.000Z");
    expect(iso(nextFire(s, now))).toBe("2026-12-15T02:30:00.000Z");
    // From Friday evening, next is Monday.
    expect(iso(nextFire(s, at("2026-12-18T15:00:00Z")))).toBe("2026-12-21T02:30:00.000Z");
  });

  it("keeps the same wall-clock time across a DST change", () => {
    const s = daily("08:00", "America/New_York");
    // Sat 7 Mar 2026 09:00 EST → next is Sun 8 Mar 08:00 EDT (12:00Z, not 13:00Z).
    expect(iso(nextFire(s, at("2026-03-07T14:00:00Z")))).toBe("2026-03-08T12:00:00.000Z");
  });

  it("is due once, right after it fires, and not again", () => {
    const s = daily("08:00", "Europe/London");
    const fire = at("2026-12-14T08:00:00Z");
    expect(isDue(s, fire - 60_000)).toBe(false);
    expect(isDue(s, fire)).toBe(true);
    expect(isDue(s, fire + 5 * 60_000)).toBe(true);
    expect(isDue({ ...s, last_sent_at: new Date(fire + 30_000).toISOString() }, fire + 5 * 60_000)).toBe(false);
  });

  it("skips a reminder whose moment passed long ago (scheduler was down)", () => {
    const s = daily("08:00", "Europe/London");
    expect(isDue(s, at("2026-12-14T10:30:00Z"))).toBe(false);
  });

  it("doesn't fire for times before it was created", () => {
    const s = daily("08:00", "Europe/London", { created_at: "2026-12-14T08:20:00Z" });
    expect(isDue(s, at("2026-12-14T08:30:00Z"))).toBe(false);
    expect(isDue(s, at("2026-12-15T08:00:30Z"))).toBe(true);
  });

  it("never fires when off or with no days", () => {
    expect(isDue(daily("08:00", "UTC", { enabled: false }), at("2026-12-14T08:00:00Z"))).toBe(false);
    expect(nextFire(daily("08:00", "UTC", { days: [] }), at("2026-12-14T08:00:00Z"))).toBeNull();
  });
});

describe("one-off reminders", () => {
  const once = (over: Partial<Schedule> = {}) => daily("00:00", "UTC", { days: [], once_at: "2026-12-14T09:15:00Z", ...over });
  it("fires once at its moment", () => {
    expect(isDue(once(), at("2026-12-14T09:14:00Z"))).toBe(false);
    expect(isDue(once(), at("2026-12-14T09:15:20Z"))).toBe(true);
    expect(isDue(once({ last_sent_at: "2026-12-14T09:15:30Z" }), at("2026-12-14T09:16:00Z"))).toBe(false);
    expect(iso(nextFire(once(), at("2026-12-14T09:00:00Z")))).toBe("2026-12-14T09:15:00.000Z");
    expect(nextFire(once({ last_sent_at: "2026-12-14T09:15:30Z" }), at("2026-12-14T09:00:00Z"))).toBeNull();
  });
});
