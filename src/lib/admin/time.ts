// "3 minutes ago", "yesterday", "Dec 2": short, human times for admin lists.
const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["second", 60],
  ["minute", 60],
  ["hour", 24],
  ["day", 7],
];

export function timeAgo(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return "—";
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return "—";
  let diff = Math.round((then - now) / 1000);
  if (Math.abs(diff) < 45) return "just now";
  const rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  for (const [unit, size] of UNITS) {
    if (Math.abs(diff) < size) return rtf.format(diff, unit);
    diff = Math.round(diff / size);
  }
  const d = new Date(then);
  const sameYear = d.getFullYear() === new Date(now).getFullYear();
  return d.toLocaleDateString("en", { month: "short", day: "numeric", ...(sameYear ? {} : { year: "numeric" }) });
}

/** Whole days since `iso` (0 if in the future or missing → Infinity). */
export function daysSince(iso: string | null | undefined, now = Date.now()): number {
  if (!iso) return Infinity;
  return Math.max(0, Math.floor((now - Date.parse(iso)) / 86_400_000));
}
