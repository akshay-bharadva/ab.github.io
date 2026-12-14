// Live mode (tiers 2 and 3): edits after the build, posts published after
// the build, unknown slugs, no 404 flash, and an outage. Run via e2e/run.mjs.
export async function liveSuite(ctx) {
  const b = ctx.browser;
  const h1s = () => b.eval(`[...document.querySelectorAll('h1')].filter(h=>h.offsetParent!==null).map(h=>h.textContent).join(' | ')`);
  const notFoundVisible = `[...document.querySelectorAll('h1')].some(h=>h.textContent.includes('doesn’t exist') && h.offsetParent!==null)`;

  // Built page, database unchanged: no swap.
  await b.goto(`${ctx.base}/blog/hello-db/`, 3000);
  ctx.check("built post renders the built version", (await h1s()) === "Hello from the database");
  ctx.check("…and is not replaced when nothing changed", !(await b.eval(`!!document.querySelector('[data-live]')`)));

  // Tier 2: edited after the build.
  await ctx.control("touch", { slug: "hello-db", title: "Edited after the build", body_md: "## Fresh\n\nNew text from the database." });
  await b.goto(`${ctx.base}/blog/hello-db/`, 200);
  const swapped = await b.waitFor(`document.querySelector('[data-live="updated"] h1')?.textContent`, 10000);
  ctx.check("tier 2: edited post swaps in the new version", swapped === "Edited after the build", swapped);
  ctx.check("…including the new body", await b.eval(`document.body.textContent.includes('New text from the database')`));

  // Tier 3: published after the build. Watch for a 404 flash while resolving.
  await ctx.control("publish", { slug: "fresh-post", title: "Published after the build", body_md: "## Hi\n\n```python\nprint('x')\n```" });
  await b.goto(`${ctx.base}/blog/fresh-post/`, 0);
  let flashed = false;
  const t0 = Date.now();
  let resolved = "";
  while (Date.now() - t0 < 12000) {
    const [flash, title] = await b.eval(`[${notFoundVisible}, document.querySelector('article h1')?.textContent ?? '']`).catch(() => [false, ""]);
    if (flash && !(await b.eval(`document.readyState === 'loading'`).catch(() => true))) flashed = true;
    if (title) {
      resolved = title;
      break;
    }
    await new Promise((r) => setTimeout(r, 40));
  }
  ctx.check("tier 3: new post opens at its URL", resolved === "Published after the build", `${Date.now() - t0} ms`);
  ctx.check("…without flashing the 404 text first", !flashed);
  ctx.check("…with highlighted code", await b.eval(`!!document.querySelector('pre.shiki')`));
  ctx.check("…and the page title updated", (await b.eval("document.title")).startsWith("Published after the build"));

  // Unknown slug: falls back to the 404 page.
  await b.goto(`${ctx.base}/blog/not-a-real-post/`, 200);
  ctx.check("unknown slug shows the 404 page", Boolean(await b.waitFor(notFoundVisible, 10000)));
  await b.goto(`${ctx.base}/nothing/here/`, 1500);
  ctx.check("non-content path shows the 404 page immediately", await b.eval(notFoundVisible));

  // Outage: the database hangs (like a paused project).
  await ctx.control("down");
  await b.goto(`${ctx.base}/blog/hello-db/`, 1500);
  ctx.check("outage: built post still renders", (await h1s()).length > 0 && !(await b.eval(notFoundVisible)));
  await b.goto(`${ctx.base}/blog/during-outage/`, 200);
  const tOut = Date.now();
  const gaveUp = await b.waitFor(notFoundVisible, 15000);
  ctx.check("outage: unknown URL gives up and shows 404", Boolean(gaveUp), `${Date.now() - tOut} ms`);
  ctx.check("…and stops asking for a while", await b.eval(`Number(sessionStorage.getItem('live:down-until')) > Date.now()`));
  await b.goto(`${ctx.base}/blog/during-outage-2/`, 0);
  const tFast = Date.now();
  // "Instantly" means without waiting out the outage timeout (seconds); allow for a busy machine.
  ctx.check("…so the next 404 shows instantly", Boolean(await b.waitFor(notFoundVisible, 1500)), `${Date.now() - tFast} ms`);
  await ctx.control("up");

}
