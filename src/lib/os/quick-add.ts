// Quick-add for tasks: "Call mom tmrw 5pm p1 #family +home".
// Pure and deterministic (today is passed in), so it's easy to test.
import type { Priority } from "./db";

export type Parsed = {
  title: string;
  due_on: string | null;
  due_time: string | null;
  priority: Priority;
  tags: string[];
  /** The name after "+", matched to a project by the caller. */
  project: string | null;
  /** What was recognised, for the preview chips. */
  found: { kind: "date" | "time" | "priority" | "tag" | "project"; text: string }[];
};

const pad = (n: number) => String(n).padStart(2, "0");
export const isoDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

const WEEKDAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const WD = "(sun(?:day)?|mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:rs(?:day)?)?|fri(?:day)?|sat(?:urday)?)";
const MON = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";

/** Next date with that month/day, this year unless it has passed. */
function nextMonthDay(today: Date, month: number, day: number): Date | null {
  let d = new Date(today.getFullYear(), month, day);
  if (d.getMonth() !== month) return null; // e.g. Feb 31
  if (d < today) d = new Date(today.getFullYear() + 1, month, day);
  return d;
}

type Rule = { kind: Parsed["found"][number]["kind"]; re: RegExp; apply: (m: RegExpExecArray, out: Parsed, today: Date) => boolean };

const RULES: Rule[] = [
  { kind: "priority", re: /(?:^|\s)(?:p|!)([1-4])(?=\s|$)/i, apply: (m, o) => ((o.priority = Number(m[1]) as Priority), true) },
  { kind: "date", re: /(?:^|\s)(\d{4})-(\d{2})-(\d{2})(?=\s|$)/, apply: (m, o) => {
      const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
      if (d.getMonth() !== Number(m[2]) - 1) return false;
      o.due_on = isoDay(d);
      return true;
    } },
  { kind: "date", re: /(?:^|\s)(?:today|tod|tonight)(?=\s|$)/i, apply: (_, o, t) => ((o.due_on = isoDay(t)), true) },
  { kind: "date", re: /(?:^|\s)(?:tomorrow|tmrw|tmr|tom)(?=\s|$)/i, apply: (_, o, t) => ((o.due_on = isoDay(addDays(t, 1))), true) },
  { kind: "date", re: /(?:^|\s)next week(?=\s|$)/i, apply: (_, o, t) => ((o.due_on = isoDay(addDays(t, ((8 - t.getDay()) % 7) || 7))), true) },
  { kind: "date", re: /(?:^|\s)in (\d{1,3}) (day|days|week|weeks)(?=\s|$)/i, apply: (m, o, t) => ((o.due_on = isoDay(addDays(t, Number(m[1]) * (m[2].startsWith("week") ? 7 : 1)))), true) },
  { kind: "date", re: new RegExp(`(?:^|\\s)(?:next |on )?${WD}(?=\\s|$)`, "i"), apply: (m, o, t) => {
      const want = WEEKDAYS.indexOf(m[1].slice(0, 3).toLowerCase());
      o.due_on = isoDay(addDays(t, ((want - t.getDay() + 7) % 7) || 7)); // strictly after today
      return true;
    } },
  { kind: "date", re: new RegExp(`(?:^|\\s)${MON} (\\d{1,2})(?:st|nd|rd|th)?(?=\\s|$)`, "i"), apply: (m, o, t) => {
      const d = nextMonthDay(t, MONTHS.indexOf(m[1].slice(0, 3).toLowerCase()), Number(m[2]));
      return d ? ((o.due_on = isoDay(d)), true) : false;
    } },
  { kind: "date", re: new RegExp(`(?:^|\\s)(\\d{1,2})(?:st|nd|rd|th)? ${MON}(?=\\s|$)`, "i"), apply: (m, o, t) => {
      const d = nextMonthDay(t, MONTHS.indexOf(m[2].slice(0, 3).toLowerCase()), Number(m[1]));
      return d ? ((o.due_on = isoDay(d)), true) : false;
    } },
  { kind: "time", re: /(?:^|\s)(?:at |@)?(\d{1,2})(?::(\d{2}))?\s?(am|pm)(?=\s|$)/i, apply: (m, o) => {
      let h = Number(m[1]);
      const min = Number(m[2] ?? 0);
      if (h < 1 || h > 12 || min > 59) return false;
      if (m[3].toLowerCase() === "pm" && h !== 12) h += 12;
      if (m[3].toLowerCase() === "am" && h === 12) h = 0;
      o.due_time = `${pad(h)}:${pad(min)}`;
      return true;
    } },
  { kind: "time", re: /(?:^|\s)(?:at |@)?([01]?\d|2[0-3]):([0-5]\d)(?=\s|$)/, apply: (m, o) => ((o.due_time = `${pad(Number(m[1]))}:${m[2]}`), true) },
  { kind: "time", re: /(?:^|\s)(?:at |@)(\d{1,2})(?=\s|$)/i, apply: (m, o) => {
      const h = Number(m[1]);
      return h <= 23 ? ((o.due_time = `${pad(h)}:00`), true) : false;
    } },
  { kind: "project", re: /(?:^|\s)\+([\p{L}\p{N}_-]+)(?=\s|$)/u, apply: (m, o) => ((o.project = m[1]), true) },
];

export function parseQuickAdd(input: string, today: Date = new Date()): Parsed {
  const day = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const out: Parsed = { title: "", due_on: null, due_time: null, priority: 4, tags: [], project: null, found: [] };
  let rest = ` ${input.trim()} `;

  for (const tag of rest.matchAll(/(?:^|\s)#([\p{L}\p{N}_-]+)/gu)) out.tags.push(tag[1].toLowerCase());
  for (const t of out.tags) out.found.push({ kind: "tag", text: `#${t}` });
  rest = rest.replace(/(?:^|\s)#[\p{L}\p{N}_-]+/gu, " ");

  for (const rule of RULES) {
    // One date, one time, one priority, one project: the first match wins.
    if (out.found.some((f) => f.kind === rule.kind)) continue;
    const m = rule.re.exec(rest);
    if (!m || !rule.apply(m, out, day)) continue;
    out.found.push({ kind: rule.kind, text: m[0].trim() });
    rest = rest.slice(0, m.index) + " " + rest.slice(m.index + m[0].length);
  }

  if (out.due_time && !out.due_on) out.due_on = isoDay(day); // "5pm" alone means today
  out.title = rest.replace(/\s+/g, " ").trim() || input.trim();
  out.tags = [...new Set(out.tags)];
  return out;
}
