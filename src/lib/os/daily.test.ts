import { describe, expect, it } from "vitest";
import { appendJot, moments, rhythm, rhythmLine, shownUp } from "./daily";

const T = "2026-12-15";
const stamp = (day: string, h = 12) => new Date(`${day}T${String(h).padStart(2, "0")}:00:00`).toISOString();

describe("showing up", () => {
  it("counts any of the daily things, by local day", () => {
    const days = shownUp({
      checkins: [{ day: "2026-12-10", mood: 3 }],
      tasks: [{ completed_at: stamp("2026-12-11") }, { completed_at: null }],
      habitLogs: [{ day: "2026-12-12", value: 1 }, { day: "2026-12-09", value: 0 }],
      notes: [{ journal_date: "2026-12-13", body_md: "Wrote" }, { journal_date: "2026-12-08", body_md: "  " }],
      focus: [{ started_at: stamp("2026-12-14", 9) }],
    });
    expect([...days].sort()).toEqual(["2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13", "2026-12-14"]);
  });

  it("keeps a run alive until today is over", () => {
    const yesterdayRun = rhythm({ checkins: ["2026-12-12", "2026-12-13", "2026-12-14"].map((day) => ({ day, mood: 3 })) }, T);
    expect(yesterdayRun).toMatchObject({ streak: 3, today: false });
    expect(rhythmLine(yesterdayRun)).toBe("3 days in a row. One small thing today keeps it going.");
    const withToday = rhythm({ checkins: ["2026-12-13", "2026-12-14", T].map((day) => ({ day, mood: 3 })) }, T);
    expect(withToday.streak).toBe(3);
    expect(rhythmLine(withToday)).toBe("3 days in a row. Nice rhythm.");
    expect(withToday.week.map((d) => d.on)).toEqual([false, false, false, false, true, true, true]);
  });

  it("never scolds a gap", () => {
    const gap = rhythm({ checkins: [{ day: "2026-12-10", mood: 3 }] }, T);
    expect(gap.streak).toBe(0);
    expect(rhythmLine(gap)).toBe("1 of the last 7 days. Anything you do today counts.");
    expect(rhythmLine(rhythm({}, T))).toBe("Welcome back. Anything you do today counts.");
  });
});

describe("moments", () => {
  const base = { created_at: "", updated_at: "" };
  it("puts what's due today first, then a daily mix", () => {
    const list = moments(
      {
        letters: [{ id: "l1", written_on: "2025-12-15", open_on: "2026-12-14", subject: "Hi", opened_at: null, ...base }],
        memories: [{ id: "m1", day: "2024-12-15", title: "Snow", body: "", photo_ids: ["p1"], ...base }],
        ahead: [
          { id: "a1", title: "Trip", day: "2026-12-20", done_at: null, memory_id: null, ...base },
          { id: "a2", title: "Far", day: "2027-03-01", done_at: null, memory_id: null, ...base },
        ],
        goodThings: [
          { id: "g1", kind: "good", day: "2026-12-01", text: "Sun on the walk", source: "", ...base },
          { id: "g2", kind: "good", day: "2026-12-14", text: "Too fresh", source: "", ...base },
        ],
        selfTalk: [{ id: "s1", harsh: "I'm lazy", kind: "I'm tired, and that's allowed", pinned: false, ...base }],
      },
      T,
    );
    expect(list.slice(0, 3).map((m) => m.kind)).toEqual(["letter", "memory", "ahead"]);
    expect(list.find((m) => m.kind === "memory")).toMatchObject({ yearsAgo: 2, photoId: "p1" });
    expect(list.find((m) => m.kind === "ahead")).toMatchObject({ days: 5 });
    expect(list.map((m) => m.id).sort()).toEqual(["a1", "g1", "l1", "m1", "s1"]);
  });

  it("changes from day to day but not within a day", () => {
    const goodThings = Array.from({ length: 30 }, (_, i) => ({ id: `g${i}`, kind: "good" as const, day: "2026-11-01", text: `Thing ${i}`, source: "", created_at: "", updated_at: "" }));
    const a = moments({ goodThings }, T, 5).map((m) => m.id);
    expect(moments({ goodThings }, T, 5).map((m) => m.id)).toEqual(a);
    expect(moments({ goodThings }, "2026-12-16", 5).map((m) => m.id)).not.toEqual(a);
  });

  it("is empty when there's nothing yet", () => {
    expect(moments({}, T)).toEqual([]);
  });
});

describe("jots", () => {
  const at = new Date(2026, 11, 15, 9, 5);
  it("starts a list, then adds to it", () => {
    expect(appendJot("", at, "Called the bank")).toBe("- 09:05 Called the bank");
    expect(appendJot("- 08:00 Woke up\n", at, "Coffee")).toBe("- 08:00 Woke up\n- 09:05 Coffee");
  });
  it("leaves a gap after other writing, and keeps a jot on one line", () => {
    expect(appendJot("Long thoughts here.", at, "two\nlines")).toBe("Long thoughts here.\n\n- 09:05 two lines");
  });
});
