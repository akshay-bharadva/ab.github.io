// Discover: following feeds, the real fetcher (scripts/fetch-feeds.mts) against the mock, reading and saving; things to try.
import { spawnSync } from "node:child_process";

export async function discoverSuite(ctx) {
  const b = ctx.browser;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const q = (s) => JSON.stringify(s);
  const MOCK = "http://localhost:8787";
  const token = () => b.eval(`JSON.parse(sessionStorage.getItem('admin-auth')).access_token`);
  const api = async (path, init = {}) => {
    const r = await fetch(`${MOCK}/rest/v1/${path}`, {
      ...init,
      headers: { apikey: "x", Authorization: `Bearer ${await token()}`, "Content-Type": "application/json", "Accept-Profile": "os", "Content-Profile": "os", Prefer: "return=representation", ...(init.headers ?? {}) },
    });
    return r.json().catch(() => null);
  };
  const fetcher = (key = "sb_secret_e2e") => spawnSync(process.execPath, ["--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", "scripts/fetch-feeds.mts"], { encoding: "utf8", env: { ...process.env, SUPABASE_URL: MOCK, SUPABASE_SECRET_KEY: key } });
  const open = async (tab = "feeds") => {
    // A fresh query each time: going to the same address with only a new #hash wouldn't reload.
    await b.goto(`${ctx.base}/admin/discover/?v=${Date.now()}#${tab}`, 200);
    await b.waitFor(`location.pathname === '/admin/discover/' && !!document.querySelector('main h1') && !document.querySelector('main .animate-pulse')`, 15000);
    await sleep(250);
  };
  const type = (sel, value) =>
    b.eval(`(() => {
      const el = document.querySelector(${q(sel)});
      if (!el) throw new Error('no field ' + ${q(sel)});
      const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${q(value)});
      el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
    })()`);
  const press = (label, scope = "main, #record-column") =>
    b.eval(`(() => {
      const btn = [...document.querySelectorAll(${q(scope)})].flatMap((el) => [...el.querySelectorAll('button')]).find(x => (x.getAttribute('aria-label') || x.textContent.trim()) === ${q(label)} && !x.disabled);
      if (!btn) throw new Error('no button ' + ${q(label)});
      btn.click();
    })()`);
  const text = (sel) => b.eval(`document.querySelector(${q(sel)})?.innerText ?? ''`);
  const follow = async (url) => {
    const before = await b.eval(`document.querySelectorAll('[data-testid=feeds] [data-feed]').length`);
    await type('input[aria-label="Feed or website address"]', url);
    await b.eval(`document.querySelector('form[aria-label="Follow a feed"]').requestSubmit()`);
    // Wait for it to land (or be refused) before the next one, as a person would.
    await b.waitFor(`document.querySelectorAll('[data-testid=feeds] [data-feed]').length > ${before} || document.querySelector('main').innerText.includes('already follow')`);
  };

  await open();
  ctx.check("discover: starts by inviting a first feed", (await text("main")).includes("Follow something you enjoy"));
  await follow(`${MOCK}/__fixtures/feed.xml`);
  await follow(`${MOCK}/__fixtures/blog/`);
  ctx.check("discover: followed feeds wait for the next fetch", !!(await b.waitFor(`document.querySelectorAll('[data-testid=feeds] [data-feed]').length === 2 && document.querySelector('[data-testid=feeds]').innerText.includes('Waiting')`)));
  await follow(`${MOCK}/__fixtures/feed.xml`);
  ctx.check("discover: a feed can't be followed twice", !!(await b.waitFor(`document.querySelector('main').innerText.includes('already follow')`)));

  // The fetcher: wrong key refused; right key fetches both (the blog page leads to its Atom feed).
  const denied = fetcher("sb_secret_wrong");
  ctx.check("discover: the fetcher needs the secret key", denied.status !== 0 && /401/.test(denied.stderr));
  const run = fetcher();
  ctx.check("discover: the fetcher stores new items", run.status === 0 && /2 feeds/.test(run.stdout) && /3 new of 3/.test(run.stdout) && /1 new of 1/.test(run.stdout), (run.stdout + run.stderr).trim());
  const feeds = await api("feeds");
  const blog = feeds.find((f) => f.title === "Blog");
  ctx.check("discover: a blog's page leads to its feed", blog?.url === `${MOCK}/__fixtures/atom.xml` && blog.site_url === `${MOCK}/__fixtures/blog/`);
  ctx.check("discover: the fetcher logs hosts, never full addresses", !run.stdout.includes("__fixtures"));

  await open();
  await b.waitFor(`document.querySelectorAll('[data-testid=feed-items] [data-entry]').length === 4`);
  const order = await b.eval(`[...document.querySelectorAll('[data-testid=feed-items] [data-entry]')].map(x => x.dataset.entry).join('|')`);
  const listed = await text("[data-testid=feed-items]");
  ctx.check("discover: items arrive newest first, as plain text", order === "Hello from Atom|Note 3|Note 2|Note 1" && listed.includes("Thoughts & things, part 3.") && !listed.includes("alert"), `${order} / ${listed.slice(0, 300)}`);
  ctx.check("discover: links open safely in a new tab", await b.eval(`[...document.querySelectorAll('[data-testid=feed-items] a[href]')].every(a => a.target === '_blank' && a.rel === 'noopener noreferrer')`));

  // Save, save to Library, mark read, mark all read.
  await press("Save", '[data-entry="Note 2"]');
  await press("Save to Library", '[data-entry="Note 3"]');
  await b.waitFor(`!!document.querySelector('[data-entry="Note 3"] [aria-label="In Library"]')`);
  const src = (await api("sources?title=eq.Note%203"))[0];
  ctx.check("discover: Save to Library adds an article to read", src?.kind === "article" && src.status === "want" && src.url === `${MOCK}/notes/3` && src.author === "Slow Notes");
  await press("Mark read", '[data-entry="Note 1"]');
  await b.waitFor(`!document.querySelector('[data-entry="Note 1"]')`);
  // The screen updates at once and saves in the background: wait for the save.
  let readAt = null;
  for (let t = 0; t < 40 && !readAt; t++) {
    readAt = (await api("feed_items")).find((i) => i.title === "Note 1").read_at;
    if (!readAt) await sleep(100);
  }
  ctx.check("discover: read items leave the unread view", readAt !== null);
  await press("Mark all read");
  ctx.check("discover: Mark all read clears the view", !!(await b.waitFor(`document.querySelector('main').innerText.includes('All caught up')`)));
  await b.eval(`document.querySelector('[data-view=saved]').click()`);
  ctx.check("discover: starred items are kept under Saved", !!(await b.waitFor(`[...document.querySelectorAll('[data-testid=feed-items] [data-entry]')].map(x => x.dataset.entry).join('|') === 'Note 2'`)));

  // A refetch adds only what's new and keeps what you read.
  await fetch(`${MOCK}/__control/feed`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ items: 4 }) });
  const again = fetcher();
  ctx.check("discover: a refetch adds only new items", again.status === 0 && /1 new of 4/.test(again.stdout), again.stdout.trim());
  await open();
  ctx.check("discover: …and keeps what you've read", !!(await b.waitFor(`[...document.querySelectorAll('[data-testid=feed-items] [data-entry]')].map(x => x.dataset.entry).join('|') === 'Note 4'`)));

  // Unfollow: its items go; the Library entry stays.
  await press("Rename or unfollow");
  await press("Unfollow Slow Notes");
  await press("Unfollow", "[data-testid=feeds]");
  await b.waitFor(`!document.querySelector('[data-feed="Slow Notes"]')`);
  ctx.check("discover: unfollowing removes its items but not Library entries", (await api("feed_items")).length === 1 && (await api(`sources?id=eq.${src.id}`)).length === 1);

  // ── Things to try ──
  await open("try");
  ctx.check("discover: things to try start empty", (await text("main")).includes("Nothing on the list yet"));
  for (const [title, kind, where] of [
    ["Ramen place", "food", "Rue Sainte-Anne"],
    ["Bouldering", "hobby", ""],
  ]) {
    await type('input[aria-label="Something to try"]', title);
    await type('select[aria-label="Kind"]', kind);
    await type('input[aria-label="Where"]', where);
    await b.eval(`document.querySelector('form[aria-label="Add something to try"]').requestSubmit()`);
    await b.waitFor(`!!document.querySelector('[data-testid=try-want] [data-try=${q(title)}]')`);
  }
  await type('select[aria-label="Show kind"]', "hobby");
  ctx.check("discover: the list filters by kind", !!(await b.waitFor(`!document.querySelector('[data-try="Ramen place"]') && !!document.querySelector('[data-try="Bouldering"]')`)));
  await press("Pick one for me");
  ctx.check("discover: Pick one suggests something of that kind", !!(await b.waitFor(`document.querySelector('[data-testid=picked]')?.innerText.includes('Bouldering')`)));
  await press("Did it", "[data-testid=picked]");
  await b.waitFor(`!!document.querySelector('[data-testid=try-done] [data-try="Bouldering"]')`);
  const done = (await api("try_list?title=eq.Bouldering"))[0];
  ctx.check("discover: done things move to Tried, with the day", done.status === "done" && /^\d{4}-\d{2}-\d{2}$/.test(done.done_on));
  await press("Save as a memory", '[data-try="Bouldering"]');
  await b.waitFor(`!!document.querySelector('[data-try="Bouldering"] a[href="/admin/mind/memories/"]')`);
  const mem = (await api("memories?title=eq.Bouldering"))[0];
  ctx.check("discover: a tried thing can become a Memory", !!mem && (await api("try_list?title=eq.Bouldering"))[0].memory_id === mem.id && mem.day === done.done_on);
  await press("Not done yet: Bouldering");
  ctx.check("discover: …and can go back on the list", !!(await b.waitFor(`!!document.querySelector('[data-testid=try-want] [data-try="Bouldering"]')`)) && (await api("try_list?title=eq.Bouldering"))[0].done_on === null);
}
