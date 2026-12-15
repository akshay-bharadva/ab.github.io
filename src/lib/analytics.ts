// Site analytics (docs/ARCHITECTURE.md §11, Analytics). Cookieless: the
// public site sends the page's path and the referring site's host name, and
// the database adds one to a daily counter. Pure helpers, shared by the
// public beacon and the admin's report.

/** Set in this browser to stop counting your own visits ("1"). */
export const IGNORE_KEY = "analytics:ignore";

/** The path to count for a page, or null for pages that aren't counted. */
export function viewPath(pathname: string, basePath = ""): string | null {
  let p = basePath && pathname.startsWith(basePath) ? pathname.slice(basePath.length) || "/" : pathname;
  try {
    p = decodeURIComponent(p);
  } catch {
    return null;
  }
  p = p.toLowerCase();
  if (!p.startsWith("/")) return null;
  if (p !== "/" && !p.endsWith("/")) p += "/";
  if (/^\/admin(\/|$)/.test(p) || /^\/(404|_not-found)\/$/.test(p)) return null;
  if (p.length > 200 || !/^\/[a-z0-9._~/-]*$/.test(p) || p.includes("..")) return null;
  return p;
}

/** The referring site's host name; "" for direct visits and this site's own pages. */
export function referrerHost(referrer: string, ownHost: string): string {
  if (!referrer) return "";
  try {
    const u = new URL(referrer);
    if (u.protocol !== "http:" && u.protocol !== "https:") return "";
    const host = u.hostname.toLowerCase().replace(/^www\./, "");
    if (host === ownHost.toLowerCase().replace(/^www\./, "")) return "";
    return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host) && host.length <= 100 ? host : "";
  } catch {
    return "";
  }
}

type Nav = { webdriver?: boolean; userAgent?: string; doNotTrack?: string | null; globalPrivacyControl?: boolean };

/** Whether to count this visit at all: not for robots, people who asked not to be tracked, or the owner's opt-out. */
export function shouldCount(nav: Nav, ignored: boolean): boolean {
  if (ignored || nav.webdriver) return false;
  if (nav.globalPrivacyControl || nav.doNotTrack === "1") return false;
  return !/bot|crawl|spider|slurp|headless|lighthouse|preview/i.test(nav.userAgent ?? "");
}

// ── The admin report ──────────────────────────────────────────────────────

export type SiteView = { day: string; path: string; referrer: string; views: number };

export type Ranked = { key: string; views: number };

function rank(map: Map<string, number>, limit: number): Ranked[] {
  return [...map]
    .map(([key, views]) => ({ key, views }))
    .sort((a, b) => b.views - a.views || a.key.localeCompare(b.key))
    .slice(0, limit);
}

function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export type SiteReport = {
  total: number;
  /** The same number of days just before, for comparison. */
  previous: number;
  /** Every day in the range, oldest first, zeros included. */
  days: { day: string; views: number }[];
  best: { day: string; views: number } | null;
  pages: Ranked[];
  posts: Ranked[];
  referrers: Ranked[];
};

/** Views over the `days` days ending on `today` (UTC days, as the database counts them). */
export function siteReport(rows: SiteView[], today: string, days: number): SiteReport {
  const from = addDays(today, -(days - 1));
  const before = addDays(from, -days);
  const perDay = new Map<string, number>();
  const pages = new Map<string, number>();
  const posts = new Map<string, number>();
  const refs = new Map<string, number>();
  let total = 0;
  let previous = 0;
  for (const r of rows) {
    if (r.day >= before && r.day < from) previous += r.views;
    if (r.day < from || r.day > today) continue;
    total += r.views;
    perDay.set(r.day, (perDay.get(r.day) ?? 0) + r.views);
    pages.set(r.path, (pages.get(r.path) ?? 0) + r.views);
    if (/^\/blog\/[^/]+\/$/.test(r.path)) posts.set(r.path, (posts.get(r.path) ?? 0) + r.views);
    if (r.referrer) refs.set(r.referrer, (refs.get(r.referrer) ?? 0) + r.views);
  }
  const series = Array.from({ length: days }, (_, i) => {
    const day = addDays(from, i);
    return { day, views: perDay.get(day) ?? 0 };
  });
  const best = series.reduce<SiteReport["best"]>((b, d) => (d.views > 0 && (!b || d.views > b.views) ? d : b), null);
  return { total, previous, days: series, best, pages: rank(pages, 10), posts: rank(posts, 10), referrers: rank(refs, 10) };
}

/** "+12%" / "−5%" / "" when there's nothing to compare with. */
export function change(now: number, before: number): string {
  if (!before) return "";
  const pct = Math.round(((now - before) / before) * 100);
  return pct === 0 ? "same as before" : `${pct > 0 ? "+" : "−"}${Math.abs(pct)}%`;
}
