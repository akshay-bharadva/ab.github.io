// Discover's feed reader: parsing RSS 2.0, RSS 1.0 (RDF) and Atom into plain
// text, and finding a feed link in a web page. Used by the fetcher
// (scripts/fetch-feeds.mts) and tested here. No HTML from a feed is ever
// kept: everything becomes plain text, so the admin never renders feed markup.

export type ParsedItem = { guid: string; url: string | null; title: string; author: string; summary: string; published_at: string | null };
export type ParsedFeed = { title: string; site_url: string | null; items: ParsedItem[] };
export type Feed = { id: string; url: string; title: string; site_url: string | null; folder: string; etag: string | null; last_modified: string | null; last_fetched_at: string | null; last_ok_at: string | null; error: string; created_at: string; updated_at: string };
export type FeedItem = { id: string; feed_id: string; guid: string; url: string | null; title: string; author: string; summary: string; published_at: string | null; read_at: string | null; saved_at: string | null; source_id: string | null; created_at: string; updated_at: string };
export type TryKind = "place" | "food" | "experience" | "hobby" | "other";
export type TryItem = { id: string; title: string; kind: TryKind; where_text: string; url: string | null; notes: string; status: "want" | "done"; done_on: string | null; memory_id: string | null; created_at: string; updated_at: string };

export const TRY_KINDS: { value: TryKind; label: string }[] = [
  { value: "place", label: "Place" },
  { value: "food", label: "Food" },
  { value: "experience", label: "Experience" },
  { value: "hobby", label: "Hobby" },
  { value: "other", label: "Other" },
];

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", mdash: "—", ndash: "–", hellip: "…", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", copy: "©", reg: "®", trade: "™", eacute: "é", egrave: "è", aacute: "á", uuml: "ü", ouml: "ö", auml: "ä", szlig: "ß", middot: "·", bull: "•", laquo: "«", raquo: "»" };

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : "";
    }
    return NAMED[e.toLowerCase()] ?? m;
  });
}

const unwrapCdata = (s: string) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1");

/**
 * Plain text from a feed field. Outside CDATA the field is XML text, usually
 * escaped HTML (&lt;p&gt;), so it is XML-decoded once to get the HTML; CDATA
 * already is HTML. Then tags go and HTML entities are decoded.
 */
export function plainText(raw: string, max = Infinity): string {
  const html = raw
    .split(/(<!\[CDATA\[[\s\S]*?\]\]>)/)
    .map((part) => (part.startsWith("<![CDATA[") ? part.slice(9, -3) : decodeEntities(part.replace(/<[^>]*>/g, (t) => ` ${t} `))))
    .join("");
  let s = html
    .replace(/<(script|style|noscript)[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(br|\/p|\/div|\/li|\/h[1-6])\b[^>]*>/gi, " ")
    .replace(/<[^>]*>/g, "");
  s = decodeEntities(s).replace(/\s+/g, " ").trim();
  if (s.length <= max) return s;
  const cut = s.slice(0, max - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), max * 0.6))}…`;
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Inner XML of the first element named one of `names` (prefixes like dc: allowed in the name). */
function tag(xml: string, ...names: string[]): string | null {
  for (const n of names) {
    // (?<!/) skips self-closing tags such as <link href="…"/>.
    const m = xml.match(new RegExp(`<${esc(n)}(?:\\s[^>]*)?(?<!/)>([\\s\\S]*?)</${esc(n)}\\s*>`, "i"));
    if (m) return m[1];
  }
  return null;
}
function attrs(tagText: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of tagText.matchAll(/([a-z_:][\w:.-]*)\s*=\s*("([^"]*)"|'([^']*)')/gi)) out[m[1].toLowerCase()] = decodeEntities(m[3] ?? m[4] ?? "");
  return out;
}

/** An absolute http(s) URL, or null. */
export function safeUrl(raw: string | null | undefined, base?: string): string | null {
  if (!raw) return null;
  try {
    const u = new URL(decodeEntities(unwrapCdata(raw)).trim(), base);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    const s = u.toString();
    return s.length <= 2000 && !/\s/.test(s) ? s : null;
  } catch {
    return null;
  }
}

function date(raw: string | null): string | null {
  if (!raw) return null;
  const t = Date.parse(plainText(raw));
  return Number.isNaN(t) ? null : new Date(t).toISOString();
}

/** A guid doubles as the link only when it is already a full web address. */
const guidUrl = (raw: string | null) => {
  const g = raw === null ? "" : plainText(raw);
  return /^https?:\/\//i.test(g) ? safeUrl(g) : null;
};

/** Atom <link>s: the alternate (or rel-less) one. */
function atomLink(xml: string, base: string): string | null {
  const links = [...xml.matchAll(/<link\b([^>]*?)\/?>/gi)].map((m) => attrs(m[1]));
  const alt = links.find((a) => a.href && (!a.rel || a.rel === "alternate") && (!a.type || a.type.includes("html"))) ?? links.find((a) => a.href && (!a.rel || a.rel === "alternate"));
  return safeUrl(alt?.href, base);
}

/** Parses RSS 2.0, RSS 1.0 or Atom. Null when it isn't a feed (for example an HTML page). */
export function parseFeed(xml: string, feedUrl: string, maxItems = 200): ParsedFeed | null {
  const isAtom = /<feed[\s>]/i.test(xml) && /xmlns\s*=\s*["']http:\/\/www\.w3\.org\/2005\/Atom/i.test(xml);
  const isRss = /<rss[\s>]/i.test(xml) || /<rdf:RDF[\s>]/i.test(xml);
  if (!isAtom && !isRss) return null;
  const blocks = [...xml.matchAll(isAtom ? /<entry\b[^>]*>([\s\S]*?)<\/entry\s*>/gi : /<item\b[^>]*>([\s\S]*?)<\/item\s*>/gi)].map((m) => m[1]);
  const first = xml.search(isAtom ? /<entry\b/i : /<item\b/i);
  const head = first > 0 ? xml.slice(0, first) : xml;
  const channel = isAtom ? head : (tag(head, "channel") ?? head);
  const siteUrl = isAtom ? atomLink(channel, feedUrl) : (safeUrl(tag(channel, "link"), feedUrl) ?? atomLink(channel, feedUrl));

  const items: ParsedItem[] = [];
  const seen = new Set<string>();
  for (const b of blocks.slice(0, maxItems)) {
    const title = plainText(tag(b, "title") ?? "", 500);
    const url = isAtom ? atomLink(b, feedUrl) : (safeUrl(tag(b, "link"), feedUrl) ?? atomLink(b, feedUrl) ?? guidUrl(tag(b, "guid")));
    const published = date(isAtom ? tag(b, "published", "updated") : tag(b, "pubDate", "dc:date", "published", "updated"));
    const id = plainText(tag(b, isAtom ? "id" : "guid") ?? "") || url || `${title}|${published ?? ""}`;
    const guid = id.slice(0, 1000);
    if (!guid || guid === "|" || seen.has(guid)) continue;
    seen.add(guid);
    const author = plainText((isAtom ? tag(tag(b, "author") ?? "", "name") : null) ?? tag(b, "dc:creator", "author") ?? "", 200);
    const summary = plainText(tag(b, "summary", "description", "content:encoded", "content", "media:description") ?? "", 600);
    items.push({ guid, url, title: title || summary.slice(0, 80) || "Untitled", author, summary, published_at: published });
  }
  return { title: plainText(tag(channel, "title") ?? "", 300), site_url: siteUrl, items };
}

/** The feed a web page advertises (<link rel="alternate" type="application/rss+xml">). */
export function findFeedLink(html: string, pageUrl: string): string | null {
  for (const m of html.matchAll(/<link\b([^>]*)>/gi)) {
    const a = attrs(m[1]);
    if ((a.rel ?? "").toLowerCase().split(/\s+/).includes("alternate") && /application\/(rss|atom)\+xml/i.test(a.type ?? "")) {
      const u = safeUrl(a.href, pageUrl);
      if (u) return u;
    }
  }
  return null;
}

/** "3h", "2d", "Mar 4": how long ago an item came out. */
export function ago(iso: string | null, now = Date.now()): string {
  if (!iso) return "";
  const s = Math.max(0, (now - Date.parse(iso)) / 1000);
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))}m`;
  if (s < 86400) return `${Math.round(s / 3600)}h`;
  if (s < 86400 * 7) return `${Math.round(s / 86400)}d`;
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", ...(new Date(iso).getFullYear() !== new Date(now).getFullYear() ? { year: "numeric" } : {}) });
}

/** Newest first; undated items by when they were fetched. */
export const byNewest = (a: Pick<FeedItem, "published_at" | "created_at">, b: Pick<FeedItem, "published_at" | "created_at">) => (b.published_at ?? b.created_at).localeCompare(a.published_at ?? a.created_at);

/** Something to try, picked at random (optionally of one kind). */
export function pick<T extends Pick<TryItem, "status" | "kind">>(list: T[], kind?: TryKind, rnd = Math.random): T | null {
  const want = list.filter((t) => t.status === "want" && (!kind || t.kind === kind));
  return want.length ? want[Math.floor(rnd() * want.length)] : null;
}
