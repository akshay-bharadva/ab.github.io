// Content editing in the admin and the live contact form, end to end:
// write → validate → preview → publish → visible on the public site without
// a rebuild → edit → conflict → unpublish → delete; projects; inbox.
const CODE = "246810";
const PASSWORD = "correct horse battery";

export async function contentSuite(ctx) {
  const b = ctx.browser;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  // Waits for the field first: on a cold start the editor can still be loading.
  const fill = async (selector, value) => {
    await b.waitFor(`!!document.querySelector(${JSON.stringify(selector)})`, 15000);
    return fillNow(selector, value);
  };
  const fillNow = (selector, value) =>
    b.eval(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) throw new Error('no field ' + ${JSON.stringify(selector)});
      const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement : el instanceof HTMLSelectElement ? HTMLSelectElement : HTMLInputElement;
      Object.getOwnPropertyDescriptor(proto.prototype, 'value').set.call(el, ${JSON.stringify(value)});
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
  const press = (label) =>
    b.eval(`(() => {
      const btn = [...document.querySelectorAll('button, a')].find(x => (x.textContent.trim() || x.getAttribute('aria-label')) === ${JSON.stringify(label)} && !x.disabled);
      if (!btn) throw new Error('no button ' + ${JSON.stringify(label)});
      btn.click();
    })()`);
  const has = (s, ms = 8000) => b.waitFor(`document.body.innerText.includes(${JSON.stringify(s)})`, ms);
  const ready = (p) => b.waitFor(`location.pathname === ${JSON.stringify(p)} && !document.body.innerText.includes('Checking your session') && !document.body.innerText.includes('Loading…')`);
  const token = () => b.eval(`JSON.parse(sessionStorage.getItem('admin-auth')).access_token`);
  const api = (path, init = {}) =>
    fetch(`http://localhost:8787${path}`, { ...init, headers: { apikey: "x", "Content-Type": "application/json", ...(init.headers ?? {}) } });

  // Sign in as the owner with a fresh authenticator.
  await ctx.control("reset-auth");
  await b.goto(`${ctx.base}/admin/login/`, 200);
  await ready("/admin/login/");
  await fill('input[name="email"]', "owner@example.com");
  await fill('input[name="password"]', PASSWORD);
  await press("Continue");
  await b.waitFor(`!!document.querySelector('input[autocomplete="one-time-code"]')`);
  await fill('input[autocomplete="one-time-code"]', CODE);
  await b.eval(`document.querySelector('input[autocomplete="one-time-code"]').form.requestSubmit()`);
  await ready("/admin/");

  // ── Posts list ──
  await b.goto(`${ctx.base}/admin/posts/`, 200);
  await ready("/admin/posts/");
  ctx.check("posts list shows database posts, drafts included", Boolean(await has("Edited after the build")), await b.eval(`document.querySelectorAll('tbody tr').length + ' rows'`));
  // On a cold first load the click can land before React hydrates; retry until the editor opens.
  for (let i = 0; i < 3 && !(await b.eval(`location.pathname === '/admin/posts/edit/'`)); i++) {
    await press("New post");
    await b.waitFor(`location.pathname === '/admin/posts/edit/'`, 4000);
  }
  await ready("/admin/posts/edit/");
  if (!(await b.waitFor(`!!document.querySelector('#f-title')`, 15000))) // the form appears after a skeleton
    console.log("DEBUG editor:", await b.eval(`location.href + ' | ' + document.body.innerText.slice(0, 400) + ' | html ' + document.body.innerHTML.length`), "\nlogs:", b.logs.slice(-8).join("\n"));

  // ── Validation ──
  await fill("#f-title", "Written in the Admin!");
  ctx.check("slug follows the title", (await b.eval(`document.querySelector('#f-slug').value`)) === "written-in-the-admin");
  await press("Publish");
  ctx.check("missing excerpt is flagged on the field", Boolean(await b.waitFor(`document.querySelector('#f-excerpt')?.getAttribute('aria-invalid') === 'true' && document.activeElement?.id === 'f-excerpt'`)));

  // ── Preview, with an injection attempt ──
  await fill("#f-excerpt", "A post written and published from the admin.");
  // HTML in the body keeps the page in the Markdown view, so type it there.
  await b.waitFor(`document.querySelector('[data-editor-view]')?.dataset.editorView === 'page'`, 15000);
  await press("Markdown");
  await b.waitFor(`!!document.querySelector('[data-testid=markdown-source]')`);
  await fill('[data-testid=markdown-source]', '## Section\n\nHello **admin**.\n\n<img src=x onerror="window.__xss=1"><script>window.__xss=2</script>\n\n[click me](javascript:window.__xss=3)\n\n```ts\nconst x = 1;\n```');
  await press("Preview");
  const preview = await b.waitFor(`document.querySelector('[data-testid=preview] .prose strong')?.textContent`);
  ctx.check("preview renders the markdown", preview === "admin");
  ctx.check("…with highlighted code", await b.eval(`!!document.querySelector('[data-testid=preview] pre.shiki')`));
  await sleep(300);
  ctx.check("…and never runs injected scripts or handlers", await b.eval(`window.__xss === undefined && !document.querySelector('[data-testid=preview] [onerror], [data-testid=preview] script, [data-testid=preview] a[href^="javascript"]')`));
  await press("Page");
  ctx.check("a body with HTML stays in the Markdown view", Boolean(await b.waitFor(`document.querySelector('[data-editor-view]')?.dataset.editorView === 'markdown' && document.body.innerText.includes('This page opens as Markdown')`)));

  // ── Publish ──
  await press("Publish");
  ctx.check("publishing confirms and gets an id", Boolean(await b.waitFor(`document.body.innerText.includes('Published. Visitors see it now') && location.search.startsWith('?id=')`)));
  const editUrl = await b.eval("location.href");

  // Visible publicly right away (tier 3), sanitised.
  await b.goto(`${ctx.base}/blog/written-in-the-admin/`, 200);
  ctx.check("the new post is live on the site without a rebuild", (await b.waitFor(`document.querySelector('article h1')?.textContent`, 12000)) === "Written in the Admin!");
  ctx.check("…and injected markup stays inert there too", await b.eval(`window.__xss === undefined && !document.querySelector('article [onerror], article script, article a[href^="javascript"]')`));

  // ── Edit with Ctrl+S ──
  await b.goto(editUrl, 200);
  await b.waitFor(`document.querySelector('#f-title')?.value === 'Written in the Admin!'`);
  ctx.check("editing a published post offers Update/Unpublish", Boolean(await b.waitFor(`[...document.querySelectorAll('button')].some(x => x.textContent.trim() === 'Unpublish')`)));
  await fill("#f-title", "Written in the Admin, edited");
  ctx.check("slug stays put when editing", (await b.eval(`document.querySelector('#f-slug').value`)) === "written-in-the-admin");
  ctx.check("unsaved changes are shown", Boolean(await has("Unsaved changes")));
  await b.eval(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true }))`);
  ctx.check("Ctrl+S saves", Boolean(await has("All changes saved")));

  // ── Conflict: another tab saves first ──
  const id = new URL(editUrl).searchParams.get("id");
  await api(`/rest/v1/posts?id=eq.${id}`, { method: "PATCH", headers: { Authorization: `Bearer ${await token()}` }, body: JSON.stringify({ subtitle: "from another tab" }) });
  await fill("#f-subtitle", "from this tab");
  await press("Update");
  ctx.check("a stale save is refused instead of overwriting", Boolean(await has("changed in another tab")));

  // ── Unpublish → gone from the public site ──
  await b.goto(editUrl, 200);
  await b.waitFor(`[...document.querySelectorAll('button')].some(x => x.textContent.trim() === 'Unpublish')`);
  await press("Unpublish");
  ctx.check("unpublish returns it to a draft", Boolean(await has("Saved as a draft")));
  const anon = await (await api(`/rest/v1/posts?slug=eq.written-in-the-admin&select=slug`)).json();
  ctx.check("…which visitors can no longer read", Array.isArray(anon) && anon.length === 0);

  // ── Duplicate slug ──
  await b.goto(`${ctx.base}/admin/posts/edit/`, 200);
  await ready("/admin/posts/edit/");
  await fill("#f-title", "Copy");
  await fill("#f-slug", "hello-db");
  await fill("#f-excerpt", "dup");
  await press("Save draft");
  ctx.check("a duplicate slug is explained", Boolean(await has("already uses this slug")));

  // ── Delete (two-step) ──
  await b.goto(editUrl, 200);
  await b.waitFor(`!!document.querySelector('#f-title')?.value`);
  await press("Delete…");
  ctx.check("delete asks for confirmation", Boolean(await has("This can’t be undone")));
  await press("Yes, delete");
  await ready("/admin/posts/");
  await sleep(500);
  ctx.check("deleted post is gone", !(await b.eval(`[...document.querySelectorAll('tbody a')].some(a => a.textContent.includes('Written in the Admin'))`)));

  // ── Projects ──
  await b.goto(`${ctx.base}/admin/work/edit/`, 200);
  await ready("/admin/work/edit/");
  await fill("#f-title", "Search Rebuild");
  await fill("#f-summary", "Rebuilt search; results in under 100 ms.");
  await fill("#f-role", "Tech lead");
  await fill("#f-start", "2025-02");
  await fill("#f-metrics", "−62% | p95 latency\nnot a metric");
  await press("Publish");
  ctx.check("bad metric line is flagged", Boolean(await has("Line 2")));
  await fill("#f-metrics", "−62% | p95 latency\n3× | queries per second");
  await fill("#f-stack", "Postgres, Rust");
  await press("Publish");
  ctx.check("project published", Boolean(await has("Published. Visitors see it now")));
  await b.goto(`${ctx.base}/work/search-rebuild/`, 200);
  ctx.check("…and live at /work/search-rebuild/ with its metrics", (await b.waitFor(`document.querySelector('article h1')?.textContent`, 12000)) === "Search Rebuild" && (await b.eval(`document.body.innerText.includes('p95 latency')`)));

  // ── Contact form (as a visitor) → inbox ──
  await b.goto(`${ctx.base}/contact/`, 1500);
  const send = async (body, website = "") => {
    await b.waitFor(`!!document.querySelector('form textarea[name=body]')`);
    await fill('input[name="name"]', "Ada Lovelace");
    await fill('input[name="email"]', "ada@example.com");
    await fill('select[name="reason"]', "freelance");
    await fill('textarea[name="body"]', body);
    if (website) await fill('input[name="website"]', website);
    await b.eval(`document.querySelector('textarea[name=body]').form.requestSubmit()`);
  };
  ctx.check("live mode shows a contact form", await b.eval(`!!document.querySelector('form textarea[name=body]')`));
  await send("Hi! I have a project that needs a fast checkout. Free next month?");
  ctx.check("sending a message thanks the visitor", Boolean(await has("Your message is in")));
  for (let i = 0; i < 2; i++) {
    await b.goto(`${ctx.base}/contact/`, 800);
    await send(`Follow-up number ${i + 1}, with enough characters.`);
    await has("Your message is in");
  }
  await b.goto(`${ctx.base}/contact/`, 800);
  await send("A fourth message within the hour from the same address.");
  ctx.check("the 4th message in an hour is refused politely", Boolean(await has("Too many messages")));
  ctx.check("…with an email fallback that keeps the text", await b.eval(`[...document.querySelectorAll('a')].some(a => a.href.startsWith('mailto:') && decodeURIComponent(a.href).includes('A fourth message'))`));
  await b.goto(`${ctx.base}/contact/`, 800);
  await fill('input[name="email"]', "bot@example.com");
  await send("Buy cheap things now, totally legit offer here.", "https://spam.example");
  ctx.check("a bot that fills the hidden field sees success…", Boolean(await has("Your message is in")));

  await b.goto(`${ctx.base}/admin/messages/`, 200);
  await ready("/admin/messages/");
  await has("Ada Lovelace");
  ctx.check("…but only the 3 real messages reach the inbox", (await b.eval(`document.querySelectorAll('button[data-message]').length`)) === 3);
  ctx.check("unread count shows on the inbox", (await b.eval(`document.querySelector('[aria-pressed=true] span')?.textContent`)) === "3");
  await b.eval(`document.querySelector('button[data-message]').click()`);
  await has("ada@example.com");
  ctx.check("opening a message marks it read", Boolean(await b.waitFor(`document.querySelector('[aria-pressed=true] span')?.textContent === '2'`)));
  await press("Archive");
  await sleep(300);
  ctx.check("archive moves it out of the inbox", (await b.eval(`document.querySelectorAll('button[data-message]').length`)) === 2);
  const visitorRead = await (await api(`/rest/v1/messages?select=*`)).json();
  ctx.check("visitors can't read messages", Array.isArray(visitorRead) && visitorRead.length === 0);
}
