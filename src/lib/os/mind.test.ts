import { describe, expect, it } from "vitest";
import { cleanUntangle, contactHref, defusionSteps, folpStats, lowStretch, moodPixels, moodSummary, needsFollowUp, PATTERNS, phaseAt, shift, wrapUp, type Checkin } from "./mind";

const ci = (day: string, mood: number, feelings: string[] = []): Checkin => ({ id: day, day, mood, energy: null, feelings, note: "", created_at: "", updated_at: "" });

describe("defusionSteps", () => {
  it("holds the thought further away each step", () => {
    expect(defusionSteps("I'm going to fail.")).toEqual(["I'm going to fail.", "I’m having the thought that I'm going to fail.", "I notice I’m having the thought that I'm going to fail."]);
  });
  it("reads naturally whatever the thought starts with", () => {
    expect(defusionSteps("Everyone thinks I'm boring")[1]).toBe("I’m having the thought that everyone thinks I'm boring.");
    expect(defusionSteps("that  nobody   cares!!")[2]).toBe("I notice I’m having the thought that nobody cares.");
    expect(defusionSteps("Sam is angry with me")[1]).toBe("I’m having the thought that Sam is angry with me.");
    expect(defusionSteps("   ")).toEqual([]);
  });
});

describe("moodPixels", () => {
  it("lays out whole weeks, Monday first, ending this week", () => {
    const grid = moodPixels([ci("2026-12-14", 4), ci("2026-12-08", 2)], "2026-12-16", 2); // Wed
    expect(grid.map((w) => w[0].day)).toEqual(["2026-12-07", "2026-12-14"]);
    expect(grid[1][0]).toEqual({ day: "2026-12-14", mood: 4, future: false });
    expect(grid[0][1].mood).toBe(2);
    expect(grid[1][3].future).toBe(true);
  });
});

describe("lowStretch", () => {
  const days = (n: number, mood: number) => Array.from({ length: n }, (_, i) => ci(`2026-12-${String(14 - i).padStart(2, "0")}`, mood));
  it("needs enough check-ins, mostly low", () => {
    expect(lowStretch(days(6, 1), "2026-12-14")).toBe(false);
    expect(lowStretch(days(8, 2), "2026-12-14")).toBe(true);
    expect(lowStretch([...days(7, 2).slice(0, 5), ci("2026-12-08", 4), ci("2026-12-07", 3), ci("2026-12-06", 4)], "2026-12-14")).toBe(false);
  });
  it("ignores check-ins older than two weeks", () => {
    expect(lowStretch(days(10, 1).map((c) => ({ ...c, day: c.day.replace("2026-12", "2026-11") })), "2026-12-14")).toBe(false);
  });
});

describe("moodSummary", () => {
  it("averages mood and finds common feelings", () => {
    const s = moodSummary([ci("2026-12-14", 4, ["calm", "tired"]), ci("2026-12-15", 3, ["tired"]), ci("2026-12-01", 1, ["sad"])], "2026-12-14", "2026-12-20");
    expect(s).toEqual({ count: 2, average: 3.5, feelings: ["tired", "calm"] });
    expect(moodSummary([], "2026-12-14", "2026-12-20").average).toBeNull();
  });
});

describe("cleanUntangle", () => {
  it("keeps known fields and traps, trimmed and bounded", () => {
    const d = cleanUntangle({ situation: "  Meeting  ", traps: ["mind-reading", "made-up", "mind-reading"], balanced: "x".repeat(5000), evil: "x" } as never);
    expect(d.situation).toBe("Meeting");
    expect(d.traps).toEqual(["mind-reading"]);
    expect(d.balanced.length).toBe(1000);
    expect(Object.keys(d).sort()).toEqual(["balanced", "evidenceAgainst", "evidenceFor", "feeling", "situation", "traps"]);
  });
  it("shift compares before and after", () => {
    expect(shift({ before: 80, after: 45 })).toBe(-35);
    expect(shift({ before: 80, after: null })).toBeNull();
  });
});

describe("fear of losing someone", () => {
  const now = Date.parse("2026-12-30T12:00:00Z");
  it("asks for a follow-up after two weeks", () => {
    expect(needsFollowUp({ kind: "folp", data: {}, created_at: "2026-12-10T12:00:00Z" }, now)).toBe(true);
    expect(needsFollowUp({ kind: "folp", data: {}, created_at: "2026-12-20T12:00:00Z" }, now)).toBe(false);
    expect(needsFollowUp({ kind: "folp", data: { outcome: "didnt" }, created_at: "2026-12-01T12:00:00Z" }, now)).toBe(false);
  });
  it("counts how often a fear came true", () => {
    const e = (outcome?: string) => ({ kind: "folp" as const, data: outcome ? { outcome } : {} });
    expect(folpStats([e("didnt"), e("didnt"), e("happened"), e("unsure"), e()])).toEqual({ checked: 3, happened: 1 });
  });
});

describe("phaseAt", () => {
  const box = PATTERNS.box.phases;
  it("walks the phases and repeats", () => {
    expect(phaseAt(box, 0)).toMatchObject({ kind: "in", size: 0, secondsLeft: 4, cycle: 0 });
    expect(phaseAt(box, 2000)).toMatchObject({ kind: "in", size: 0.5, secondsLeft: 2 });
    expect(phaseAt(box, 5000)).toMatchObject({ kind: "hold", size: 1, index: 1 });
    expect(phaseAt(box, 9000)).toMatchObject({ kind: "out", size: 0.75 });
    expect(phaseAt(box, 13000)).toMatchObject({ kind: "rest", size: 0 });
    expect(phaseAt(box, 16000)).toMatchObject({ kind: "in", cycle: 1 });
  });
  it("slow breathing is about six breaths a minute", () => {
    expect(phaseAt(PATTERNS.slow.phases, 60_000).cycle).toBe(6);
  });
});

describe("contactHref", () => {
  it("links phones, email and https only", () => {
    expect(contactHref("+44 (0) 7700 900123")).toBe("tel:+4407700900123");
    expect(contactHref("988")).toBe("tel:988");
    expect(contactHref("https://findahelpline.com/")).toBe("https://findahelpline.com/");
    expect(contactHref("javascript:alert(1)")).toBeNull();
    expect(contactHref("http://example.com")).toBeNull();
    expect(contactHref("Text HOME to 85258")).toBeNull();
    expect(contactHref("sam@example.com")).toBe("mailto:sam@example.com");
    expect(contactHref("sam@example.com?bcc=x@y.z")).toBeNull();
  });
});

describe("wrapping up a tool", () => {
  it("speaks to how much it eased", () => {
    expect(wrapUp({ before: 80, after: 40 }, []).title).toBe("That has much less grip now.");
    expect(wrapUp({ before: 60, after: 50 }, []).title).toBe("A little more room than before.");
    expect(wrapUp({ before: 50, after: 50 }, []).title).toBe("You stayed with it, and that counts.");
    expect(wrapUp({ before: 40, after: 60 }, []).body).toMatch(/^Some thoughts take a few rounds/);
  });
  it("counts practice and the average ease", () => {
    expect(wrapUp({ before: 80, after: 40 }, []).practice).toBe("Your first time with this tool.");
    expect(wrapUp({ before: 80, after: 60 }, [{ before: 70, after: 30 }, { before: 50, after: 50 }]).practice).toBe("Your third time. On average it eases by 20 points.");
    expect(wrapUp({ before: 50, after: 60 }, [{ before: 50, after: 50 }]).practice).toBe("Your second time.");
    expect(wrapUp({ before: 50, after: 40 }, Array.from({ length: 11 }, () => ({ before: null, after: null }))).practice).toBe("Your 12th time. On average it eases by 10 points.");
    const many = (n: number) => wrapUp({ before: 50, after: 50 }, Array.from({ length: n - 1 }, () => ({ before: 50, after: 50 }))).practice;
    expect([many(21), many(22), many(23), many(111), many(104)]).toEqual(["Your 21st time.", "Your 22nd time.", "Your 23rd time.", "Your 111th time.", "Your 104th time."]);
  });
});
