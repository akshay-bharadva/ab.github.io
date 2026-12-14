// Fetches Discover's feeds and stores new items. Run by the scheduled
// workflow .github/workflows/feeds.yml (browsers can't fetch most feeds).
//
//   SUPABASE_URL=… SUPABASE_SECRET_KEY=… node scripts/fetch-feeds.mts
//
// Node 24 runs this TypeScript directly, and it has no dependencies, so the
// workflow installs nothing: no third-party code runs next to the secret key.
//
// The secret key only reaches three functions (feeds_to_fetch, feed_result,
// feeds_prune), never the tables. Each feed gets a conditional request
// (ETag / Last-Modified), a 20 s timeout and a 5 MB cap. A web page is
// searched for its feed link once.
import { findFeedLink, parseFeed, type ParsedItem } from "../src/lib/os/feeds.ts";

const URL_BASE = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
const KEY = process.env.SUPABASE_SECRET_KEY;
if (!URL_BASE || !KEY) {
  console.error("fetch-feeds: set SUPABASE_URL and SUPABASE_SECRET_KEY.");
  process.exit(1);
}
const MAX_BYTES = 5 * 1024 * 1024;
const UA = "Mozilla/5.0 (compatible; PersonalOS-feeds/1.0; private feed reader)";

async function rpc<T>(fn: string, body: Record<string, unknown> = {}): Promise<T> {
  const r = await fetch(`${URL_BASE}/rest/v1/rpc/${fn}`, {
    method: "POST",
    // New-style secret keys go in the apikey header only (they are not JWTs).
    headers: { apikey: KEY!, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error(`${fn}: HTTP ${r.status} ${(await r.text()).slice(0, 300)}`);
  return (await r.json()) as T;
}

type Due = { id: string; url: string; etag: string | null; last_modified: string | null };
type Got = { status: number; body: string; type: string; etag: string | null; lastModified: string | null; url: string };

async function get(url: string, etag?: string | null, lastModified?: string | null): Promise<Got> {
  const headers: Record<string, string> = { "User-Agent": UA, Accept: "application/rss+xml, application/atom+xml, application/rdf+xml, application/xml;q=0.9, text/xml;q=0.9, text/html;q=0.5, */*;q=0.1" };
  if (etag) headers["If-None-Match"] = etag;
  if (lastModified) headers["If-Modified-Since"] = lastModified;
  const r = await fetch(url, { headers, redirect: "follow", signal: AbortSignal.timeout(20_000) });
  if (!/^https?:/.test(r.url || url)) throw new Error("redirected away from the web");
  if (r.status === 304) return { status: 304, body: "", type: "", etag, lastModified, url: r.url || url } as Got;
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  if (Number(r.headers.get("content-length") ?? 0) > MAX_BYTES) throw new Error("feed is larger than 5 MB");
  // Read it in chunks so a huge or endless response stops at the cap.
  const chunks: Uint8Array[] = [];
  let size = 0;
  if (r.body) {
    const reader = r.body.getReader();
    for (let part = await reader.read(); !part.done; part = await reader.read()) {
      size += part.value.byteLength;
      if (size > MAX_BYTES) {
        await reader.cancel();
        throw new Error("feed is larger than 5 MB");
      }
      chunks.push(part.value);
    }
  }
  const bytes = Buffer.concat(chunks);
  // XML declares its encoding; most feeds are UTF-8.
  const head = bytes.subarray(0, 200).toString("latin1");
  const enc = (r.headers.get("content-type")?.match(/charset=([\w-]+)/i)?.[1] ?? head.match(/encoding=["']([\w-]+)["']/i)?.[1] ?? "utf-8").toLowerCase();
  let body: string;
  try {
    body = new TextDecoder(enc).decode(bytes);
  } catch {
    body = new TextDecoder("utf-8").decode(bytes);
  }
  return { status: r.status, body, type: r.headers.get("content-type") ?? "", etag: r.headers.get("etag"), lastModified: r.headers.get("last-modified"), url: r.url || url };
}

async function one(feed: Due): Promise<string> {
  try {
    let got = await get(feed.url, feed.etag, feed.last_modified);
    if (got.status === 304) {
      await rpc("feed_result", { p_id: feed.id, p_items: [], p_meta: { etag: feed.etag, last_modified: feed.last_modified }, p_error: "" });
      return "not changed";
    }
    let parsed = parseFeed(got.body, got.url);
    let moved: string | null = null;
    if (!parsed) {
      // A web page: follow the feed it advertises, once.
      const link = findFeedLink(got.body, got.url);
      if (!link) throw new Error("no feed found at this address");
      got = await get(link);
      parsed = parseFeed(got.body, got.url);
      if (!parsed) throw new Error("the linked feed couldn't be read");
      moved = got.url;
    }
    const items: ParsedItem[] = parsed.items;
    const added = await rpc<number>("feed_result", {
      p_id: feed.id,
      p_items: items,
      p_meta: { title: parsed.title, site_url: parsed.site_url, etag: got.etag, last_modified: got.lastModified, url: moved },
      p_error: "",
    });
    return `${added} new of ${items.length}`;
  } catch (e) {
    const msg = e instanceof Error ? (e.name === "TimeoutError" ? "timed out after 20 seconds" : e.message) : String(e);
    await rpc("feed_result", { p_id: feed.id, p_items: [], p_meta: {}, p_error: msg }).catch(() => {});
    return `failed: ${msg}`;
  }
}

const feeds = await rpc<Due[]>("feeds_to_fetch");
const queue = [...feeds];
const workers = Array.from({ length: Math.min(4, queue.length) }, async () => {
  for (let f = queue.shift(); f; f = queue.shift()) {
    const result = await one(f);
    // Only the host is logged: full feed URLs can carry private tokens.
    console.log(`${new URL(f.url).host}: ${result}`);
  }
});
await Promise.all(workers);
const pruned = await rpc<number>("feeds_prune");
console.log(`fetch-feeds: ${feeds.length} feed${feeds.length === 1 ? "" : "s"}, ${pruned} old item${pruned === 1 ? "" : "s"} pruned`);
