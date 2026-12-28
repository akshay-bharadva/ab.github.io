import { describe, expect, it } from "vitest";
import type { Note } from "./db";
import { appendGoal, findGoals, formatGoals, goalsNote, nextWeek, parseGoals, setGoalDone } from "./week-goals";

const note = (over: Partial<Note>): Note => ({ id: "n", title: "", body_md: "", folder: "", tags: [], pinned: false, journal_date: null, created_at: "", updated_at: "", archived_at: null, ...over });

describe("week goals", () => {
  it("reads and writes a checklist", () => {
    const body = "Some words first\n- [ ] Finish the Cisco module\n- [x] Gym three times\n* [X] Call home\nnot a goal";
    expect(parseGoals(body)).toEqual([
      { text: "Finish the Cisco module", done: false },
      { text: "Gym three times", done: true },
      { text: "Call home", done: true },
    ]);
    expect(formatGoals([{ text: " One ", done: false }, { text: "", done: false }, { text: "Two\nlines", done: true }])).toBe("- [ ] One\n- [x] Two lines");
  });

  it("ticks one goal and keeps the rest of the note", () => {
    const body = "Notes\n- [ ] A\n- [ ] B";
    expect(setGoalDone(body, 1, true)).toBe("Notes\n- [ ] A\n- [x] B");
    expect(setGoalDone("- [x] A", 0, false)).toBe("- [ ] A");
  });

  it("finds a week's note by its tags, even renamed", () => {
    const made = goalsNote("2026-12-28", [{ text: "A", done: false }]);
    expect(made).toMatchObject({ folder: "Reviews", tags: ["week-goals", "week-2026-12-28"], body_md: "- [ ] A" });
    expect(made.title).toBe("Focus for the week of 28 Dec 2026");
    const notes = [note({ id: "x", tags: ["week-goals", "week-2026-12-21"] }), note({ id: "y", title: "Renamed", tags: ["week-goals", "week-2026-12-28"] }), note({ id: "z", tags: ["week-goals", "week-2026-12-28"], archived_at: "2026-12-01" })];
    expect(findGoals(notes, "2026-12-28")?.id).toBe("y");
    expect(findGoals(notes, "2027-01-04")).toBeUndefined();
  });

  it("plans for the week after the reviewed one", () => {
    expect(nextWeek("2026-12-21")).toBe("2026-12-28");
  });

  it("adds one goal to the end of the checklist", () => {
    expect(appendGoal("- [ ] A\n", "B")).toBe("- [ ] A\n- [ ] B");
    expect(appendGoal("", "One small step\nfor money")).toBe("- [ ] One small step for money");
  });
});
