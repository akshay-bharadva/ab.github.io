// PersonalOS Library, end to end against the mock database. Runs signed in, after the os suite.
export async function librarySuite(ctx) {
  const b = ctx.browser;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const q = (s) => JSON.stringify(s);
  const fill = (selector, value) =>
    b.eval(`(() => {
      const el = document.querySelector(${q(selector)});
      if (!el) throw new Error('no field ' + ${q(selector)});
      const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement : el instanceof HTMLSelectElement ? HTMLSelectElement : HTMLInputElement;
      Object.getOwnPropertyDescriptor(proto.prototype, 'value').set.call(el, ${q(value)});
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
  const click = (label, scope = "document") =>
    b.eval(`(() => {
      const btn = [...${scope}.querySelectorAll('button')].find(x => (x.getAttribute('aria-label') || x.textContent.trim()) === ${q(label)} && !x.disabled);
      if (!btn) throw new Error('no button ' + ${q(label)});
      btn.click();
    })()`);
  const tab = (prefix) => b.eval(`[...document.querySelectorAll('[role=tab]')].find(x => x.textContent.startsWith(${q(prefix)})).click()`);
  const row = (title) => `document.querySelector('[data-source=${q(title).replace(/'/g, "\\'")}]')`;
  const has = (s, ms = 8000) => b.waitFor(`((document.querySelector('main')?.innerText ?? '') + (document.getElementById('record-column')?.innerText ?? '')).includes(${q(s)})`, ms).then(Boolean, () => false);
  const open = async () => {
    await b.goto(`${ctx.base}/admin/library/`, 200);
    await b.waitFor(`location.pathname === '/admin/library/' && !!document.querySelector('[role=tablist]') && !document.querySelector('main .animate-pulse')`, 15000);
    await sleep(250);
  };
  const add = async (title, author, url = "") => {
    await fill("#source-title", title);
    await fill("#source-author", author);
    await fill("#source-url", url);
    await b.eval(`document.querySelector('#source-title').form.requestSubmit()`);
  };
  const T = "Thinking in Systems";

  const anon = await fetch("http://localhost:8787/rest/v1/sources?select=*", { headers: { apikey: "x", "Accept-Profile": "os" } });
  ctx.check("library: the public key can't read it", anon.status === 401, `HTTP ${anon.status}`);

  await open();
  ctx.check("library: an empty shelf says so", (await has("Nothing in progress")) && (await has("Finished in")));

  await add("Bad link", "Nobody", "javascript:alert(1)");
  ctx.check("library: a javascript: link is refused", await has("isn’t a web address"));
  await add(T, "Donella Meadows", "donellameadows.org/systems");
  await b.waitFor(`!!${row(T)}`);
  ctx.check("library: added to Up next, with a safe https link", (await has("donellameadows.org")) && (await b.eval(`[...document.querySelectorAll('[role=tab]')].find(x => x.ariaSelected === 'true').textContent.startsWith('Up next')`)));

  await click("Start", row(T));
  await sleep(300);
  await tab("In progress");
  ctx.check("library: Start moves it to In progress with today's date", Boolean(await b.waitFor(`${row(T)}?.innerText.includes('since')`)));

  // Highlights.
  await b.eval(`${row(T)}.querySelector('button[aria-expanded]').click()`);
  await b.waitFor(`!!document.querySelector('#hl-quote')`);
  await fill("#hl-quote", "Leverage points are places within a complex system where a small shift can produce big changes.");
  await fill("#hl-location", "p. 145");
  await b.eval(`document.querySelector('#hl-quote').form.requestSubmit()`);
  await b.waitFor(`document.querySelectorAll('[data-highlight]').length === 1`);
  await click("Close details");
  await tab("Highlights");
  ctx.check("library: highlights collect in the feed, with where they're from", (await has("Leverage points are places")) && (await has("p. 145")));
  await fill("#library-search", "leverage");
  await tab("In progress");
  ctx.check("library: search finds a source by its highlights", (await b.eval(`!!${row(T)}`)) === true);
  await fill("#library-search", "");

  // Finish, rate, tag.
  await click("Finish", row(T));
  await b.waitFor(`!!document.querySelector('#lib-title')`);
  ctx.check("library: finishing opens it to rate and counts it this year", (await has(`Finished in ${new Date().getFullYear()}: 1 (1 book)`)));
  ctx.check("library: finishing cheers with how long it took and its number this year", Boolean(await b.waitFor(`document.body.innerText.includes('Number 1 this year.') && document.body.innerText.includes('All in one day.')`, 5000)));
  ctx.check("library: the goal ring and pace count it", (await b.eval(`document.querySelector('[data-testid=day-ring]')?.getAttribute('aria-label')`)) === "1 of 12 finished this year" && (await b.eval(`!!document.querySelector('[data-testid=library-pace]')?.textContent.trim()`)));
  await fill("#library-goal", "0");
  await open();
  ctx.check("library: the goal can be turned off, and stays off", (await b.eval(`!document.querySelector('[data-testid=library-pace]') && !document.querySelector('[data-testid=day-ring]') && document.querySelector('#library-goal').value === '0'`)) === true);
  await fill("#library-goal", "6");
  ctx.check("library: a new goal shows at once", (await b.eval(`document.querySelector('[data-testid=day-ring]')?.getAttribute('aria-label')`)) === "1 of 6 finished this year");
  await fill("#library-goal", "12");
  await tab("Finished");
  await b.eval(`${row(T)}.querySelector('button[aria-expanded]').click()`);
  await b.waitFor(`!!document.querySelector('#lib-title')`);
  await click("4 stars");
  await fill("#lib-tags", "#Systems thinking");
  await b.eval(`document.querySelector('#lib-title').form.requestSubmit()`);
  await sleep(400);
  await open();
  await tab("Finished");
  const text = await b.eval(`${row(T)}?.innerText ?? ''`);
  ctx.check("library: rating and tags are saved", (await b.eval(`${row(T)}.querySelector('[aria-label="4 out of 5"]') !== null`)) && text.includes("#systems") && text.includes("#thinking") && text.includes("finished"), text);
  const link = await b.eval(`(() => { ${row(T)}.querySelector('button[aria-expanded]').click(); return new Promise(r => setTimeout(() => { const a = document.querySelector('[data-drawer][aria-label$=details] a[target=_blank]'); r(a ? a.href + '|' + a.rel : ''); }, 300)); })()`);
  ctx.check("library: the link opens safely in a new tab", link === "https://donellameadows.org/systems|noopener noreferrer", link);

  // Delete takes the highlights with it.
  await click("Delete…");
  await click("Delete with 1 highlight");
  await sleep(400);
  await open();
  await tab("Highlights");
  ctx.check("library: deleting removes its highlights too", (await has("No highlights yet")) && !(await b.eval(`!!${row(T)}`)));

  // Leave a populated shelf for --shots.
  await fill("#source-status", "reading");
  await add("The Design of Everyday Things", "Don Norman", "https://example.com/doet");
  await add("Systems design course", "MIT OpenCourseWare", "ocw.mit.edu"); // typed while the first is still saving
  await b.waitFor(`!!${row("Systems design course")} && !!${row("The Design of Everyday Things")}`);
  await fill("#source-status", "want");
  await add("Working in Public", "Nadia Eghbal");
  await b.waitFor(`!!${row("Working in Public")}`);
  await tab("In progress");
  ctx.check("library: quick successive adds all land, on the chosen shelf", (await b.eval(`document.querySelectorAll('[data-source]').length`)) === 2);
}
