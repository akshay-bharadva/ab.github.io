// PersonalOS (Tasks and Notes), end to end against the mock database.
// Runs after the content suites, in the same signed-in tab.
export async function osSuite(ctx) {
  const b = ctx.browser;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const fill = (selector, value, { blur = false } = {}) =>
    b.eval(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) throw new Error('no field ' + ${JSON.stringify(selector)});
      el.focus();
      const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement : el instanceof HTMLSelectElement ? HTMLSelectElement : HTMLInputElement;
      Object.getOwnPropertyDescriptor(proto.prototype, 'value').set.call(el, ${JSON.stringify(value)});
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      if (${blur}) el.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    })()`);
  const press = (label, scope = "document") =>
    b.eval(`(() => {
      const btn = [...${scope}.querySelectorAll('button, a')].find(x => (x.textContent.trim() || x.getAttribute('aria-label')) === ${JSON.stringify(label)} && !x.disabled);
      if (!btn) throw new Error('no button ' + ${JSON.stringify(label)});
      btn.click();
    })()`);
  const view = (label) => b.eval(`[...document.querySelectorAll('nav[aria-label="Task views"] button')].find(x => x.textContent.startsWith(${JSON.stringify(label)})).click()`);
  const has = (s, ms = 8000) => b.waitFor(`document.body.innerText.includes(${JSON.stringify(s)})`, ms).then(Boolean, () => false);
  const open = async (p) => {
    await b.goto(`${ctx.base}${p}`, 200);
    await b.waitFor(`location.pathname === ${JSON.stringify(p)} && !document.body.innerText.includes('Checking your session') && !document.querySelector('main .animate-pulse')`);
    await sleep(200);
  };
  const submitQuick = (text) =>
    fill("#quick-add", text).then(() => b.eval(`document.querySelector('#quick-add').form.requestSubmit()`));
  const rowExists = (title) => b.eval(`!!document.querySelector('[data-task=${JSON.stringify(JSON.stringify(title)).slice(1, -1)}]')`);

  // Sign in if this suite runs on its own (--only=os).
  await b.goto(`${ctx.base}/admin/tasks/`, 200);
  const landed = await b.waitFor(`['/admin/tasks/', '/admin/login/'].includes(location.pathname) && !document.body.innerText.includes('Checking your session') && location.pathname`);
  if (landed === "/admin/login/") {
    await ctx.control("reset-auth");
    await b.goto(`${ctx.base}/admin/login/`, 300);
    await fill('input[name="email"]', "owner@example.com");
    await fill('input[name="password"]', "correct horse battery");
    await press("Continue");
    await b.waitFor(`!!document.querySelector('input[autocomplete="one-time-code"]')`);
    await fill('input[autocomplete="one-time-code"]', "246810");
    await b.eval(`document.querySelector('input[autocomplete="one-time-code"]').form.requestSubmit()`);
    await b.waitFor(`location.pathname === '/admin/' || location.pathname === '/admin/mfa/setup/'`);
  }

  // ── Setup problems are explained, not shown as raw errors ──
  await ctx.control("os-exposed", { exposed: false });
  await open("/admin/tasks/");
  ctx.check("os: an unexposed schema explains the fix", await has("Exposed schemas"));
  await ctx.control("os-exposed", { exposed: true });

  // ── Visitors' key can't read anything ──
  const anon = await fetch("http://localhost:8787/rest/v1/tasks?select=*", { headers: { apikey: "x", "Accept-Profile": "os" } });
  ctx.check("os: the public key can't read tasks", anon.status === 401, `HTTP ${anon.status}`);

  // ── Quick add ──
  await open("/admin/tasks/");
  ctx.check("os: Today starts empty", await has("Nothing due today"));
  await fill("#quick-add", "Call mom tmrw 5pm p1 #family +home");
  const preview = await b.waitFor(`document.querySelector('[data-testid=quick-add-preview]')?.innerText`);
  ctx.check("os: quick add previews what it understood", /Tomorrow 17:00/.test(preview) && /P1/.test(preview) && /family/.test(preview) && /New project/.test(preview), preview?.replace(/\s+/g, " "));
  await b.eval(`document.querySelector('#quick-add').form.requestSubmit()`);
  ctx.check("os: +home created the project", Boolean(await b.waitFor(`[...document.querySelectorAll('nav[aria-label="Task views"] button')].some(x => x.textContent.includes('Home'))`)));
  ctx.check("…and a task due tomorrow isn't in Today", !(await rowExists("Call mom")));
  await view("Upcoming");
  ctx.check("os: Upcoming shows it with its time", Boolean(await b.waitFor(`document.querySelector('[data-task="Call mom"]')?.innerText.includes('Tomorrow 17:00')`)));

  // In Today, a task without a date is due today.
  await view("Today");
  await submitQuick("Pay rent");
  ctx.check("os: adding in Today dates it today", Boolean(await b.waitFor(`!!document.querySelector('[data-task="Pay rent"]')`)));
  const tally = () => b.eval(`document.querySelector('[data-testid=task-tally] > span:last-child')?.innerText.trim() ?? ''`);
  const before = await tally();
  ctx.check("os: the day's tally counts what's due", before === "0 done today · 1 to go", before);

  // ── Complete and undo ──
  await press("Complete “Pay rent”");
  ctx.check("os: completing removes it from Today", Boolean(await b.waitFor(`!document.querySelector('[data-task="Pay rent"]')`)) && (await has("Completed “Pay rent”")));
  const afterTally = await tally();
  ctx.check("…and the tally and ring count it done", afterTally === "1 done today" && (await b.eval(`document.querySelector('[data-testid=task-tally] [data-testid=day-ring]')?.dataset.full`)) === "true", afterTally);
  await press("Undo");
  ctx.check("…and Undo brings it back", Boolean(await b.waitFor(`!!document.querySelector('[data-task="Pay rent"]')`)));

  // ── Details: edits save and survive a reload ──
  await b.eval(`document.querySelector('[data-task="Pay rent"] button[aria-expanded]').click()`);
  await b.waitFor(`!!document.querySelector('#task-title')`);
  await fill("#task-title", "Pay rent and bills", { blur: true });
  await b.eval(`document.querySelector('[role=radio][aria-label="Priority 2"]').click()`);
  await fill("#task-tags", "home, money", { blur: true });
  await sleep(500);
  await open("/admin/tasks/");
  const row = await b.waitFor(`document.querySelector('[data-task="Pay rent and bills"]')?.innerText`);
  ctx.check("os: task edits persist", Boolean(row) && row.includes("#money"), row?.replace(/\s+/g, " ") ?? (await b.eval(`[...document.querySelectorAll('[data-task]')].map(x => x.dataset.task + ':' + x.innerText.replace(/\\s+/g,' ')).join(' | ')`)));

  // ── Board: sticky notes in To do / Doing / Done ──
  const P = "Pay rent and bills";
  const waitCol = (col) => b.waitFor(`document.querySelector('[data-sticky="${P}"]')?.closest('[data-column]')?.dataset.column === '${col}'`, 5000);
  await view("Board");
  ctx.check("os: the board shows open tasks as notes in To do", Boolean(await waitCol("todo")) && (await b.eval(`document.querySelectorAll('[data-column]').length`)) === 3);
  await press(`Move “${P}” to Doing`);
  ctx.check("os: a note's arrow moves it to Doing", Boolean(await waitCol("doing")));
  await sleep(400);
  await open("/admin/tasks/");
  await view("Board");
  ctx.check("…and it stays there after a reload", Boolean(await waitCol("doing")));
  // Drag and drop, as the browser fires it.
  await b.eval(`(() => {
    const note = document.querySelector('[data-sticky="${P}"]');
    const target = document.querySelector('[data-column=done]');
    const dt = new DataTransfer();
    note.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
    return new Promise((r) => setTimeout(() => {
      target.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
      target.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
      note.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: dt }));
      r();
    }, 50));
  })()`);
  ctx.check("os: dragging a note to Done completes it", Boolean(await waitCol("done")) && (await has("Today’s list is clear")));
  const boardToken = await b.eval(`JSON.parse(sessionStorage.getItem('admin-auth')).access_token`);
  const savedDone = await (await fetch(`http://localhost:8787/rest/v1/tasks?select=status&title=eq.${encodeURIComponent(P)}`, { headers: { apikey: "x", Authorization: `Bearer ${boardToken}`, "Accept-Profile": "os" } })).json();
  ctx.check("…as done in the database", savedDone[0]?.status === "done", JSON.stringify(savedDone));
  await fill("#board-project", "none");
  ctx.check("os: the board filters by project", Boolean(await b.waitFor(`!document.querySelector('[data-sticky="Call mom"]') && !!document.querySelector('[data-sticky="${P}"]')`, 3000)));
  await fill("#board-project", "");
  // Back to To do for the checks that follow.
  await press(`Move “${P}” to Doing`);
  await waitCol("doing");
  await press(`Move “${P}” to To do`);
  ctx.check("os: a done note can be moved back", Boolean(await waitCol("todo")));
  await sleep(300);

  // ── Projects: rename, then delete (tasks are kept) ──
  await view("Home");
  await b.waitFor(`!!document.querySelector('#project-name')`);
  await fill("#project-name", "House", { blur: true });
  ctx.check("os: a project can be renamed", Boolean(await b.waitFor(`[...document.querySelectorAll('nav[aria-label="Task views"] button')].some(x => x.textContent.startsWith('House'))`)));
  await press("Delete project…");
  await press("Delete project");
  ctx.check("…and deleted, keeping its tasks", (await has("Project deleted")) && Boolean(await b.waitFor(`!!document.querySelector('[data-task="Call mom"]')`)));

  // ── Notes ──
  // With nothing open: the journal, today's prompt, and an entry from a week ago.
  const token = await b.eval(`JSON.parse(sessionStorage.getItem('admin-auth')).access_token`);
  const weekAgo = new Date(Date.now() - 7 * 86_400_000);
  const weekAgoDay = `${weekAgo.getFullYear()}-${String(weekAgo.getMonth() + 1).padStart(2, "0")}-${String(weekAgo.getDate()).padStart(2, "0")}`;
  await fetch("http://localhost:8787/rest/v1/notes", {
    method: "POST",
    headers: { apikey: "x", Authorization: `Bearer ${token}`, "Content-Type": "application/json", "Accept-Profile": "os", "Content-Profile": "os", Prefer: "return=representation" },
    body: JSON.stringify({ title: `Journal ${weekAgoDay}`, journal_date: weekAgoDay, body_md: "Walked by the lake at dusk." }),
  });
  await open("/admin/notes/");
  const prompt = await b.waitFor(`document.querySelector('[data-testid=journal-prompt]')?.textContent`);
  ctx.check("os: with no note open, Notes offers today's journal prompt", Boolean(prompt) && (await has("Write today’s entry")), prompt);
  ctx.check("…and an entry worth looking back on", Boolean(await b.waitFor(`document.querySelector('[data-testid=journal-lookback]')?.innerText.includes('A week ago') && document.querySelector('[data-testid=journal-lookback]').innerText.includes('Walked by the lake')`)));
  const shots = process.argv.find((a) => a.startsWith("--shots="))?.slice(8);
  if (shots) await b.screenshot(`${shots}/notes-journal-home.png`);
  await b.eval(`document.querySelector('[data-testid=journal-lookback] button').click()`);
  ctx.check("…which opens", Boolean(await b.waitFor(`document.querySelector('#note-title')?.value === ${JSON.stringify(`Journal ${weekAgoDay}`)}`)));
  await open("/admin/notes/");
  await press("Write today’s entry");
  ctx.check("…and today's entry starts with that prompt", Boolean(await b.waitFor(`document.querySelector('[data-testid=page-editor] [data-placeholder]')?.dataset.placeholder === ${JSON.stringify(prompt)}`, 15000)));
  await open("/admin/notes/");
  await press("New note");
  await b.waitFor(`!!document.querySelector('#note-title')`);
  await fill("#note-title", "Reading list");
  // HTML can't be shown as a page: it's written (and kept) in the Markdown view.
  await b.waitFor(`document.querySelector('[data-editor-view]')?.dataset.editorView === 'page'`, 15000);
  await press("Markdown");
  await fill("[data-testid=markdown-source]", "- Dune\n\n<img src=x onerror=\"window.__osxss=1\">");
  ctx.check("os: notes autosave", Boolean(await b.waitFor(`document.querySelector('[data-save-state]')?.dataset.saveState === 'saved' && document.body.innerText.includes('Saved')`, 5000)));
  await press("New note");
  await sleep(300);
  await fill("#note-title", "Ideas");
  await b.waitFor(`document.querySelector('[data-editor-view]')?.dataset.editorView === 'page' && !!document.querySelector('[data-testid=page-editor]')`, 15000);
  await press("Markdown");
  await fill("[data-testid=markdown-source]", "See [[Reading list]] and [[Trips]].");
  await press("Page");
  await sleep(1200);
  const chip = (t) => `[...document.querySelectorAll('[data-testid=page-editor] a[data-wiki]')].find(a => a.dataset.wiki === ${JSON.stringify(t)})`;
  await b.waitFor(`!!${chip("Reading list")}`);
  await b.eval(`${chip("Reading list")}.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))`);
  ctx.check("os: a [[link]] opens that note", Boolean(await b.waitFor(`document.querySelector('#note-title')?.value === 'Reading list'`)));
  ctx.check("…which lists the note linking to it", Boolean(await b.waitFor(`document.querySelector('[aria-label=Backlinks]')?.innerText.includes('Ideas')`)));
  await sleep(600);
  ctx.check("os: notes never run what's written in them", (await b.eval(`window.__osxss`)) === undefined && (await b.eval(`!document.querySelector('img[onerror]')`)));

  await b.eval(`[...document.querySelectorAll('[data-note]')].find(x => x.dataset.note === 'Ideas').click()`);
  await b.waitFor(`document.querySelector('#note-title')?.value === 'Ideas'`);
  await b.waitFor(`!!${chip("Trips")}`, 15000);
  await b.eval(`${chip("Trips")}.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))`);
  ctx.check("os: a link to a missing note starts it", Boolean(await b.waitFor(`document.querySelector('#note-title')?.value === 'Trips'`)) && (await has("Started “Trips”")));

  // Journal: one per day.
  await press("Today’s journal");
  const year = String(new Date().getFullYear());
  ctx.check("os: today's journal opens", Boolean(await b.waitFor(`document.querySelector('#note-title')?.value.includes(${JSON.stringify(year)})`)));
  const count = await b.eval(`document.querySelectorAll('[data-note]').length`);
  await press("Today’s journal");
  await sleep(500);
  ctx.check("…and opening it again doesn't make another", (await b.eval(`document.querySelectorAll('[data-note]').length`)) === count);

  // Everything survives a reload.
  await sleep(1200);
  await open("/admin/notes/");
  const persisted = await b.eval(`[...document.querySelectorAll('[data-note]')].map(x => x.dataset.note).sort().join(',')`);
  // Each title on its own: the journal's date-based title sorts anywhere among them.
  ctx.check("os: notes persist", ["Ideas", "Reading list", "Trips"].every((t) => persisted.split(",").includes(t)), persisted);
}

// Backup status on Security and the Overview (the workflow writes app.backups).
export async function backupStatusSuite(ctx) {
  const b = ctx.browser;
  const has = (s, ms = 8000) => b.waitFor(`document.body.innerText.includes(${JSON.stringify(s)})`, ms).then(Boolean, () => false);
  await ctx.control("backup", { backup: null });
  await b.goto(`${ctx.base}/admin/security/`, 300);
  ctx.check("backups: Security says there are none yet, and how to fix it", (await has("No backups yet")) && (await has("docs/BACKUPS.md")));
  const twoDaysAgo = new Date(Date.now() - 2 * 86_400_000 - 60_000).toISOString();
  await ctx.control("backup", { backup: { taken_at: twoDaysAgo, file: "db-2026-12-09T034100Z.dump.age", size_bytes: 52_000 } });
  await b.goto(`${ctx.base}/admin/security/`, 300);
  ctx.check("backups: Security shows the latest backup", (await has("Backup 2 days ago")) && (await has("db-2026-12-09T034100Z.dump.age")));
  await b.goto(`${ctx.base}/admin/`, 300);
  ctx.check("backups: the Overview health strip shows it too", await has("Backup 2 days ago"));
  const late = new Date(Date.now() - 12 * 86_400_000).toISOString();
  await ctx.control("backup", { backup: { taken_at: late, file: "db-old.dump.age", size_bytes: 52_000 } });
  await b.goto(`${ctx.base}/admin/`, 300);
  await has("Backup");
  ctx.check("backups: a missed week is flagged", Boolean(await b.waitFor(`[...document.querySelectorAll('span')].some(s => s.textContent.startsWith('Backup ') && s.className.includes('text-a-warn'))`)));
}
