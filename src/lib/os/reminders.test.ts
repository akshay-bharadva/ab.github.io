import { describe, expect, it } from "vitest";
import { describeSchedule, deviceLabel, nextFire, whenLabel } from "./reminders";

describe("describeSchedule", () => {
  const r = (days: number[], once_at: string | null = null) => ({ time: "08:00", days, once_at, tz: "Asia/Kolkata" });
  it("names common day sets", () => {
    expect(describeSchedule(r([1, 2, 3, 4, 5, 6, 7]))).toBe("Every day at 08:00");
    expect(describeSchedule(r([5, 4, 3, 2, 1]))).toBe("Weekdays at 08:00");
    expect(describeSchedule(r([6, 7]))).toBe("Weekends at 08:00");
    expect(describeSchedule(r([1, 3]))).toBe("Mon, Wed at 08:00");
  });
  it("shows a one-off in its own time zone", () => {
    expect(describeSchedule(r([], "2026-12-15T03:45:00Z"))).toBe("Once, Tue 15 Dec at 09:15");
  });
});

describe("whenLabel", () => {
  const now = Date.parse("2026-12-14T10:00:00Z"); // Mon, London
  const tz = "Europe/London";
  it("is relative for the coming week", () => {
    expect(whenLabel(Date.parse("2026-12-14T21:00:00Z"), now, tz)).toBe("Today 21:00");
    expect(whenLabel(Date.parse("2026-12-15T08:00:00Z"), now, tz)).toBe("Tomorrow 08:00");
    expect(whenLabel(Date.parse("2026-12-17T08:00:00Z"), now, tz)).toBe("Thu 08:00");
    expect(whenLabel(Date.parse("2026-12-24T08:00:00Z"), now, tz)).toBe("24 Dec 08:00");
  });
  it("agrees with the server's schedule", () => {
    const next = nextFire({ time: "08:00", days: [1, 2, 3, 4, 5], once_at: null, tz, enabled: true, last_sent_at: null, created_at: "2026-01-01T00:00:00Z" }, now);
    expect(whenLabel(next!, now, tz)).toBe("Tomorrow 08:00");
  });
});

describe("deviceLabel", () => {
  it("tells devices apart", () => {
    expect(deviceLabel("Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1")).toBe("iPad · Safari");
    expect(deviceLabel("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 Edg/131.0")).toBe("Windows · Edge");
    expect(deviceLabel("Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36")).toBe("Android · Chrome");
  });
});
