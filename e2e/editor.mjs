// The page editor (Notes and posts), with real typing: Markdown shortcuts,
// the "/" menu, [[note links]], the selection toolbar, moving blocks, links,
// the Markdown view, and how long typing keeps the page busy.
export async function editorSuite(ctx) {
  const b = ctx.browser;
  const shots = process.argv.find((a) => a.startsWith("--shots="))?.slice(8);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const q = (s) => JSON.stringify(s);
  const token = () => b.eval(`JSON.parse(sessionStorage.getItem('admin-auth')).access_token`);
  const api = async (path, init = {}) => {
    const r = await fetch(`http://localhost:8787/rest/v1/${path}`, {
      ...init,
      headers: { apikey: "x", Authorization: `Bearer ${await token()}`, "Content-Type": "application/json", "Accept-Profile": "os", "Content-Profile": "os", Prefer: "return=representation", ...(init.headers ?? {}) },
    });
    return r.json().catch(() => null);
  };
  const key = async (k, mods = 0) => {
    const codes = { Enter: [13, "Enter"], Escape: [27, "Escape"], Backspace: [8, "Backspace"], ArrowUp: [38, "ArrowUp"], ArrowDown: [40, "ArrowDown"] };
    const [code, name] = codes[k] ?? [k.toUpperCase().charCodeAt(0), `Key${k.toUpperCase()}`];
    const text = k.length === 1 && !(mods & 2) ? k : k === "Enter" ? "\r" : undefined;
    await b.send("Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", key: k, code: name, windowsVirtualKeyCode: code, modifiers: mods, text });
    await b.send("Input.dispatchKeyEvent", { type: "keyUp", key: k, code: name, windowsVirtualKeyCode: code, modifiers: mods });
  };
  /** Types like a person: one character at a time, so shortcuts and menus react. */
  const type = async (text) => {
    for (const ch of text) await b.send("Input.insertText", { text: ch });
  };
  const fill = (selector, value) =>
    b.eval(`(() => {
      const el = document.querySelector(${q(selector)});
      el.focus();
      const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement;
      Object.getOwnPropertyDescriptor(proto.prototype, 'value').set.call(el, ${q(value)});
      el.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
  const press = (label, scope = "document") =>
    b.eval(`(() => {
      const btn = [...${scope}.querySelectorAll('button')].find(x => (x.textContent.trim() || x.getAttribute('aria-label')) === ${q(label)} && !x.disabled);
      if (!btn) throw new Error('no button ' + ${q(label)});
      btn.click();
    })()`);
  const eventually = async (fn, ms = 6000) => {
    for (const end = Date.now() + ms; Date.now() < end; await sleep(150)) if (await fn()) return true;
    return false;
  };
  const body = async (title) => ((await api("notes")) ?? []).find((n) => n.title === title)?.body_md ?? "";
  const saved = (want) => eventually(async () => want(await body("Editor test")));
  const ed = `document.querySelector('[data-testid=page-editor]')`;
  const busy = async (fn) => {
    await b.eval(`window.__long = []; window.__obs?.disconnect(); window.__obs = new PerformanceObserver((l) => window.__long.push(...l.getEntries().map((e) => e.duration))); window.__obs.observe({ type: 'longtask' }); true`);
    await fn();
    await sleep(300);
    return b.eval(`Math.round(Math.max(0, ...window.__long))`);
  };

  // A note to link to, then a fresh one to write in.
  await b.goto(`${ctx.base}/admin/notes/`, 200);
  await b.waitFor(`!document.body.innerText.includes('Checking your session') && !document.querySelector('main .animate-pulse')`, 15000);
  await api("notes", { method: "POST", body: JSON.stringify({ title: "Groceries", body_md: "Milk" }) });
  await b.goto(`${ctx.base}/admin/notes/`, 200);
  await b.waitFor(`[...document.querySelectorAll('button')].some((x) => x.textContent.trim() === 'New note')`, 15000);
  await press("New note");
  await b.waitFor(`!!document.querySelector('#note-title')`);
  await fill("#note-title", "Editor test");
  ctx.check("editor: a note opens as a page, not a Markdown box", !!(await b.waitFor(`document.querySelector('[data-editor-view]')?.dataset.editorView === 'page' && !!${ed}`, 15000)));
  await b.eval(`${ed}.focus(); true`);

  // Markdown shortcuts turn into blocks as you type.
  await type("# Plan");
  await key("Enter");
  await type("Some ideas");
  await key("Enter");
  ctx.check("editor: '# ' makes a heading as you type", await b.eval(`${ed}.querySelector('h1')?.textContent === 'Plan'`));

  // The "/" menu: filter, then Enter.
  await type("/to");
  const first = await b.waitFor(`document.querySelector('[data-testid=slash-menu] [aria-selected=true]')?.dataset.option`);
  ctx.check("editor: '/' opens the block menu and filters as you type", first === "todo");
  if (shots) await b.screenshot(`${shots}/editor-slash-menu.png`);
  await key("Enter");
  await type("Buy milk");
  await key("Enter");
  await type("Call mum");
  await key("Enter");
  await key("Enter"); // an empty item ends the list
  ctx.check("editor: choosing To-do list makes a checklist", await b.eval(`${ed}.querySelectorAll('ul[data-type=taskList] li').length === 2 && !document.querySelector('[data-testid=slash-menu]')`));
  ctx.check("editor: the note saves as Markdown", await saved((m) => m.startsWith("# Plan\n\nSome ideas\n\n- [ ] Buy milk\n- [ ] Call mum")), await body("Editor test"));
  await b.eval(`${ed}.querySelector('ul[data-type=taskList] input[type=checkbox]').click()`);
  ctx.check("editor: ticking a to-do saves it ticked", await saved((m) => m.includes("- [x] Buy milk")));

  // [[ offers notes by title.
  await type("Get things from [[Gro");
  ctx.check("editor: '[[' suggests notes by title", !!(await b.waitFor(`[...document.querySelectorAll('[data-testid=note-menu] [role=option]')].some((o) => o.dataset.option === 'Groceries')`)));
  await key("Enter");
  ctx.check("editor: picking one makes a note link", await saved((m) => m.includes("Get things from [[Groceries]]")));

  // Selection toolbar: bold.
  /** Selects characters from..to of the paragraph whose text is `text`, across links and bold. */
  const select = (text, from, to) =>
    b.eval(`(() => {
      const p = [...${ed}.querySelectorAll('p')].find((x) => x.textContent === ${q(text)});
      const w = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
      const r = document.createRange();
      let seen = 0;
      for (let t = w.nextNode(); t; t = w.nextNode()) {
        const n = t.textContent.length;
        if (seen <= ${from} && ${from} <= seen + n) r.setStart(t, ${from} - seen);
        if (seen <= ${to} && ${to} <= seen + n) { r.setEnd(t, ${to} - seen); break; }
        seen += n;
      }
      const s = getSelection(); s.removeAllRanges(); s.addRange(r); return true;
    })()`);
  await select("Some ideas", 5, 10);
  ctx.check("editor: selecting text shows the formatting toolbar", !!(await b.waitFor(`(() => { const el = document.querySelector('[data-testid=selection-bar]'); return !!el && getComputedStyle(el).visibility !== 'hidden' && el.getBoundingClientRect().width > 0; })()`)));
  await b.eval(`document.querySelector('[data-testid=selection-bar] button[aria-label^="Bold"]').click()`);
  ctx.check("editor: Bold from the toolbar saves as **bold**", await saved((m) => m.includes("Some **ideas**")));

  // Ctrl+K: a link, not the command menu.
  await select("Some ideas", 0, 4);
  await sleep(150);
  await key("k", 2);
  ctx.check("editor: Ctrl+K asks for a link instead of opening the command menu", !!(await b.waitFor(`!!document.querySelector('[data-testid=ask-url] input')`)) && (await b.eval(`!document.querySelector('[role=dialog][aria-label="Command menu"]')`)));
  await type("example.com");
  await key("Enter");
  ctx.check("editor: the link saves with https added", await saved((m) => m.includes("[Some](https://example.com) **ideas**")));
  ctx.check("editor: a javascript: link is refused", await (async () => {
    await select("Some ideas", 0, 4);
    await sleep(150);
    await key("k", 2);
    await b.waitFor(`!!document.querySelector('[data-testid=ask-url] input')`);
    await fill("[data-testid=ask-url] input", "javascript:alert(1)");
    await key("Enter");
    const refused = await b.eval(`document.querySelector('[data-testid=ask-url] input')?.getAttribute('aria-invalid') === 'true'`);
    await key("Escape");
    return refused && !(await body("Editor test")).includes("javascript:");
  })());

  // The block handle: hover a block, open its menu, move it.
  const h1 = await b.eval(`(() => { const r = ${ed}.querySelector('h1').getBoundingClientRect(); return { x: r.x + 20, y: r.y + r.height / 2 }; })()`);
  await b.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: h1.x, y: h1.y });
  ctx.check("editor: hovering a block shows its handle", !!(await b.waitFor(`!!document.querySelector('[data-testid=block-handle]')`)));
  await b.eval(`document.querySelector('[data-testid=block-handle] button[aria-label^="Drag to move"]').click()`);
  await b.waitFor(`!!document.querySelector('[data-testid=block-menu]')`);
  if (shots) await b.screenshot(`${shots}/editor-block-menu.png`);
  await b.eval(`[...document.querySelectorAll('[data-testid=block-menu] [role=menuitem]')].find((x) => x.textContent.startsWith('Move down')).click()`);
  ctx.check("editor: Move down from the block menu reorders blocks", await saved((m) => m.indexOf("# Plan") > m.indexOf("ideas")));
  // Ctrl+Shift+↑ moves it back, with the cursor inside.
  await b.eval(`(() => { const t = ${ed}.querySelector('h1').firstChild; const r = document.createRange(); r.setStart(t, 2); r.collapse(true); const s = getSelection(); s.removeAllRanges(); s.addRange(r); ${ed}.focus(); })()`);
  await sleep(150);
  await key("ArrowUp", 2 | 8);
  ctx.check("editor: Ctrl+Shift+↑ moves the block back up", await saved((m) => m.startsWith("# Plan")));

  // Typing stays smooth.
  await b.eval(`(() => { const s = getSelection(); s.selectAllChildren(${ed}); s.collapseToEnd(); ${ed}.focus(); })()`);
  await key("Enter");
  const longest = await busy(() => type("The quick brown fox jumps over the lazy dog. ".repeat(3)));
  ctx.check(`editor: typing never blocks the page for long (longest ${longest}ms)`, longest < 120);

  // The Markdown view shows and edits the same text.
  await press("Markdown");
  ctx.check("editor: the Markdown view shows the saved text", !!(await b.waitFor(`document.querySelector('[data-testid=markdown-source]')?.value.startsWith('# Plan')`)));
  const src = await b.eval(`document.querySelector('[data-testid=markdown-source]').value`);
  await fill("[data-testid=markdown-source]", `${src}\n\nAdded in Markdown`);
  await press("Page");
  ctx.check("editor: edits there show up back on the page", !!(await b.waitFor(`[...${ed}?.querySelectorAll('p') ?? []].some((p) => p.textContent === 'Added in Markdown')`)));

  // A page with raw HTML stays in Markdown, so nothing is lost.
  await press("Markdown");
  await b.waitFor(`!!document.querySelector('[data-testid=markdown-source]')`);
  await fill("[data-testid=markdown-source]", "Hello <span title=x>there</span>");
  await press("Page");
  ctx.check("editor: a page with HTML stays in Markdown, with a note why", !!(await b.waitFor(`document.querySelector('[data-editor-view]')?.dataset.editorView === 'markdown' && document.body.innerText.includes('This page opens as Markdown')`)));
  ctx.check("editor: …and is saved exactly as written", await saved((m) => m === "Hello <span title=x>there</span>"));
}
