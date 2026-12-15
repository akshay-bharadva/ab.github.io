import { describe, expect, it } from "vitest";
import { change, referrerHost, shouldCount, siteReport, viewPath, type SiteView } from "./analytics";

describe("viewPath", () => {
  it("normalises to a lower-case path with a trailing slash", () => {
    expect(viewPath("/Blog/Hello")).toBe("/blog/hello/");
    expect(viewPath("/")).toBe("/");
    expect(viewPath("/repo/work/x/", "/repo")).toBe("/work/x/");
    expect(viewPath("/repo", "/repo")).toBe("/");
  });
  it("skips the admin, error pages and odd paths", () => {
    expect(viewPath("/admin/tasks/")).toBeNull();
    expect(viewPath("/admin")).toBeNull();
    expect(viewPath("/404/")).toBeNull();
    expect(viewPath("/a/../b/")).toBeNull();
    expect(viewPath("/caf%C3%A9/")).toBeNull();
    expect(viewPath("/%E0%A4%A/")).toBeNull();
    expect(viewPath(`/${"a".repeat(250)}/`)).toBeNull();
  });
  it("keeps admin-like names that aren't the admin", () => {
    expect(viewPath("/administration/")).toBe("/administration/");
  });
});

describe("referrerHost", () => {
  it("keeps only the host name of other sites", () => {
    expect(referrerHost("https://www.google.com/search?q=me", "me.github.io")).toBe("google.com");
    expect(referrerHost("https://news.ycombinator.com/item?id=1", "me.github.io")).toBe("news.ycombinator.com");
  });
  it("drops this site, non-web schemes and nonsense", () => {
    expect(referrerHost("https://me.github.io/blog/", "me.github.io")).toBe("");
    expect(referrerHost("android-app://com.slack/", "me.github.io")).toBe("");
    expect(referrerHost("http://localhost:3000/", "me.github.io")).toBe("");
    expect(referrerHost("not a url", "me.github.io")).toBe("");
    expect(referrerHost("", "me.github.io")).toBe("");
  });
});

describe("shouldCount", () => {
  const ua = "Mozilla/5.0 (Macintosh) AppleWebKit/605 Safari/605";
  it("counts ordinary visits", () => expect(shouldCount({ userAgent: ua }, false)).toBe(true));
  it("respects the owner's opt-out, GPC and Do Not Track", () => {
    expect(shouldCount({ userAgent: ua }, true)).toBe(false);
    expect(shouldCount({ userAgent: ua, globalPrivacyControl: true }, false)).toBe(false);
    expect(shouldCount({ userAgent: ua, doNotTrack: "1" }, false)).toBe(false);
  });
  it("skips robots", () => {
    expect(shouldCount({ userAgent: "Googlebot/2.1" }, false)).toBe(false);
    expect(shouldCount({ userAgent: "Mozilla/5.0 HeadlessChrome/120" }, false)).toBe(false);
    expect(shouldCount({ userAgent: ua, webdriver: true }, false)).toBe(false);
  });
});

describe("siteReport", () => {
  const rows: SiteView[] = [
    { day: "2026-12-15", path: "/", referrer: "", views: 5 },
    { day: "2026-12-15", path: "/blog/a/", referrer: "google.com", views: 3 },
    { day: "2026-12-14", path: "/blog/a/", referrer: "", views: 2 },
    { day: "2026-12-13", path: "/blog/b/", referrer: "news.ycombinator.com", views: 9 },
    { day: "2026-12-10", path: "/", referrer: "", views: 4 }, // the week before a 3-day range
    { day: "2026-12-01", path: "/", referrer: "", views: 100 }, // out of both
  ];
  it("adds up the range, day by day with zeros", () => {
    const r = siteReport(rows, "2026-12-15", 3);
    expect(r.total).toBe(19);
    expect(r.days).toEqual([
      { day: "2026-12-13", views: 9 },
      { day: "2026-12-14", views: 2 },
      { day: "2026-12-15", views: 8 },
    ]);
    expect(r.best).toEqual({ day: "2026-12-13", views: 9 });
    expect(siteReport(rows, "2026-12-15", 7).days).toHaveLength(7);
  });
  it("ranks pages, posts and referrers", () => {
    const r = siteReport(rows, "2026-12-15", 3);
    expect(r.pages.map((p) => p.key)).toEqual(["/blog/b/", "/", "/blog/a/"]);
    expect(r.posts).toEqual([
      { key: "/blog/b/", views: 9 },
      { key: "/blog/a/", views: 5 },
    ]);
    expect(r.referrers).toEqual([
      { key: "news.ycombinator.com", views: 9 },
      { key: "google.com", views: 3 },
    ]);
  });
  it("compares with the days just before", () => {
    expect(siteReport(rows, "2026-12-15", 3).previous).toBe(4);
    expect(change(19, 4)).toBe("+375%");
    expect(change(2, 4)).toBe("−50%");
    expect(change(4, 4)).toBe("same as before");
    expect(change(4, 0)).toBe("");
  });
  it("is empty with no data", () => {
    const r = siteReport([], "2026-12-15", 7);
    expect(r.total).toBe(0);
    expect(r.best).toBeNull();
    expect(r.days.every((d) => d.views === 0)).toBe(true);
  });
});
