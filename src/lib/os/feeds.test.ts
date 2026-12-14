import { describe, expect, it } from "vitest";
import { ago, byNewest, decodeEntities, findFeedLink, parseFeed, pick, plainText, safeUrl } from "./feeds";

const rss = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
  <title>A &amp; B Weekly</title>
  <atom:link href="https://ab.example/feed.xml" rel="self" type="application/rss+xml"/>
  <link>https://ab.example/</link>
  <image><title>Logo</title><url>https://ab.example/logo.png</url></image>
  <item>
    <title><![CDATA[Slow <em>mornings</em>]]></title>
    <link>/posts/slow</link>
    <guid isPermaLink="false">post-1</guid>
    <pubDate>Mon, 07 Dec 2026 08:30:00 +0100</pubDate>
    <dc:creator>Ana</dc:creator>
    <description>&lt;p&gt;Coffee &amp;amp; quiet.&lt;/p&gt;&lt;script&gt;alert(1)&lt;/script&gt;&lt;img src=x onerror=alert(2)&gt;</description>
  </item>
  <item>
    <title>No guid</title>
    <link>https://ab.example/posts/two</link>
    <description><![CDATA[<p>Line one<br>line&nbsp;two</p>]]></description>
  </item>
  <item>
    <title>Bad link</title>
    <link>javascript:alert(1)</link>
    <guid>post-3</guid>
  </item>
  <item>
    <title>No guid</title>
    <link>https://ab.example/posts/two</link>
  </item>
</channel>
</rss>`;

const atom = `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title type="text">Notes</title>
  <link href="https://notes.example/atom.xml" rel="self"/>
  <link href="https://notes.example/"/>
  <entry>
    <title type="html">Tea &amp;lt;3</title>
    <link rel="replies" href="https://notes.example/tea#comments"/>
    <link rel="alternate" type="text/html" href="https://notes.example/tea"/>
    <id>tag:notes.example,2026:tea</id>
    <published>2026-12-10T09:00:00Z</published>
    <updated>2026-12-11T09:00:00Z</updated>
    <author><name>Bo</name><email>bo@example.com</email></author>
    <summary type="html">&lt;b&gt;Green&lt;/b&gt; is best</summary>
  </entry>
  <entry>
    <title>Updated only</title>
    <link href="https://notes.example/u"/>
    <id>u</id>
    <updated>2026-11-01T00:00:00Z</updated>
    <content type="xhtml"><div xmlns="http://www.w3.org/1999/xhtml">Hello <i>there</i></div></content>
  </entry>
</feed>`;

const rdf = `<?xml version="1.0"?>
<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns="http://purl.org/rss/1.0/" xmlns:dc="http://purl.org/dc/elements/1.1/">
  <channel rdf:about="https://old.example/"><title>Old school</title><link>https://old.example/</link></channel>
  <item rdf:about="https://old.example/1"><title>First</title><link>https://old.example/1</link><dc:date>2026-01-02T03:04:05Z</dc:date></item>
</rdf:RDF>`;

describe("parseFeed", () => {
  it("reads RSS 2.0 into plain text, never markup", () => {
    const f = parseFeed(rss, "https://ab.example/feed.xml")!;
    expect(f.title).toBe("A & B Weekly");
    expect(f.site_url).toBe("https://ab.example/");
    const [a, b, c] = f.items;
    expect(a).toEqual({ guid: "post-1", url: "https://ab.example/posts/slow", title: "Slow mornings", author: "Ana", summary: "Coffee & quiet.", published_at: "2026-12-07T07:30:00.000Z" });
    expect(b.guid).toBe("https://ab.example/posts/two");
    expect(b.summary).toBe("Line one line two");
    expect(c).toMatchObject({ guid: "post-3", url: null });
    expect(f.items).toHaveLength(3); // the repeated item is dropped
    expect(JSON.stringify(f)).not.toMatch(/<|alert|onerror/);
  });
  it("reads Atom: the alternate link, published before updated, author name", () => {
    const f = parseFeed(atom, "https://notes.example/atom.xml")!;
    expect(f.title).toBe("Notes");
    expect(f.site_url).toBe("https://notes.example/");
    expect(f.items[0]).toEqual({ guid: "tag:notes.example,2026:tea", url: "https://notes.example/tea", title: "Tea <3", author: "Bo", summary: "Green is best", published_at: "2026-12-10T09:00:00.000Z" });
    expect(f.items[1]).toMatchObject({ summary: "Hello there", published_at: "2026-11-01T00:00:00.000Z" });
  });
  it("reads RSS 1.0 (RDF)", () => {
    const f = parseFeed(rdf, "https://old.example/rss")!;
    expect(f.title).toBe("Old school");
    expect(f.items).toEqual([{ guid: "https://old.example/1", url: "https://old.example/1", title: "First", author: "", summary: "", published_at: "2026-01-02T03:04:05.000Z" }]);
  });
  it("says a web page is not a feed", () => {
    expect(parseFeed("<!doctype html><html><head><title>Hi</title></head></html>", "https://x.example/")).toBeNull();
  });
  it("caps what it keeps", () => {
    const many = `<rss><channel><title>t</title>${Array.from({ length: 300 }, (_, i) => `<item><guid>${i}</guid><title>${"x".repeat(900)}</title></item>`).join("")}</channel></rss>`;
    const f = parseFeed(many, "https://x.example/")!;
    expect(f.items).toHaveLength(200);
    expect(f.items[0].title.length).toBeLessThanOrEqual(500);
  });
});

describe("helpers", () => {
  it("finds the feed a page advertises", () => {
    const html = `<html><head><link rel="stylesheet" href="/s.css"><link type="application/atom+xml" href="/atom.xml" rel="alternate" title="Feed"></head></html>`;
    expect(findFeedLink(html, "https://blog.example/about/")).toBe("https://blog.example/atom.xml");
    expect(findFeedLink("<html></html>", "https://blog.example/")).toBeNull();
  });
  it("keeps only web links", () => {
    expect(safeUrl("javascript:alert(1)")).toBeNull();
    expect(safeUrl("data:text/html,x")).toBeNull();
    expect(safeUrl("/a?b=1&amp;c=2", "https://x.example/feed")).toBe("https://x.example/a?b=1&c=2");
  });
  it("decodes entities, and drops invalid code points", () => {
    expect(decodeEntities("&#8217;&#x2014;&eacute;&bogus;&#0;&#xD800;")).toBe("’—é&bogus;");
  });
  it("shortens on a word boundary", () => {
    expect(plainText("one two three four five six", 15)).toBe("one two three…");
  });
  it("says how long ago, and sorts newest first", () => {
    const now = Date.parse("2026-12-14T12:00:00Z");
    expect([ago("2026-12-14T11:30:00Z", now), ago("2026-12-14T09:00:00Z", now), ago("2026-12-12T12:00:00Z", now), ago(null, now)]).toEqual(["30m", "3h", "2d", ""]);
    const xs = [{ published_at: null, created_at: "2026-12-13T00:00:00Z" }, { published_at: "2026-12-14T00:00:00Z", created_at: "2026-12-01T00:00:00Z" }];
    expect(xs.sort(byNewest)[0].published_at).toBe("2026-12-14T00:00:00Z");
  });
  it("picks something you still want to try", () => {
    const list = [{ status: "done" as const, kind: "food" as const }, { status: "want" as const, kind: "place" as const }, { status: "want" as const, kind: "food" as const }];
    expect(pick(list, undefined, () => 0)).toBe(list[1]);
    expect(pick(list, "food", () => 0.99)).toBe(list[2]);
    expect(pick(list, "hobby")).toBeNull();
  });
});
