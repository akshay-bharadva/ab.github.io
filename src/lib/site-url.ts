/** Base path GitHub Pages serves the site from ("" for a user site, "/repo" for a project site). */
export const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

/** Absolute origin + base path, for RSS, sitemap and Open Graph. Set by the deploy workflow. */
export const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/$/, "");

/** For raw <a>/<img> that next/link does not prefix. */
export function withBase(path: string): string {
  return path.startsWith("/") ? `${basePath}${path}` : path;
}

export function absoluteUrl(path: string): string {
  const url = new URL(siteUrl);
  const prefix = url.pathname.replace(/\/$/, "");
  return `${url.origin}${prefix}${path.startsWith("/") ? path : `/${path}`}`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2024-03" → "Mar 2024", "2024-03-09" → "Mar 9, 2024". Pure string work: no timezone surprises. */
export function formatDate(iso: string): string {
  const [y, m, d] = iso.split("-");
  const month = MONTHS[Number(m) - 1];
  return d ? `${month} ${Number(d)}, ${y}` : `${month} ${y}`;
}

export function formatRange(start: string, end?: string): string {
  return `${formatDate(start)} – ${end ? formatDate(end) : "Present"}`;
}
