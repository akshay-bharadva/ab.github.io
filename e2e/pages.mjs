// Whole pages are live too: site documents and the post/project lists change
// in the browser without a rebuild, and anything missing, invalid or
// unreachable keeps the built version. Run via e2e/run.mjs.
export async function pagesSuite(ctx) {
  const b = ctx.browser;
  const text = (s) => b.eval(`document.querySelector('main')?.textContent.includes(${JSON.stringify(s)}) ?? false`);
  const waitText = (s, ms = 10000) => b.waitFor(`document.querySelector('main')?.textContent.includes(${JSON.stringify(s)})`, ms).then(Boolean, () => false);
  const fresh = async (url) => {
    await b.goto(`${ctx.base}${url}`, 0);
    await b.eval(`sessionStorage.removeItem('live:down-until')`).catch(() => {});
  };

  // A clean start: no documents in the database, so pages show the repo files.
  for (const key of ["now", "uses", "site"]) await ctx.control("doc", { key, data: null });
  await fresh("/uses/");
  await b.goto(`${ctx.base}/uses/`, 2500);
  ctx.check("pages: built /uses/ shows the repo file", await text("VS Code"));

  // A document saved after the build appears without a rebuild.
  await ctx.control("doc", {
    key: "now",
    data: { intro: "Live intro from the database.", updatedAt: "2026-12-10", updates: [{ date: "2026-12-10", kind: "note", body: "Written after the build." }] },
  });
  await b.goto(`${ctx.base}/now/`, 0);
  ctx.check("pages: /now/ swaps in the database version", await waitText("Live intro from the database."));
  ctx.check("…with its updates", await text("Written after the build."));

  // Client-side navigation reuses what was fetched: Home's "Now" card is live too.
  await b.eval(`document.querySelector('header a[href="/"], header a[aria-label$="home"]').click()`);
  ctx.check("pages: Home shows the live Now card after navigating", await waitText("Live intro from the database."));

  // An invalid document is ignored: the built version stays.
  await ctx.control("doc", { key: "uses", data: [{ category: "Broken", items: [{ name: "Bad link", description: "x", url: "javascript:alert(1)" }] }] });
  await b.goto(`${ctx.base}/uses/`, 2500);
  await new Promise((r) => setTimeout(r, 1500));
  ctx.check("pages: an invalid document keeps the built version", (await text("VS Code")) && !(await text("Bad link")));

  // Lists: a post published after the build is listed on /blog/ and Home.
  await ctx.control("publish", { slug: "listed-later", title: "Listed after the build", body_md: "Hello." });
  await b.goto(`${ctx.base}/blog/`, 0);
  ctx.check("pages: /blog/ lists a post published after the build", await waitText("Listed after the build"));

  // Outage: everything renders the built version.
  await ctx.control("down");
  await fresh("/now/");
  await b.goto(`${ctx.base}/now/`, 4000);
  ctx.check("pages: outage shows the built /now/", (await text("Working as an AI Project Specialist")) && !(await text("Live intro")));
  await ctx.control("up");
  await b.eval(`sessionStorage.removeItem('live:down-until')`);

  for (const key of ["now", "uses"]) await ctx.control("doc", { key, data: null });
}
