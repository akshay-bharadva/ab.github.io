// The Today screen: its plan panel and the capture box, against the mock database. Runs signed in, after the module suites.
export async function todaySuite(ctx) {
  const b = ctx.browser;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const q = (s) => JSON.stringify(s);
  const api = async (path, init = {}) => {
    const token = await b.eval(`JSON.parse(sessionStorage.getItem('admin-auth')).access_token`);
    const r = await fetch(`http://localhost:8787/rest/v1/${path}`, {
      ...init,
      headers: { apikey: "x", Authorization: `Bearer ${token}`, "Content-Type": "application/json", "Accept-Profile": "os", "Content-Profile": "os", Prefer: "return=representation", ...(init.headers ?? {}) },
    });
    return r.json();
  };
  const post = (table, row) => api(table, { method: "POST", body: JSON.stringify(row) });
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const today = iso(new Date());
  const yesterday = iso(new Date(Date.now() - 86_400_000));
  const panel = `document.querySelector('[data-testid=today]')`;
  const text = () => b.eval(`${panel}?.innerText ?? ''`);
  const open = async () => {
    await b.goto(`${ctx.base}/admin/`, 200);
    await b.waitFor(`!!${panel}`, 15000);
    await sleep(300);
  };

  // Seed through the API so the checks don't depend on what earlier suites left.
  const [overdue] = await post("tasks", { title: "Today panel: overdue", due_on: yesterday });
  await post("tasks", { title: "Today panel: due", due_on: today, priority: 1 });
  await post("tasks", { title: "Today panel: next week", due_on: iso(new Date(Date.now() + 7 * 86_400_000)) });
  const [habit] = await post("habits", { name: "Today panel habit", cadence: "daily", target: 1 });
  const [cal] = await post("calendars", { name: "Today panel cal" });
  await post("events", { calendar_id: cal.id, title: "Today panel event", all_day: true, start_on: today, end_on: today });
  // A meeting 20 minutes from now (unless that's already tomorrow).
  const soon = new Date(Date.now() + 20 * 60_000);
  const meetingToday = iso(soon) === today;
  if (meetingToday) await post("events", { calendar_id: cal.id, title: "Today panel meeting", all_day: false, starts_at: soon.toISOString(), ends_at: new Date(soon.getTime() + 30 * 60_000).toISOString() });

  await open();
  const t = await text();
  ctx.check("today: shows tasks due today and overdue, not later ones", t.includes("Today panel: overdue") && t.includes("Today panel: due") && !t.includes("next week"), t.slice(0, 300));
  ctx.check("today: shows today's events", t.includes("Today panel event"));
  if (meetingToday) {
    // Other suites may leave an event on now or sooner; then that one leads.
    const next = await b.eval(`(() => { const p = document.querySelector('[data-testid=next-up]'); return p ? p.dataset.state + '|' + p.textContent : ''; })()`);
    ctx.check("today: a heads-up for the next event, with how soon", next.startsWith("now|") || /^soon\|.+ in ([1-9]|1\d|2[01]) min\.$/.test(next), next);
  }
  ctx.check("today: shows reviews due and focus time", (await b.eval(`!!document.querySelector('[data-testid=today-reviews]') && !!document.querySelector('[data-testid=today-focus]')`)) === true);

  // Act from the Overview: complete a task, tick a habit.
  await b.eval(`document.querySelector('[aria-label=${q(`Complete ${overdue.title}`)}]').click()`);
  await b.eval(`document.querySelector('[data-habit-tick=${q(habit.name)}]').click()`);
  await sleep(600);
  await open();
  // It moves from the to-do list to the "Behind you" log, so look at the list.
  ctx.check("today: a task completed here is saved", !(await b.eval(`!!document.querySelector('[data-today-task=${q("Today panel: overdue")}]')`)));
  ctx.check("today: a habit ticked here is saved", !(await b.eval(`!!document.querySelector('[data-habit-tick=${q(habit.name)}]')`)));
  const saved = await api(`tasks?id=eq.${overdue.id}&select=status`);
  ctx.check("…as done in the database", saved[0]?.status === "done", JSON.stringify(saved));

  // Finishing everything due from the Overview says so.
  for (let i = 0; i < 20; i++) {
    const left = await b.eval(`document.querySelectorAll('[data-today-task] button[aria-label^="Complete"]').length`);
    if (!left) break;
    await b.eval(`document.querySelector('[data-today-task] button[aria-label^="Complete"]').click()`);
    await sleep(250);
  }
  ctx.check("today: finishing the last task due gets a cheer", Boolean(await b.waitFor(`document.body.innerText.includes('Today’s list is clear')`).catch(() => false)));

  // ── The capture box ──
  const box = `document.querySelector('#capture-input')`;
  const guess = () => b.eval(`document.querySelector('[data-testid=capture-guess]')?.dataset.kind ?? ''`);
  const type = (value) =>
    b.eval(`(() => {
      const el = ${box};
      el.focus();
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, ${q(value)});
      el.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
  const submit = () => b.eval(`${box}.form.requestSubmit()`);
  const rows = (path) => api(path);
  const tomorrow = iso(new Date(Date.now() + 86_400_000));

  const [acct] = await post("accounts", { name: "Capture Chequing", currency: "CAD" });
  await post("categories", { name: "Snacks", kind: "expense" });
  const [water] = await post("habits", { name: "Capture water", cadence: "daily", target: 8, unit: "glasses" });
  await open();
  await b.waitFor(`!!${box} && !${box}.disabled`, 10000);

  await type("Capture box task tmrw");
  await sleep(100);
  ctx.check("capture: a plain line is guessed as a task", (await guess()) === "task", await guess());
  await submit();
  await sleep(700);
  const made = await rows(`tasks?title=eq.${encodeURIComponent("Capture box task")}&select=id,due_on`);
  ctx.check("capture: …and saved with its date", made[0]?.due_on === tomorrow, JSON.stringify(made));
  ctx.check("capture: the box clears after saving", (await b.eval(`${box}.value`)) === "");

  // Undo from the toast takes it back.
  await b.eval(`[...document.querySelectorAll('[role=status] button')].find(x => x.textContent === 'Undo').click()`);
  await sleep(700);
  ctx.check("capture: Undo removes what was saved", (await rows(`tasks?title=eq.${encodeURIComponent("Capture box task")}&select=id`)).length === 0);

  await type("$4.50 snacks");
  await sleep(100);
  ctx.check("capture: money is guessed as an expense", (await guess()) === "expense", await guess());
  await submit();
  await sleep(700);
  const spent = await rows(`transactions?account_id=eq.${acct.id}&select=amount,payee,category_id`);
  ctx.check("capture: …saved as spending on the account, with the category", Number(spent[0]?.amount) === -4.5 && !!spent[0]?.category_id, JSON.stringify(spent));

  // Tab picks another kind; so does tapping one.
  await type("worried about the capture exam");
  await sleep(100);
  const first = await guess();
  await b.eval(`${box}.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }))`);
  await sleep(100);
  ctx.check("capture: a worry is guessed, and Tab moves to the next kind", first === "worry" && (await guess()) === "task", `${first} → ${await guess()}`);
  await b.eval(`[...document.querySelectorAll('[aria-label="Save it as"] button')].find(x => x.textContent === 'Good thing').click()`);
  await sleep(100);
  await submit();
  await sleep(700);
  ctx.check("capture: the kind you pick is the one saved", (await rows(`good_things?text=eq.${encodeURIComponent("Worried about the capture exam")}&select=id`)).length === 1);

  // A habit goes up by one, and the plan panel shows it without a reload.
  await type("capture water");
  await sleep(100);
  ctx.check("capture: a habit name alone logs the habit", (await guess()) === "habit", await guess());
  await submit();
  await sleep(900);
  const logs = await rows(`habit_logs?habit_id=eq.${water.id}&select=value`);
  ctx.check("capture: …one glass", logs[0]?.value === 1, JSON.stringify(logs));
  ctx.check("capture: the plan panel refreshes with it", (await text()).includes("1/8"), (await text()).slice(0, 400));
  await b.eval(`document.querySelector('[data-habit-tick=${q(water.name)}]').click()`);
  await sleep(700);
  ctx.check("today: a counted habit goes up one tap at a time", (await rows(`habit_logs?habit_id=eq.${water.id}&select=value`))[0]?.value === 2);
  ctx.check("today: a ring shows how much of the day is done", await b.eval(`!!document.querySelector('[data-testid=day-ring]')`));

  // The command menu captures what it can't find.
  await b.eval(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }))`);
  await b.waitFor(`!!document.querySelector('[aria-label="Search commands"]')`, 5000);
  await b.eval(`(() => {
    const el = document.querySelector('[aria-label="Search commands"]');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, 'zebra capture from menu');
    el.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await b.waitFor(`!!document.querySelector('#cmd-capture')`, 5000).catch(() => false);
  ctx.check("palette: offers to capture a line that matches nothing", await b.eval(`document.querySelector('#cmd-capture')?.textContent.startsWith('Task: zebra capture from menu') ?? false`), await b.eval(`document.querySelector('#cmd-list')?.innerText ?? ''`));
  await b.eval(`document.querySelector('#cmd-capture').click()`);
  await sleep(800);
  ctx.check("palette: …and saves it", (await rows(`tasks?title=eq.${encodeURIComponent("zebra capture from menu")}&select=id`)).length === 1);

  // The site gets one line on Today; its full overview has its own page.
  ctx.check("today: one line about the site, linking to its overview", await b.eval(`document.querySelector('[data-testid=site-glance]')?.getAttribute('href')?.endsWith('/admin/site/') ?? false`));

  // ── Morning plan and evening wrap-up (times forced through their settings) ──
  const tomorrowIso = iso(new Date(Date.now() + 86_400_000));
  const setInput = (selector, value) =>
    b.eval(`(() => {
      const el = document.querySelector(${q(selector)});
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, ${q(value)});
      el.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
  const clickText = (scope, label) => b.eval(`[...document.querySelectorAll(${q(scope)})].find(x => x.textContent.trim() === ${q(label)}).click()`);
  const hour = new Date().getHours();
  if (hour >= 4 && hour < 23) {
    const [due] = await post("tasks", { title: "Ritual due", due_on: today, estimate_min: 60 });
    const [started] = await post("tasks", { title: "Ritual started", start_on: today, due_on: iso(new Date(Date.now() + 5 * 86_400_000)) });
    await b.eval(`localStorage.setItem('ritual-times', JSON.stringify({ wrap: '23:59', dayEnd: '23:59' })); localStorage.removeItem('ritual-done')`);
    await open();
    await b.waitFor(`!!document.querySelector('[data-testid=plan-day]')`, 10000).catch(() => false);
    const row = (title) => `document.querySelector('[data-plan-task=${q(title)}] input[type=checkbox]')`;
    ctx.check("plan: the morning card offers what's due (ticked) and what's started (not)", (await b.eval(`${row(due.title)}?.checked === true && ${row(started.title)}?.checked === false`)) === true);
    const fitBefore = await b.eval(`document.querySelector('[data-testid=plan-fit]').textContent`);
    await b.eval(`${row(started.title)}.click()`);
    await sleep(100);
    ctx.check("plan: ticking a task changes the time check", fitBefore !== (await b.eval(`document.querySelector('[data-testid=plan-fit]').textContent`)), fitBefore);
    await b.eval(`${row(due.title)}.click()`);
    await sleep(100);
    ctx.check("plan: unticking something due says it moves to tomorrow", await b.eval(`document.querySelector('[data-testid=plan-day]').innerText.includes('moves to tomorrow')`));
    await clickText("[data-testid=plan-day] button", "Start my day");
    await sleep(900);
    const [d1] = await rows(`tasks?id=eq.${due.id}&select=due_on`);
    const [s1] = await rows(`tasks?id=eq.${started.id}&select=due_on`);
    ctx.check("plan: Start my day puts what you picked on today and moves the rest to tomorrow", s1?.due_on === today && d1?.due_on === tomorrowIso, JSON.stringify({ d1, s1 }));
    ctx.check("plan: …and the card goes away for today", !(await b.eval(`!!document.querySelector('[data-testid=plan-day]')`)));
  }

  // Before 4 am the wrap-up is for the day that just ended (as on the page).
  const wrapDay = hour < 4 ? iso(new Date(Date.now() - 86_400_000)) : today;
  const afterWrap = iso(new Date(new Date(`${wrapDay}T12:00`).getTime() + 86_400_000));
  const [left] = await post("tasks", { title: "Ritual left", due_on: wrapDay });
  await b.eval(`localStorage.setItem('ritual-times', JSON.stringify({ wrap: '00:00', dayEnd: '23:59' })); localStorage.removeItem('ritual-done')`);
  await open();
  await b.waitFor(`!!document.querySelector('[data-testid=wrap-day]')`, 10000).catch(() => false);
  ctx.check("wrap: the evening card shows what's still due", await b.eval(`!!document.querySelector('[data-wrap-task=${q(left.title)}]')`));
  await b.eval(`[...document.querySelectorAll('[data-wrap-task=${q(left.title)}] button')].find(x => x.textContent === 'Tomorrow').click()`);
  await sleep(700);
  ctx.check("wrap: a task moved to tomorrow is saved", (await rows(`tasks?id=eq.${left.id}&select=due_on`))[0]?.due_on === afterWrap);
  await setInput('[aria-label="Good thing 1"]', "Ritual good thing");
  await setInput('input[placeholder="One thing to start with"]', "Ritual first thing");
  await clickText("[data-testid=wrap-day] button", "Finish the day");
  await sleep(900);
  ctx.check("wrap: the good things are saved", (await rows(`good_things?text=eq.${encodeURIComponent("Ritual good thing")}&select=day`))[0]?.day === wrapDay);
  const [firstThing] = await rows(`tasks?title=eq.${encodeURIComponent("Ritual first thing")}&select=due_on,priority`);
  ctx.check("wrap: tomorrow's first thing becomes a task for tomorrow", firstThing?.due_on === afterWrap && firstThing?.priority === 2, JSON.stringify(firstThing));
  ctx.check("wrap: …and the card goes away", !(await b.eval(`!!document.querySelector('[data-testid=wrap-day]')`)));
  await b.eval(`localStorage.removeItem('ritual-times'); localStorage.removeItem('ritual-done')`);

  // ── This week's focus: set on Today, ticked on Today, carried in the weekly review ──
  const mondayOf = (d) => { const x = new Date(d); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return iso(x); };
  const thisMonday = mondayOf(new Date());
  const nextMonday = iso(new Date(new Date(`${thisMonday}T12:00`).getTime() + 7 * 86_400_000));
  const goalNote = async (monday) => (await rows(`notes?select=id,body_md,tags,folder`)).find((n) => (n.tags ?? []).includes(`week-${monday}`));
  await open();
  await b.waitFor(`!!document.querySelector('[data-testid=week-focus]')`, 10000).catch(() => false);
  ctx.check("goals: Today nudges you to set this week's focus", await b.eval(`document.querySelector('[data-testid=week-focus]').innerText.includes('No goals set for this week')`));
  await clickText("[data-testid=week-focus] button", "Pick three things that would make it a good week");
  await b.waitFor(`!!document.querySelector('[data-testid=goal-editor]')`, 3000);
  await setInput('[aria-label="Goal 1"]', "Finish the Cisco module");
  await setInput('[aria-label="Goal 2"]', "Gym three times");
  await clickText("[data-testid=week-focus] button", "Save goals");
  await sleep(700);
  const focusNote = await goalNote(thisMonday);
  ctx.check("goals: saved as a checklist note in Reviews", focusNote?.folder === "Reviews" && focusNote?.body_md === "- [ ] Finish the Cisco module\n- [ ] Gym three times", JSON.stringify(focusNote));
  await b.eval(`document.querySelector('[data-testid=week-focus] [data-goal="Gym three times"] input').click()`);
  await sleep(700);
  ctx.check("goals: ticking a goal on Today saves it", (await goalNote(thisMonday))?.body_md.includes("- [x] Gym three times"));

  await b.goto(`${ctx.base}/admin/review/`, 300);
  await b.waitFor(`!!document.querySelector('[data-testid=review-week-focus]')`, 15000).catch(() => false);
  const rf = await b.eval(`document.querySelector('[data-testid=review-week-focus]')?.innerText ?? ''`);
  ctx.check("review: shows this week's focus and how it went", rf.includes("Finish the Cisco module") && rf.includes("1 of 2 done"), rf.slice(0, 300));
  ctx.check("review: next week starts with what's still open", (await b.eval(`document.querySelector('[data-testid=review-week-focus] [aria-label="Goal 1"]')?.value`)) === "Finish the Cisco module");
  await setInput('[data-testid=review-week-focus] [aria-label="Goal 2"]', "Write one lab write-up");
  await clickText("[data-testid=review-week-focus] button", "Save goals");
  await sleep(700);
  ctx.check("review: next week's focus is saved for next week", (await goalNote(nextMonday))?.body_md === "- [ ] Finish the Cisco module\n- [ ] Write one lab write-up", JSON.stringify(await goalNote(nextMonday)));

  // ── Your year: a square a day, by mood or by how much got done ──
  await b.eval(`localStorage.removeItem('year-mode')`);
  await open();
  await b.waitFor(`!!document.querySelector('[data-testid=year] [data-day]')`, 15000).catch(() => false);
  const squares = await b.eval(`document.querySelectorAll('[data-testid=year] [data-day]').length`);
  const year = Number(today.slice(0, 4));
  const daysInYear = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0 ? 366 : 365;
  ctx.check("year: one square for every day of the year", squares === daysInYear, String(squares));
  ctx.check("year: starts on mood, with how many days have a check-in", /days with a check-in/.test(await b.eval(`document.querySelector('[data-testid=year-summary]').textContent`)));
  await b.eval(`[...document.querySelectorAll('[data-testid=year] [role=radio]')].find(x => x.textContent === 'Done').click()`);
  await sleep(150);
  const doneToday = await b.eval(`Number(document.querySelector('[data-testid=year] [data-day=${q(today)}]').dataset.value)`);
  ctx.check("year: Done counts what got done today", doneToday >= 3, String(doneToday));
  ctx.check("year: the view is remembered", (await b.eval(`localStorage.getItem('year-mode')`)) === "done");
  await b.eval(`localStorage.removeItem('year-mode')`);

  // ── On a phone: the bottom bar, capture from anywhere, the menu behind More ──
  await b.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await b.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  try {
    await b.goto(`${ctx.base}/admin/tasks/`, 300);
    await b.waitFor(`!!document.querySelector('[data-testid=bottom-bar]')`, 10000);
    ctx.check("phone: the bottom bar shows, with the current page marked", await b.eval(`(() => { const bar = document.querySelector('[data-testid=bottom-bar]'); return bar.getBoundingClientRect().height > 0 && bar.querySelector('[aria-current=page]')?.textContent === 'Tasks'; })()`));
    await b.eval(`document.querySelector('[data-testid=bottom-bar] [aria-label=Capture]').click()`);
    await b.waitFor(`document.activeElement?.id === 'capture-input'`, 8000).catch(() => false);
    ctx.check("phone: + opens the capture box, ready to type", await b.eval(`document.activeElement?.id === 'capture-input' && !!document.querySelector('[role=dialog][aria-label=Capture]')`));
    await type("Phone capture task");
    await sleep(100);
    await submit();
    await sleep(800);
    ctx.check("phone: …saves it and closes", (await rows(`tasks?title=eq.${encodeURIComponent("Phone capture task")}&select=id`)).length === 1 && !(await b.eval(`!!document.querySelector('[role=dialog][aria-label=Capture]')`)));
    await clickText("[data-testid=bottom-bar] button", "More");
    await sleep(200);
    ctx.check("phone: More opens the full menu", await b.eval(`!!document.querySelector('button[aria-label="Close menu"]')`));
    const wide = await b.eval(`document.documentElement.scrollWidth - innerWidth`);
    ctx.check("phone: nothing scrolls sideways", wide <= 0, String(wide));
  } finally {
    await b.send("Emulation.setTouchEmulationEnabled", { enabled: false });
    await b.send("Emulation.clearDeviceMetricsOverride");
  }

  // A paused project: requests never answer. The admin says so instead of spinning forever.
  await ctx.control("down");
  try {
    await b.goto(`${ctx.base}/admin/`, 200);
    ctx.check("outage: a slow database is mentioned while waiting", Boolean(await b.waitFor(`document.body.innerText.includes('Still waiting for the database')`, 8000).catch(() => false)));
    ctx.check(
      "outage: …and then explained, with a way to try again",
      Boolean(await b.waitFor(`document.body.innerText.includes('The database isn’t answering') && [...document.querySelectorAll('button')].some((x) => x.textContent.trim() === 'Try again')`, 25000).catch(() => false)),
    );
  } finally {
    await ctx.control("up");
  }
  await b.goto(`${ctx.base}/admin/`, 200);
  ctx.check("outage: …and the admin opens again once it's back", Boolean(await b.waitFor(`!!${panel}`, 15000).catch(() => false)));
}
