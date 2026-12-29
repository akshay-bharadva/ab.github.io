import { todayIso } from "./dates";

/**
 * Tables whose "day" column defaults to the database's date, which is UTC.
 * West of UTC that's already tomorrow in the evening (east of it, still
 * yesterday in the morning), so a topic added at 8 pm in New York would be
 * due "tomorrow". Inserts fill the column with the user's own day instead,
 * unless the screen chose a date itself.
 */
export const LOCAL_DAY_COLUMN = {
  topics: "due_on",
  study_sessions: "studied_on",
  good_things: "day",
  treat_logs: "day",
  memories: "day",
  future_letters: "written_on",
  interactions: "day",
  boundary_logs: "day",
  urges: "started_on",
  life_ratings: "day",
} as const satisfies Record<string, string>;

export function withLocalDay<T extends object>(table: string, row: T, now = new Date()): T {
  const col = (LOCAL_DAY_COLUMN as Record<string, string>)[table];
  if (!col || (row as Record<string, unknown>)[col] != null) return row;
  return { ...row, [col]: todayIso(now) };
}
