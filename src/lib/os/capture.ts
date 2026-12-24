// The capture box: one line of whatever is on your mind, turned into the right
// kind of thing. It guesses, shows the guess, and lets you pick another kind
// before saving. Pure and deterministic (now is passed in), so it's easy to test.
import type { Priority } from "./db";
import { isoDay, parseQuickAdd } from "./quick-add";

export type CaptureKind = "task" | "event" | "expense" | "income" | "habit" | "worry" | "good" | "journal" | "note";

type Named = { id: string; name: string; archived_at?: string | null };
export type CaptureContext = {
  projects?: Named[];
  accounts?: (Named & { sort_order?: number })[];
  categories?: (Named & { kind: "income" | "expense" })[];
  habits?: (Named & { target: number; unit: string })[];
  calendars?: (Named & { sort_order?: number; visible?: boolean })[];
  /** The account you used most recently, the default for money. */
  recentAccountId?: string | null;
};

export type Draft =
  | { kind: "task"; title: string; due_on: string | null; due_time: string | null; priority: Priority; tags: string[]; project_id: string | null; project: string | null }
  | { kind: "event"; title: string; day: string; time: string | null; minutes: number; calendar_id: string | null; calendar: string | null }
  | { kind: "expense" | "income"; amount: number; payee: string; date: string; account_id: string | null; account: string | null; category_id: string | null; category: string | null }
  | { kind: "habit"; habit_id: string; habit: string; add: number; unit: string; target: number }
  | { kind: "worry"; text: string }
  | { kind: "good"; text: string; win: boolean }
  | { kind: "journal"; text: string }
  | { kind: "note"; title: string; body: string };

const live = <T extends { archived_at?: string | null }>(xs: T[] | undefined): T[] => (xs ?? []).filter((x) => !x.archived_at);
const words = (s: string): string[] => s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
const clean = (s: string) => s.replace(/\s+/g, " ").trim();
const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

// What you type first to say where it goes. Each wins over any guess.
const PREFIXES: { re: RegExp; kind: CaptureKind }[] = [
  { re: /^(?:task|todo|to do)\s*:\s*/i, kind: "task" },
  { re: /^(?:event|cal)\s*:\s*/i, kind: "event" },
  { re: /^(?:spent|expense)\s*:\s*/i, kind: "expense" },
  { re: /^income\s*:\s*/i, kind: "income" },
  { re: /^worry\s*:\s*/i, kind: "worry" },
  { re: /^(?:good|win|grateful)\s*:\s*/i, kind: "good" },
  { re: /^(?:jot|journal)\s*:\s*/i, kind: "journal" },
  { re: /^(?:note|idea)\s*:\s*/i, kind: "note" },
];

const WORRY = /^(?:i'?m |i am )?(?:worried|worrying|anxious|scared|afraid|nervous)\b|^what if\b|^worry\b/i;
const GOOD = /^(?:grateful|thankful|glad|happy that|proud)\b|^(?:good thing|win)\b|^today i (?:finally )?(?:did|finished|got|managed)\b/i;
const EVENT_WORDS = /\b(?:meet(?:ing)?|lunch|dinner|breakfast|brunch|appointment|appt|interview|class|lecture|party|flight|doctor|dentist|vet|haircut|date|concert|movie|game|call with)\b/i;
const WITH_SOMEONE = /\bwith [A-Z]/;
const MONEY_SIGNED = /(?:^|\s)([+-])?\$\s?(\d{1,7}(?:[.,]\d{1,2})?)(?=\s|$)|(?:^|\s)([+-])?(\d{1,7}(?:[.,]\d{1,2})?)\s?(?:\$|dollars?|bucks|cad)(?=\s|$)/i;
const MONEY_VERB = /^(?:spent|paid|bought|cost)\s+\$?(\d{1,7}(?:[.,]\d{1,2})?)\b|^(?:got paid|earned|received|refund(?:ed)?)\s+\$?(\d{1,7}(?:[.,]\d{1,2})?)\b/i;
const INCOME_WORDS = /\b(?:got paid|paid me|earned|received|income|salary|paycheque|paycheck|refund(?:ed)?|payout)\b/i;
const FILLER = /^(?:(?:spent|paid|bought|cost|got paid|earned|received)\s+)?(?:on|for|at)?\s*/i;
const HABIT_VERBS = new Set(["did", "done", "went", "drank", "had", "finished", "logged", "plus"]);
const STOP = new Set(["the", "and", "for", "one", "new", "thing", "work", "on", "my", "myself", "min", "5"]);

// Common words for a few categories, so "$6 latte" finds "Coffee".
const CATEGORY_HINTS: Record<string, string[]> = {
  coffee: ["coffee", "latte", "tim", "timmies", "hortons", "starbucks", "espresso", "cappuccino", "tea"],
  "eating out": ["lunch", "dinner", "breakfast", "restaurant", "takeout", "pizza", "burger", "sushi", "uber", "doordash", "skip", "food"],
  groceries: ["groceries", "grocery", "walmart", "costco", "nofrills", "loblaws", "freshco", "metro", "sobeys", "food basics"],
  "gas & car": ["gas", "fuel", "petro", "esso", "shell", "car", "parking", "oil", "tire", "tires"],
  cat: ["cat", "litter", "vet", "kibble"],
  subscriptions: ["netflix", "spotify", "subscription", "youtube", "icloud", "prime"],
  rent: ["rent"],
  phone: ["phone"],
  gym: ["gym"],
  insurance: ["insurance"],
  shopping: ["amazon", "clothes", "shoes", "shopping"],
  gifts: ["gift", "gifts", "present"],
  "learning & certificates": ["course", "exam", "book", "books", "udemy", "certificate"],
  "outings & travel": ["movie", "tickets", "train", "bus", "go", "presto", "hotel", "trip"],
  health: ["pharmacy", "medicine", "shoppers", "doctor", "dentist"],
};

function pickCategory(text: string, kind: "income" | "expense", ctx: CaptureContext) {
  const ws = new Set(words(text));
  const cats = live(ctx.categories).filter((c) => c.kind === kind);
  const direct = cats.find((c) => words(c.name).some((w) => w.length >= 3 && ws.has(w)));
  if (direct) return direct;
  return cats.find((c) => (CATEGORY_HINTS[c.name.toLowerCase()] ?? []).some((h) => ws.has(h))) ?? null;
}

/** The account named in the text ("visa", "rbc chequing"), if exactly one fits best. */
function pickAccount(text: string, ctx: CaptureContext): { account: Named | null; used: Set<string> } {
  const ws = new Set(words(text));
  let best: Named | null = null;
  let bestScore = 0;
  let tie = false;
  for (const a of live(ctx.accounts)) {
    const score = words(a.name).filter((w) => w.length >= 3 && ws.has(w)).length;
    if (score > bestScore) [best, bestScore, tie] = [a, score, false];
    else if (score === bestScore && score > 0) tie = true;
  }
  if (best && !tie) return { account: best, used: new Set(words(best.name)) };
  const fallback = live(ctx.accounts).find((a) => a.id === ctx.recentAccountId) ?? [...live(ctx.accounts)].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))[0] ?? null;
  return { account: fallback, used: new Set() };
}

function moneyDraft(text: string, now: Date, ctx: CaptureContext, forceKind?: "expense" | "income"): Draft | null {
  let amount: number | null = null;
  let sign: string | undefined;
  let rest = ` ${text} `;
  const m = MONEY_SIGNED.exec(rest);
  if (m) {
    sign = m[1] ?? m[3];
    amount = Number((m[2] ?? m[4]).replace(",", "."));
    rest = rest.slice(0, m.index) + " " + rest.slice(m.index + m[0].length);
  } else {
    const v = MONEY_VERB.exec(text.trim());
    if (!v) return null;
    amount = Number((v[1] ?? v[2]).replace(",", "."));
    rest = " " + text.trim().replace(/\$?\d{1,7}(?:[.,]\d{1,2})?/, " ") + " ";
  }
  if (!amount || amount <= 0) return null;
  const kind = forceKind ?? (sign === "+" || INCOME_WORDS.test(text) ? "income" : "expense");

  const { account, used } = pickAccount(rest, ctx);
  const category = pickCategory(rest, kind, ctx);
  let payee = clean(rest.replace(/[\p{L}\p{N}]+/gu, (w) => (used.has(w.toLowerCase()) ? "" : w)));
  payee = clean(payee.replace(FILLER, "").replace(/\s(?:on|with|from|using|via)$/i, ""));
  return {
    kind,
    amount,
    payee: cap(payee) || (category?.name ?? (kind === "income" ? "Income" : "Expense")),
    date: isoDay(now),
    account_id: account?.id ?? null,
    account: account?.name ?? null,
    category_id: category?.id ?? null,
    category: category?.name ?? null,
  };
}

function habitDraft(text: string, ctx: CaptureContext): Draft | null {
  const ws = words(text);
  if (ws.length === 0 || ws.length > 6) return null;
  const habit = live(ctx.habits).find((h) => words(h.name).some((w) => w.length >= 3 && !STOP.has(w) && ws.includes(w)));
  if (!habit) return null;
  const nameWords = new Set(words(habit.name));
  const unitWords = new Set(words(habit.unit));
  const num = text.match(/(?:^|\s)\+?(\d{1,4})(?=\s|$)/);
  // Anything left besides the habit, a number, its unit and a verb means it's a plan, not a log.
  const extra = ws.filter((w) => !nameWords.has(w) && !unitWords.has(w) && !HABIT_VERBS.has(w) && !/^\d+$/.test(w) && !["glass", "glasses", "minutes", "mins", "min", "pages", "to", "the", "a", "of", "today"].includes(w));
  if (extra.length > 0) return null;
  return { kind: "habit", habit_id: habit.id, habit: habit.name, add: num ? Math.max(1, Number(num[1])) : 1, unit: habit.unit, target: habit.target };
}

function taskDraft(text: string, now: Date, ctx: CaptureContext): Draft {
  const p = parseQuickAdd(text, now);
  const key = p.project?.toLowerCase().replace(/[\s_-]/g, "");
  const project = key ? live(ctx.projects).find((x) => x.name.toLowerCase().replace(/[\s_-]/g, "").startsWith(key)) ?? null : null;
  return { kind: "task", title: p.title, due_on: p.due_on, due_time: p.due_time, priority: p.priority, tags: p.tags, project_id: project?.id ?? null, project: project?.name ?? null };
}

function eventDraft(text: string, now: Date, ctx: CaptureContext): Draft {
  const p = parseQuickAdd(text, now);
  const ws = new Set(words(text));
  const cals = live(ctx.calendars).sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  const named = cals.find((c) => words(c.name).some((w) => w.length >= 3 && ws.has(w)));
  const cal = named ?? cals.find((c) => c.visible !== false) ?? cals[0] ?? null;
  return { kind: "event", title: p.title, day: p.due_on ?? isoDay(now), time: p.due_time, minutes: 60, calendar_id: cal?.id ?? null, calendar: cal?.name ?? null };
}

function noteDraft(text: string): Draft {
  const t = text.trim();
  const cut = t.length > 80 ? (t.slice(0, 80).lastIndexOf(" ") > 40 ? t.slice(0, 80).lastIndexOf(" ") : 80) : t.length;
  return { kind: "note", title: cap(t.slice(0, cut).trim()), body: t.length > cut ? t : "" };
}

function build(kind: CaptureKind, text: string, now: Date, ctx: CaptureContext): Draft | null {
  switch (kind) {
    case "task": return taskDraft(text, now, ctx);
    case "event": return eventDraft(text, now, ctx);
    case "expense":
    case "income": return moneyDraft(text, now, ctx, kind);
    case "habit": return habitDraft(text, ctx);
    case "worry": return { kind, text: cap(text.trim()) };
    case "good": return { kind, text: cap(text.trim()), win: /^(?:win\b|today i |proud)/i.test(text.trim()) };
    case "journal": return { kind, text: text.trim() };
    case "note": return noteDraft(text);
  }
}

/** The best guess first, then every other kind this line could become. */
export function parseCapture(input: string, now: Date, ctx: CaptureContext = {}): Draft[] {
  let text = clean(input);
  if (!text) return [];
  let first: CaptureKind | null = null;
  for (const p of PREFIXES) {
    if (p.re.test(text)) {
      first = p.kind;
      text = clean(text.replace(p.re, ""));
      break;
    }
  }
  if (!text) return [];

  if (!first) {
    const money = moneyDraft(text, now, ctx);
    const quick = parseQuickAdd(text, now);
    if (money) first = money.kind;
    else if (WORRY.test(text)) first = "worry";
    else if (GOOD.test(text)) first = "good";
    else if (!quick.due_on && habitDraft(text, ctx)) first = "habit";
    else if (quick.due_time && (EVENT_WORDS.test(text) || WITH_SOMEONE.test(text))) first = "event";
    else first = "task";
  }

  const order: CaptureKind[] = [first, "task", "event", "expense", "income", "habit", "journal", "note", "worry", "good"];
  const out: Draft[] = [];
  const seen = new Set<CaptureKind>();
  const quick = parseQuickAdd(text, now);
  for (const kind of order) {
    if (seen.has(kind)) continue;
    seen.add(kind);
    // Only offer an event when there's a day or time to put it on.
    if (kind === "event" && kind !== first && !quick.due_on) continue;
    const d = build(kind, text, now, ctx);
    if (d) out.push(d);
  }
  // A money line offers only the side it guessed, unless you said otherwise.
  return out.filter((d, i) => !(i > 0 && (d.kind === "income" || d.kind === "expense") && out[0].kind !== d.kind && (out[0].kind === "income" || out[0].kind === "expense")));
}

const money = (n: number) => n.toLocaleString("en-CA", { style: "currency", currency: "CAD" });

/** A short label for the chip, and the details it will save. */
export function describeDraft(d: Draft, today: string): { kind: string; detail: string } {
  const dayLabel = (day: string | null, time: string | null) => {
    if (!day) return time ?? "";
    const [y, m, dd] = day.split("-").map(Number);
    const date = new Date(y, m - 1, dd);
    const tomorrow = isoDay(new Date(date.getFullYear(), date.getMonth(), date.getDate() - 1)) === today;
    const name = day === today ? "Today" : tomorrow ? "Tomorrow" : date.toLocaleDateString("en-CA", { weekday: "short", month: "short", day: "numeric" });
    return time ? `${name} ${time}` : name;
  };
  switch (d.kind) {
    case "task": return { kind: "Task", detail: [d.title, dayLabel(d.due_on, d.due_time), d.project && `+${d.project}`, d.priority < 4 && `P${d.priority}`, ...d.tags.map((t) => `#${t}`)].filter(Boolean).join(" · ") };
    case "event": return { kind: "Event", detail: [d.title, dayLabel(d.day, d.time ?? null) + (d.time ? "" : " · all day"), d.calendar].filter(Boolean).join(" · ") };
    case "expense":
    case "income": return { kind: d.kind === "expense" ? "Expense" : "Income", detail: [money(d.amount), d.payee, d.category, d.account].filter(Boolean).join(" · ") };
    case "habit": return { kind: "Habit", detail: `${d.habit} +${d.add}${d.unit ? ` ${d.unit}` : ""}` };
    case "worry": return { kind: "Worry", detail: `Park it for worry time: ${d.text}` };
    case "good": return { kind: d.win ? "Win" : "Good thing", detail: d.text };
    case "journal": return { kind: "Journal", detail: `Add to today’s page: ${d.text}` };
    case "note": return { kind: "Note", detail: d.title };
  }
}
