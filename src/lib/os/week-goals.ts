// A week's focus: three to five goals you pick in the weekly review and see on
// Today all week. Kept as a small checklist note (in Notes → Reviews), so it
// syncs, exports and stays editable like any other note.
import { addDaysIso } from "./dates";
import type { Note } from "./db";
import { REVIEW_FOLDER } from "./weekly";

export type Goal = { text: string; done: boolean };
export const MAX_GOALS = 5;
const TAG = "week-goals";
export const weekTag = (monday: string) => `week-${monday}`;

export const goalsTitle = (monday: string) => `Focus for the week of ${new Date(`${monday}T00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}`;

/** The note holding that week's goals, found by its tags so a rename doesn't lose it. */
export const findGoals = (notes: Note[], monday: string) => notes.find((n) => !n.archived_at && n.tags.includes(TAG) && n.tags.includes(weekTag(monday)));

/** The checklist lines of a note: "- [ ] text" or "- [x] text". */
export function parseGoals(body: string): Goal[] {
  const out: Goal[] = [];
  for (const line of body.split("\n")) {
    const m = /^\s*[-*]\s+\[( |x|X)\]\s+(.+?)\s*$/.exec(line);
    if (m) out.push({ text: m[2], done: m[1] !== " " });
  }
  return out;
}

export function formatGoals(goals: Goal[]): string {
  return goals
    .map((g) => ({ ...g, text: g.text.replace(/\s*\n\s*/g, " ").trim() }))
    .filter((g) => g.text)
    .map((g) => `- [${g.done ? "x" : " "}] ${g.text}`)
    .join("\n");
}

/** Ticks one goal in an existing body, keeping anything else you wrote in the note. */
export function setGoalDone(body: string, index: number, done: boolean): string {
  let i = -1;
  return body
    .split("\n")
    .map((line) => {
      if (!/^\s*[-*]\s+\[( |x|X)\]\s+/.test(line)) return line;
      i++;
      return i === index ? line.replace(/\[( |x|X)\]/, done ? "[x]" : "[ ]") : line;
    })
    .join("\n");
}

export const goalsNote = (monday: string, goals: Goal[]) => ({ title: goalsTitle(monday), folder: REVIEW_FOLDER, tags: [TAG, weekTag(monday)], body_md: formatGoals(goals) });

/** The week a review on `monday`'s week plans for: the one after it. */
export const nextWeek = (monday: string) => addDaysIso(monday, 7);

/** A body with one more goal at the end of its checklist (for "make it a goal"). */
export function appendGoal(body: string, text: string): string {
  const line = `- [ ] ${text.replace(/\s*\n\s*/g, " ").trim()}`;
  const trimmed = body.replace(/\s+$/, "");
  return trimmed ? `${trimmed}\n${line}` : line;
}
