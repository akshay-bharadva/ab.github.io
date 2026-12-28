// Saving what the capture box guessed, and taking it back again (Undo).
import type { CaptureContext, Draft } from "./capture";
import { appendJot } from "./daily";
import { deleteRow, insertRow, listAll, listHabitLogs, OsSetupError, setHabitLog, updateRow } from "./db";
import { journalTitle } from "./notes";
import { isoDay } from "./quick-add";
import { addTask, type Ran } from "./task-automation";

const optional = <T>(p: Promise<T>): Promise<T | undefined> => p.catch((e) => (e instanceof OsSetupError ? undefined : Promise.reject(e)));

/** The money account capture used last, remembered in this browser. */
const ACCOUNT_KEY = "capture-account";

export async function loadCaptureContext(): Promise<CaptureContext> {
  const [projects, accounts, categories, habits, calendars] = await Promise.all([
    optional(listAll("projects")),
    optional(listAll("accounts")),
    optional(listAll("categories")),
    optional(listAll("habits")),
    optional(listAll("calendars")),
  ]);
  let recentAccountId: string | null = null;
  try {
    recentAccountId = localStorage.getItem(ACCOUNT_KEY);
  } catch {}
  return { projects, accounts, categories, habits, calendars, recentAccountId };
}

/** `ran`: task rules that ran on a new task; undo takes back what they added too. */
export type Saved = { title: string; href: string; undo: () => Promise<void>; ran?: Ran | null };

const timestamp = (day: string, time: string, plusMin = 0) => {
  const [y, m, d] = day.split("-").map(Number);
  const [h, mi] = time.split(":").map(Number);
  return new Date(y, m - 1, d, h, mi + plusMin).toISOString();
};

export async function saveDraft(d: Draft, now: Date = new Date()): Promise<Saved> {
  const today = isoDay(now);
  switch (d.kind) {
    case "task": {
      const { task: row, ran } = await addTask({ title: d.title, due_on: d.due_on, due_time: d.due_time, priority: d.priority, tags: d.tags, project_id: d.project_id });
      return { title: "Task added", href: "/admin/tasks/", ran, undo: async () => void (await Promise.all([row, ...(ran?.made ?? [])].map((t) => deleteRow("tasks", t.id)))) };
    }
    case "event": {
      let calendarId = d.calendar_id;
      if (!calendarId) calendarId = (await insertRow("calendars", { name: "Personal", color: "blue" })).id;
      const when = d.time
        ? { all_day: false, starts_at: timestamp(d.day, d.time), ends_at: timestamp(d.day, d.time, d.minutes), start_on: null, end_on: null }
        : { all_day: true, start_on: d.day, end_on: d.day, starts_at: null, ends_at: null };
      const row = await insertRow("events", { title: d.title, calendar_id: calendarId, ...when });
      return { title: "Added to your calendar", href: "/admin/calendar/", undo: () => deleteRow("events", row.id) };
    }
    case "expense":
    case "income": {
      if (!d.account_id) throw new Error("Add a money account first (Money → Accounts).");
      const row = await insertRow("transactions", {
        account_id: d.account_id,
        date: d.date,
        amount: (d.kind === "expense" ? -d.amount : d.amount).toFixed(2) as never,
        payee: d.payee.slice(0, 200),
        category_id: d.category_id,
      });
      try {
        localStorage.setItem(ACCOUNT_KEY, d.account_id);
      } catch {}
      return { title: d.kind === "expense" ? "Expense saved" : "Income saved", href: "/admin/money/", undo: () => deleteRow("transactions", row.id) };
    }
    case "habit": {
      const before = (await listHabitLogs(today)).find((l) => l.habit_id === d.habit_id && l.day === today)?.value ?? 0;
      const after = Math.min(100000, before + d.add);
      await setHabitLog(d.habit_id, today, after);
      const done = before < d.target && after >= d.target;
      return {
        title: done ? `${d.habit}: done for today` : `${d.habit}: ${after}${d.target > 1 ? ` of ${d.target}` : ""}${d.unit ? ` ${d.unit}` : ""}`,
        href: "/admin/habits/",
        undo: async () => void (await setHabitLog(d.habit_id, today, before)),
      };
    }
    case "worry": {
      const row = await insertRow("worries", { text: d.text.slice(0, 500) });
      return { title: "Parked for worry time", href: "/admin/mind/worry/", undo: () => deleteRow("worries", row.id) };
    }
    case "good": {
      const row = await insertRow("good_things", { kind: d.win ? "win" : "good", day: today, text: d.text.slice(0, 1000) });
      return { title: d.win ? "Win saved" : "Good thing saved", href: "/admin/mind/good/", undo: () => deleteRow("good_things", row.id) };
    }
    case "journal": {
      const notes = await listAll("notes");
      const page = notes.find((n) => n.journal_date === today) ?? null;
      const body = appendJot(page?.body_md ?? "", now, d.text);
      if (page) {
        const saved = await updateRow("notes", page.id, { body_md: body }, page.updated_at);
        return { title: "Added to today’s page", href: "/admin/notes/", undo: async () => void (await updateRow("notes", page.id, { body_md: page.body_md }, saved.updated_at)) };
      }
      const row = await insertRow("notes", { title: journalTitle(today), journal_date: today, body_md: body });
      return { title: "Started today’s page", href: "/admin/notes/", undo: () => deleteRow("notes", row.id) };
    }
    case "note": {
      const row = await insertRow("notes", { title: d.title, body_md: d.body });
      return { title: "Note saved", href: "/admin/notes/", undo: () => deleteRow("notes", row.id) };
    }
  }
}
