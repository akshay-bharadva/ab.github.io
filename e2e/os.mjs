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
  ctx.check("os: the task drawer says its edits are saved", Boolean(await b.waitFor(`document.querySelector('[data-drawer] [data-save-state]')?.dataset.saveState === 'saved'`, 5000)));

  // ── Offline: a failed save is said, kept, guarded, and sent when back online ──
  const saveState = () => b.eval(`document.querySelector('[data-drawer] [data-save-state]')?.dataset.saveState`);
  const network = (offline) => b.send("Network.emulateNetworkConditions", { offline, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await b.send("Network.enable");
  await network(true);
  ctx.check("os: going offline says so at the top of the screen", Boolean(await b.waitFor(`!!document.querySelector('[data-offline]')`, 3000)));
  await fill("#task-tags", "home, money, bills", { blur: true });
  ctx.check("os: a save that fails offline says Not saved, with Try again", Boolean(await b.waitFor(`document.querySelector('[data-drawer] [data-save-state]')?.dataset.saveState === 'error'`, 8000)) && (await b.eval(`[...document.querySelectorAll('[data-drawer] button')].some(x => x.textContent.trim() === 'Try again')`)), await saveState());
  ctx.check("…and keeps what was typed", (await b.eval(`document.querySelector('#task-tags').value`)) === "home, money, bills");
  await press("Close details");
  ctx.check("…and closing asks before losing it", await has("A change didn’t save. Close and lose it?", 3000));
  await press("Keep editing");
  await network(false);
  ctx.check("os: back online, the kept save goes through by itself", Boolean(await b.waitFor(`document.querySelector('[data-drawer] [data-save-state]')?.dataset.saveState === 'saved' && !document.querySelector('[data-offline]')`, 8000)), await saveState());
  await b.send("Network.disable");
  await sleep(500);
  await open("/admin/tasks/");
  const row = await b.waitFor(`document.querySelector('[data-task="Pay rent and bills"]')?.innerText`);
  ctx.check("os: task edits persist", Boolean(row) && row.includes("#money") && row.includes("#bills"), row?.replace(/\s+/g, " ") ?? (await b.eval(`[...document.querySelectorAll('[data-task]')].map(x => x.dataset.task + ':' + x.innerText.replace(/\\s+/g,' ')).join(' | ')`)));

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
  // The save goes out as the cheer shows; give it a moment to land.
  let savedDone = [];
  for (let i = 0; i < 20 && savedDone[0]?.status !== "done"; i++) {
    if (i) await sleep(200);
    savedDone = await (await fetch(`http://localhost:8787/rest/v1/tasks?select=status&title=eq.${encodeURIComponent(P)}`, { headers: { apikey: "x", Authorization: `Bearer ${boardToken}`, "Accept-Profile": "os" } })).json();
  }
  ctx.check("…as done in the database", savedDone[0]?.status === "done", JSON.stringify(savedDone));
  // Quick filters edit the same query as the box.
  const quick = (label) => `[...document.querySelectorAll('[data-testid=filter-chips] button')].find(x => x.textContent.trim() === ${JSON.stringify(label)})`;
  const typed = await b.eval(`document.querySelector('#task-filter').value`);
  await b.eval(`${quick("Priority 1")}.click()`);
  ctx.check("os: a quick filter adds its token to the filter", Boolean(await b.waitFor(`document.querySelector('#task-filter').value === ${JSON.stringify((typed + " p:1").trim())} && ${quick("Priority 1")}.getAttribute('aria-pressed') === 'true'`, 3000)));
  await b.eval(`${quick("Priority 1")}.click()`);
  ctx.check("os: …and takes it out again", Boolean(await b.waitFor(`document.querySelector('#task-filter').value === ${JSON.stringify(typed)}`, 3000)));
  await fill("#task-filter", "no:project");
  ctx.check("os: the board filters by project", Boolean(await b.waitFor(`!document.querySelector('[data-sticky="Call mom"]') && !!document.querySelector('[data-sticky="${P}"]')`, 3000)));
  await fill("#task-filter", "");
  // Back to To do for the checks that follow.
  await press(`Move “${P}” to Doing`);
  await waitCol("doing");
  await press(`Move “${P}” to To do`);
  ctx.check("os: a done note can be moved back", Boolean(await waitCol("todo")));
  await sleep(300);

  // ── The tasks core: sections, subtasks, blocked by, table, timeline, saved views, order ──
  const rows = async (q) => (await fetch(`http://localhost:8787/rest/v1/${q}`, { headers: { apikey: "x", Authorization: `Bearer ${boardToken}`, "Accept-Profile": "os" } })).json();
  const openTask = async (title) => {
    await b.eval(`document.querySelector('[data-task="${title}"] button[aria-expanded]').click()`);
    await b.waitFor(`document.querySelector('#task-title')?.value === ${JSON.stringify(title)}`, 5000);
  };
  const shotDir = process.argv.find((a) => a.startsWith("--shots="))?.slice(8);
  const shot = async (name) => shotDir && (await b.screenshot(`${shotDir}/${name}.png`));
  const layout = (name) => b.eval(`[...document.querySelectorAll('[role=radiogroup][aria-label=Layout] [role=radio]')].find(x => x.textContent.trim() === ${JSON.stringify(name)}).click()`);

  // Sections in a project.
  await view("Home");
  await b.waitFor(`!!document.querySelector('[data-task="Call mom"]')`, 5000);
  await press("Add section");
  await fill("#new-section", "Planning");
  await b.eval(`document.querySelector('#new-section').form.requestSubmit()`);
  ctx.check("tasks: a project gets sections", Boolean(await b.waitFor(`!!document.querySelector('section[aria-label="Planning"]')`, 5000)));
  await openTask("Call mom");
  await b.waitFor(`!!document.querySelector('#task-section')`, 5000);
  const sectionId = await b.eval(`[...document.querySelector('#task-section').options].find(o => o.textContent === 'Planning').value`);
  await fill("#task-section", sectionId);
  ctx.check("…and a task moves into one", Boolean(await b.waitFor(`!!document.querySelector('section[aria-label="Planning"] [data-task="Call mom"]')`, 5000)));

  // Subtasks.
  await fill("#subtask-add", "Buy flowers");
  await b.eval(`document.querySelector('#subtask-add').form.requestSubmit()`);
  ctx.check("tasks: a subtask is added, and the task counts it", Boolean(await b.waitFor(`!!document.querySelector('[data-drawer] [data-subtask="Buy flowers"]') && !!document.querySelector('[data-task="Call mom"] [aria-label="0 of 1 subtasks done"]')`, 5000)));
  await press("Complete “Buy flowers”");
  ctx.check("…and ticking it shows the progress", Boolean(await b.waitFor(`!!document.querySelector('[data-task="Call mom"] [aria-label="1 of 1 subtasks done"]')`, 5000)));
  // The tick shows at once; the save lands a moment later (slower on CI).
  let sub, mom;
  for (let i = 0; i < 25; i++) {
    [sub] = await rows(`tasks?select=parent_id,status&title=eq.Buy%20flowers`);
    [mom] = await rows(`tasks?select=id,section_id&title=eq.Call%20mom`);
    if (sub?.status === "done") break;
    await new Promise((r) => setTimeout(r, 200));
  }
  await shot("tasks-project");
  ctx.check("…saved under its parent", sub?.parent_id === mom?.id && sub?.status === "done" && mom?.section_id === sectionId, JSON.stringify({ sub, mom }));

  // Blocked by.
  const rentId = (await rows(`tasks?select=id&title=eq.${encodeURIComponent(P)}`))[0].id;
  await fill("#task-blocked-by", rentId);
  ctx.check("tasks: a task can wait on another", Boolean(await b.waitFor(`!!document.querySelector('[data-drawer] [data-blocker="${P}"]') && !!document.querySelector('[data-task="Call mom"] [data-blocked]')`, 5000)));
  const offered = await b.eval(`[...document.querySelector('#task-blocked-by').options].map(o => o.textContent)`);
  ctx.check("…and it never offers itself or its own subtasks", !offered.includes("Call mom") && offered.every((x) => !x.startsWith("Buy flowers")), JSON.stringify(offered));
  await press("Close details");

  // Filter, then save it as a view.
  await view("All open");
  await fill("#task-filter", "is:blocked");
  ctx.check("tasks: the filter finds what's blocked", Boolean(await b.waitFor(`!!document.querySelector('[data-task="Call mom"]') && !document.querySelector('[data-task="${P}"]')`, 5000)));
  await fill("#task-filter", "is:blocked owner:me");
  ctx.check("…and says what it didn't understand", await has("Not understood: owner:me"));
  await fill("#task-filter", "is:blocked");
  await press("Save as view");
  await fill("#view-name", "Waiting");
  await b.eval(`document.querySelector('#view-name').form.requestSubmit()`);
  await b.waitFor(`[...document.querySelectorAll('nav[aria-label="Task views"] button')].some(x => x.textContent.trim() === 'Waiting')`, 5000);
  await open("/admin/tasks/");
  await view("Waiting");
  ctx.check("tasks: a saved view comes back after a reload", Boolean(await b.waitFor(`document.querySelector('#task-filter')?.value === 'is:blocked' && !!document.querySelector('[data-task="Call mom"]') && !document.querySelector('[data-task="${P}"]')`, 5000)));

  // Table: edit in place.
  await view("All open");
  await layout("Table");
  await b.waitFor(`!!document.querySelector('[data-testid=task-table] [data-task="${P}"]')`, 5000);
  await fill(`[aria-label="Priority of “${P}”"]`, "2");
  await fill(`[aria-label="Start of “${P}”"]`, "2026-12-01");
  await sleep(500);
  const [edited] = await rows(`tasks?select=priority,start_on,due_on&title=eq.${encodeURIComponent(P)}`);
  await shot("tasks-table");
  ctx.check("tasks: the table edits in place", edited?.priority === 2 && edited?.start_on === "2026-12-01", JSON.stringify(edited));

  // Timeline: a bar from start to due, moved from the keyboard.
  await layout("Timeline");
  ctx.check("tasks: the timeline draws a bar from start to due", Boolean(await b.waitFor(`!!document.querySelector('[data-bar="${P}"]')`, 5000)));
  await shot("tasks-timeline");
  await b.eval(`document.querySelector('[data-bar="${P}"]').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))`);
  await sleep(500);
  const [shifted] = await rows(`tasks?select=start_on,due_on&title=eq.${encodeURIComponent(P)}`);
  ctx.check("…and moving it shifts both dates", shifted?.start_on === "2026-12-02" && shifted?.due_on > edited.due_on, JSON.stringify({ edited, shifted }));

  // Your own order: Alt+↓ in the Inbox, kept after a reload.
  await layout("List");
  await view("Inbox");
  await submitQuick("Inbox first");
  await b.waitFor(`!!document.querySelector('[data-task="Inbox first"]')`, 5000);
  await submitQuick("Inbox second");
  await b.waitFor(`!!document.querySelector('[data-task="Inbox second"]')`, 5000);
  const order = () => b.eval(`[...document.querySelectorAll('[data-task^="Inbox "]')].map(x => x.dataset.task).join(',')`);
  const orderBefore = await order();
  await b.eval(`document.querySelector('[data-task="Inbox first"] button[aria-expanded]').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true }))`);
  await sleep(500);
  await open("/admin/tasks/");
  await view("Inbox");
  await b.waitFor(`!!document.querySelector('[data-task="Inbox first"]')`, 5000);
  const orderAfter = await order();
  ctx.check("tasks: Alt+↓ moves a task down, and the order is kept", orderBefore === "Inbox first,Inbox second" && orderAfter === "Inbox second,Inbox first", `${orderBefore} → ${orderAfter}`);
  await view("Today");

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

  // Offline: a note that won't save says so, survives being left, and saves once back online.
  const noteState = () => b.eval(`document.querySelector('[data-save-state]')?.dataset.saveState`);
  const openNote = async (t) => {
    await b.eval(`[...document.querySelectorAll('[data-note]')].find(x => x.dataset.note === ${JSON.stringify(t)}).click()`);
    await b.waitFor(`document.querySelector('#note-title')?.value === ${JSON.stringify(t)}`);
  };
  await sleep(1200);
  await openNote("Trips");
  await b.send("Network.enable");
  await network(true);
  await fill("input[list=note-folders]", "Travel");
  ctx.check("os: a note that can't save offline says Not saved, with Try again", Boolean(await b.waitFor(`document.querySelector('[data-save-state]')?.dataset.saveState === 'failed'`, 8000)) && (await b.eval(`[...document.querySelectorAll('article header button')].some(x => x.textContent.trim() === 'Try again')`)), await noteState());
  await openNote("Ideas");
  await openNote("Trips");
  ctx.check("…and leaving it keeps the edit for when it's opened again", (await b.eval(`document.querySelector('input[list=note-folders]').value`)) === "Travel");
  await network(false);
  ctx.check("…which saves by itself once back online", Boolean(await b.waitFor(`document.querySelector('[data-save-state]')?.dataset.saveState === 'saved'`, 8000)), await noteState());
  await b.send("Network.disable");

  // Everything survives a reload.
  await sleep(1200);
  await open("/admin/notes/");
  const persisted = await b.eval(`[...document.querySelectorAll('[data-note]')].map(x => x.dataset.note).sort().join(',')`);
  // Each title on its own: the journal's date-based title sorts anywhere among them.
  ctx.check("os: notes persist", ["Ideas", "Reading list", "Trips"].every((t) => persisted.split(",").includes(t)), persisted);
  const trips = await b.eval(`[...document.querySelectorAll('[data-note]')].find(x => x.dataset.note === 'Trips')?.innerText ?? ''`);
  ctx.check("…including the edit made offline", trips.includes("Travel"), trips.replace(/\s+/g, " "));

  // ── A screen that breaks. The mock takes a row the real schema refuses
  // (tasks.tags is not null), standing in for any bug that throws while drawing.
  const rest = async (path, init = {}) =>
    (
      await fetch(`http://localhost:8787/rest/v1/${path}`, {
        ...init,
        headers: { apikey: "x", Authorization: `Bearer ${token}`, "Content-Type": "application/json", "Accept-Profile": "os", "Content-Profile": "os", Prefer: "return=representation" },
      })
    )
      .json()
      .catch(() => null);
  const [broken] = await rest("tasks", { method: "POST", body: JSON.stringify({ title: "Broken row", tags: null }) });
  await b.goto(`${ctx.base}/admin/tasks/`, 300);
  const crashed = await b.waitFor(`!!document.querySelector('main [data-crash]')`, 10000);
  ctx.check("os: a screen that breaks says so in place, with Try again", Boolean(crashed) && (await has("This screen hit a problem")) && (await b.eval(`[...document.querySelectorAll('[data-crash] button')].some(x => x.textContent.trim() === 'Try again')`)), crashed ? "" : (await b.eval(`document.querySelector('main')?.innerText.slice(0, 200) ?? document.body.innerText.slice(0, 200)`)));
  if (crashed) {
    ctx.check("…keeps the sidebar working around it", await b.eval(`!!document.querySelector('a[href$="/admin/notes/"]')`));
    ctx.check("…and moves focus to what happened", await b.eval(`document.activeElement?.id === 'crash-title'`));
    await rest(`tasks?id=eq.${broken.id}`, { method: "PATCH", body: JSON.stringify({ tags: [] }) });
    await b.eval(`[...document.querySelectorAll('[data-crash] button')].find(x => x.textContent.trim() === 'Try again').click()`);
    ctx.check("…and Try again brings the screen back once the cause is gone", Boolean(await b.waitFor(`!document.querySelector('[data-crash]') && !!document.querySelector('nav[aria-label="Task views"]')`, 10000)), await b.eval(`document.querySelector('main')?.innerText.slice(0, 160)`));
  }
  await rest(`tasks?id=eq.${broken.id}`, { method: "DELETE" });

  // ── The session ends while a page is open ("sign out everywhere" on another device) ──
  await open("/admin/notes/");
  await openNote("Ideas");
  const live = await b.eval(`JSON.parse(sessionStorage.getItem('admin-auth')).access_token`);
  await fetch("http://localhost:8787/auth/v1/logout?scope=global", { method: "POST", headers: { apikey: "x", Authorization: `Bearer ${live}` } });
  await fill("input[list=note-folders]", "Later");
  const ended = await b.waitFor(`location.pathname === '/admin/login/' && location.search.includes('reason=ended') && document.body.innerText.includes('Your session ended')`, 12000);
  ctx.check("os: a session that ends mid-edit goes to the login, saying why", Boolean(ended), await b.eval(`location.pathname + location.search + ' ' + (document.querySelector('main')?.innerText.slice(0, 120) ?? '')`));
  ctx.check("…and says the unsaved change is kept in the tab", await has("Changes that hadn’t saved are kept in this tab", 3000));
  await b.eval(`(() => {
    const set = (sel, v) => { const el = document.querySelector(sel); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); };
    set('input[name="email"]', 'owner@example.com');
    set('input[name="password"]', 'correct horse battery');
    [...document.querySelectorAll('button')].find(x => x.textContent.trim() === 'Continue').click();
  })()`);
  await b.waitFor(`!!document.querySelector('input[autocomplete="one-time-code"]')`, 10000);
  await b.eval(`(() => { const el = document.querySelector('input[autocomplete="one-time-code"]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, '246810'); el.dispatchEvent(new Event('input', { bubbles: true })); el.form.requestSubmit(); })()`);
  ctx.check("…signing in again goes back to the page that was open", Boolean(await b.waitFor(`location.pathname === '/admin/notes/' && !!document.querySelector('[data-note]')`, 12000)), await b.eval(`location.pathname`));
  await openNote("Ideas");
  ctx.check("…where the unsaved change is back, and saves", (await b.eval(`document.querySelector('input[list=note-folders]').value`)) === "Later" && Boolean(await b.waitFor(`document.querySelector('[data-save-state]')?.dataset.saveState === 'saved'`, 8000)), await noteState());
}

// Backup status on Security and the site overview (the workflow writes app.backups).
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
  await b.goto(`${ctx.base}/admin/site/`, 300);
  ctx.check("backups: the site overview's health strip shows it too", await has("Backup 2 days ago"));
  const late = new Date(Date.now() - 12 * 86_400_000).toISOString();
  await ctx.control("backup", { backup: { taken_at: late, file: "db-old.dump.age", size_bytes: 52_000 } });
  await b.goto(`${ctx.base}/admin/site/`, 300);
  await has("Backup");
  ctx.check("backups: a missed week is flagged", Boolean(await b.waitFor(`[...document.querySelectorAll('span')].some(s => s.textContent.startsWith('Backup ') && s.className.includes('text-a-warn'))`)));
}
