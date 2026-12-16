// The Overview's Today panel, against the mock database. Runs signed in, after the module suites.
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
  await b.eval(`document.querySelector('[aria-label=${q(`Mark ${habit.name} done`)}]').click()`);
  await sleep(600);
  await open();
  const after = await text();
  ctx.check("today: a task completed here is saved", !after.includes("Today panel: overdue"));
  ctx.check("today: a habit ticked here is saved", !(await b.eval(`!!document.querySelector('[aria-label=${q(`Mark ${habit.name} done`)}]')`)));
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
}
