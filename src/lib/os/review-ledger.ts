// The weekly review's "By area" table, as data: one row per module that is
// set up, in a fixed order. A module set up but idle this week is a quiet row
// (one plain line), never a missing one and never a big zero.
import { duration } from "./focus";
import { MOODS } from "./mind";
import { formatMoney } from "./money";
import type { WeekReview } from "./weekly";

export type WheelSummary = { average: number; ago: number; lowest: { area: string; score: number }[] };

export type LedgerRow = {
  key: string;
  name: string;
  href: string;
  testid: string;
  /** This week, short: "4 done", "None". */
  now: string;
  /** The same measure last week, or "—" when there's nothing to compare. */
  before: string;
  details: string[];
  /** Colours "This week": a negative net, or every goal met. */
  tone?: "ok" | "bad";
  /** A muted prompt under the details. */
  hint?: string;
  /** Something to act on, shown in the warning colour. */
  alert?: string;
  link?: { label: string; href: string };
  quiet: boolean;
};

const NONE = "None";
const DASH = "—";
const n = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

type Week = WeekReview;
const tasksNow = (w: Week) => `${w.tasks!.done.length} done`;
const focusNow = (w: Week) => (w.focus!.minutes ? duration(w.focus!.minutes) : NONE);
const habitTotals = (w: Week) => w.habits!.reduce((t, h) => ({ done: t.done + h.done, goal: t.goal + h.goal }), { done: 0, goal: 0 });
const habitsNow = (w: Week) => {
  const t = habitTotals(w);
  return `${t.done} of ${t.goal}`;
};
const learningNow = (w: Week) => (w.learning!.reviews ? n(w.learning!.reviews, "review") : NONE);
const libraryNow = (w: Week) => {
  const l = w.library!;
  return l.finished.length ? `${l.finished.length} finished` : l.started.length ? `${l.started.length} started` : NONE;
};
const mindNow = (w: Week) => {
  const m = w.mind!;
  if (m.average !== null) return MOODS[Math.round(m.average) - 1]?.label ?? NONE;
  return m.good ? n(m.good, "good thing") : NONE;
};
const net = (w: Week, currency: string) => {
  const m = w.money?.find((x) => x.currency === currency);
  return m ? formatMoney(m.income - m.spending, currency, { signed: true }) : DASH;
};

/** Last week's value of the same measure, or "—" when last week didn't have the module. */
const was = (prev: Week, has: unknown, value: (w: Week) => string) => (has ? value(prev) : DASH);

export function ledgerRows(week: Week, prev: Week, opts: { thisWeek: boolean; wheel?: WheelSummary | null }): LedgerRow[] {
  const rows: LedgerRow[] = [];
  const add = (r: Omit<LedgerRow, "href" | "testid"> & { href: string; testid?: string }) => rows.push({ ...r, testid: r.testid ?? `review-${r.key}` });

  if (week.tasks) {
    const t = week.tasks;
    const shown = t.done.slice(0, 8).map((x) => x.title);
    if (t.done.length > 8) shown.push(`and ${t.done.length - 8} more`);
    const carried = t.carried.slice(0, 5).map((x) => x.title);
    add({
      key: "tasks",
      name: "Tasks",
      href: "/admin/tasks/",
      now: tasksNow(week),
      before: was(prev, prev.tasks, tasksNow),
      details: t.done.length ? [...shown, `${t.added} added`] : [t.added ? `${t.added} added, none finished yet` : "Nothing finished or added"],
      alert: opts.thisWeek && t.carried.length ? `${t.carried.length} still open and due: ${carried.join(", ")}${t.carried.length > 5 ? "…" : ""}` : undefined,
      // None finished is quiet even if some were added: never a big zero.
      quiet: t.done.length === 0,
    });
  }
  if (week.focus) {
    const f = week.focus;
    add({ key: "focus", name: "Focus", href: "/admin/focus/", now: focusNow(week), before: was(prev, prev.focus, focusNow), details: [f.sessions ? n(f.sessions, "session") : "No sessions"], quiet: f.minutes === 0 });
  }
  if (week.habits && week.habits.length > 0) {
    add({
      key: "habits",
      name: "Habits",
      href: "/admin/habits/",
      now: habitsNow(week),
      before: was(prev, prev.habits?.length, habitsNow),
      details: week.habits.map((h) => `${h.habit.name} ${h.done}/${h.goal}`),
      tone: week.habits.every((h) => h.goal > 0 && h.done >= h.goal) ? "ok" : undefined,
      quiet: habitTotals(week).done === 0,
    });
  }
  if (week.learning) {
    const l = week.learning;
    add({
      key: "learning",
      name: "Learning",
      href: "/admin/learning/",
      now: learningNow(week),
      before: was(prev, prev.learning, learningNow),
      details: [...(l.remembered !== null ? [`${Math.round(l.remembered * 100)}% remembered`] : []), l.minutes ? `${duration(l.minutes)} of study logged` : "No study time logged"],
      quiet: l.reviews === 0 && l.minutes === 0,
    });
  }
  if (week.money) {
    const m = week.money;
    add({
      key: "money",
      name: "Money",
      href: "/admin/money/",
      now: m.length ? net(week, m[0].currency) : NONE,
      tone: m.length && m[0].income - m[0].spending < 0 ? "bad" : undefined,
      before: m.length ? net(prev, m[0].currency) : was(prev, prev.money?.length, (p) => net(p, p.money![0].currency)),
      details: m.length
        ? [...m.map((x) => `${x.currency} in ${formatMoney(x.income, x.currency)}, out ${formatMoney(x.spending, x.currency)}`), "Transfers between your own accounts aren’t counted."]
        : ["No money in or out."],
      quiet: m.length === 0,
    });
  }
  if (week.library) {
    const l = week.library;
    const items = [...l.finished.map((s) => `Finished ${s.title}`), ...l.started.map((s) => `Started ${s.title}`)];
    add({ key: "library", name: "Library", href: "/admin/library/", now: libraryNow(week), before: was(prev, prev.library, libraryNow), details: items.length ? items : ["Nothing started or finished."], quiet: items.length === 0 });
  }
  if (week.mind) {
    const m = week.mind;
    add({
      key: "mind",
      name: "Mind",
      href: "/admin/mind/",
      now: mindNow(week),
      before: was(prev, prev.mind, mindNow),
      details: [
        m.checkins ? n(m.checkins, "check-in") : "No check-ins",
        ...(m.feelings.length ? [`Often felt: ${m.feelings.join(", ")}`] : []),
        ...(m.good ? [`${n(m.good, "good thing")} noticed`] : []),
        ...(m.lettingGo ? [`${m.lettingGo} ${m.lettingGo === 1 ? "worry" : "worries"} let go`] : []),
        ...m.wins.map((x) => `Win: ${x.text}`),
      ],
      quiet: m.checkins === 0 && m.good === 0 && m.wins.length === 0,
    });
  }
  if (week.identities && week.identities.length > 0) {
    const ids = week.identities;
    const onTrack = ids.filter((i) => i.habit && i.habit.goal > 0 && i.habit.done >= i.habit.goal).length;
    add({
      key: "identities",
      name: "Who you want to be",
      href: "/admin/mind/values/",
      now: `${onTrack} of ${ids.length} on track`,
      before: DASH,
      details: ids.map((i) => `I’m someone who ${i.identity.statement}${i.habit ? ` · ${i.habit.name} ${i.habit.done}/${i.habit.goal}` : ""}`),
      tone: onTrack === ids.length ? "ok" : undefined,
      hint: "Did this week look like the person you want to be? A line under Anything else is enough.",
      quiet: onTrack === 0,
    });
  }
  if (opts.wheel !== undefined) {
    const w = opts.wheel;
    const href = "/admin/mind/wheel/";
    add({
      key: "wheel",
      name: "Life wheel",
      href,
      now: w ? String(w.average) : "Not rated",
      before: DASH,
      details: w
        ? [...(w.lowest.length ? [`Lowest: ${w.lowest.map((l) => `${l.area} (${l.score})`).join(", ")}`] : []), w.ago === 0 ? "Rated today" : `Rated ${n(w.ago, "day")} ago`]
        : ["See where a small step would help most."],
      link: !w ? { label: "Rate the areas of your life", href } : w.ago >= 28 ? { label: "Rate it again", href } : undefined,
      quiet: w === null,
    });
  }
  return rows;
}
