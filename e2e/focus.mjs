// PersonalOS Focus, end to end against the mock database. Runs signed in, after the os suite.
// Time passing is simulated by moving a session's start back through the API.
export async function focusSuite(ctx) {
  // Sessions below are moved up to 50 minutes back and must still count as
  // today. Right after midnight that's impossible, so the suite waits it out.
  const sinceMidnight = (Date.now() - new Date().setHours(0, 0, 0, 0)) / 60_000;
  if (sinceMidnight < 35) {
    console.log("– focus: skipped in the first 35 minutes after midnight (its sessions would start yesterday)");
    return;
  }
  const b = ctx.browser;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const q = (s) => JSON.stringify(s);
  const fill = (selector, value) =>
    b.eval(`(() => {
      const el = document.querySelector(${q(selector)});
      if (!el) throw new Error('no field ' + ${q(selector)});
      const proto = el instanceof HTMLSelectElement ? HTMLSelectElement : HTMLInputElement;
      Object.getOwnPropertyDescriptor(proto.prototype, 'value').set.call(el, ${q(value)});
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
  const click = (label) =>
    b.eval(`(() => {
      const btn = [...document.querySelectorAll('button')].find(x => (x.getAttribute('aria-label') || x.textContent.trim()) === ${q(label)} && !x.disabled);
      if (!btn) throw new Error('no button ' + ${q(label)});
      btn.click();
    })()`);
  const state = () => b.eval(`document.querySelector('[aria-label=Timer]')?.dataset.state`);
  const waitState = (s, ms = 8000) => b.waitFor(`document.querySelector('[aria-label=Timer]')?.dataset.state === ${q(s)}`, ms).then(Boolean, () => false);
  const has = (s, ms = 8000) => b.waitFor(`((document.querySelector('main')?.innerText ?? '') + (document.getElementById('record-column')?.innerText ?? '')).includes(${q(s)})`, ms).then(Boolean, () => false);
  const open = async () => {
    await b.goto(`${ctx.base}/admin/focus/`, 200);
    await b.waitFor(`location.pathname === '/admin/focus/' && !!document.querySelector('[aria-label=Timer]')`, 15000);
    await sleep(300);
  };
  const api = async (path, init = {}) => {
    const token = await b.eval(`JSON.parse(sessionStorage.getItem('admin-auth')).access_token`);
    const r = await fetch(`http://localhost:8787/rest/v1/${path}`, {
      ...init,
      headers: { apikey: "x", Authorization: `Bearer ${token}`, "Content-Type": "application/json", "Accept-Profile": "os", "Content-Profile": "os", Prefer: "return=representation", ...(init.headers ?? {}) },
    });
    return r.json();
  };
  const clockSec = async () => {
    const t = await b.eval(`document.querySelector('[data-testid=clock]')?.textContent ?? ''`);
    const parts = t.split(":").map(Number);
    return parts.reduce((s, p) => s * 60 + p, 0);
  };

  const anon = await fetch("http://localhost:8787/rest/v1/focus_sessions?select=*", { headers: { apikey: "x", "Accept-Profile": "os" } });
  ctx.check("focus: the public key can't read sessions", anon.status === 401, `HTTP ${anon.status}`);

  await open();
  ctx.check("focus: it starts idle, with nothing recorded", (await state()) === "idle" && (await has("Your finished sessions show here")));

  // Start 25 minutes on a task.
  const task = await b.eval(`document.querySelector('#focus-task').options[1]?.textContent ?? ''`);
  await b.eval(`(() => { const s = document.querySelector('#focus-task'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, s.options[1].value); s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await click("Start 25 min");
  ctx.check("focus: starting shows a 25-minute countdown", (await waitState("running")) && (await clockSec()) > 24 * 60 && (await clockSec()) <= 25 * 60);
  ctx.check("focus: the tab title shows the clock", /^\d+:\d\d · Focus$/.test(await b.eval("document.title")), await b.eval("document.title"));

  await open();
  ctx.check("focus: a running session survives a reload", (await state()) === "running" && (await has(task)));
  await click("5 min");
  await b.waitFor(`(() => { const [m] = document.querySelector('[data-testid=clock]').textContent.split(':').map(Number); return m >= 29; })()`, 5000);
  ctx.check("focus: +5 min extends it", (await clockSec()) > 29 * 60);

  // Time passes: move the start back 31 minutes; the open page ends it at its planned time.
  await fill("#focus-note", "Drafted the intro");
  await sleep(1500); // saved shortly after typing
  const [running] = await api("focus_sessions?ended_at=is.null&select=*");
  await api(`focus_sessions?id=eq.${running.id}`, { method: "PATCH", body: JSON.stringify({ started_at: new Date(Date.now() - 31 * 60_000).toISOString() }) });
  await open(); // reload picks up the moved start
  await waitState("finished");
  ctx.check("focus: a session that ran out ends at its planned length", await has("30 min of focus"));
  ctx.check("focus: it appears in recent sessions with its note", (await has("Drafted the intro")) && (await has(task)));
  const wrapText = () => b.eval(`[...document.querySelectorAll('[data-testid=focus-wrap]')].map(x => x.textContent).join(' | ')`);
  ctx.check("focus: the end of a session says how far to today's goal", (await wrapText()) === "30 min today, 30 min to your goal.", await wrapText());
  ctx.check("…and the day's ring shows it", (await b.eval(`document.querySelector('[data-testid=day-ring]').getAttribute('aria-label')`)) === "30 of 60 minutes today");
  await click("Mark the task done");
  await b.waitFor(`document.body.innerText.includes('Completed')`);
  const doneTask = (await api("tasks?select=title,status")).find((t) => t.title === task);
  ctx.check("focus: the task worked on can be marked done from the summary", doneTask?.status === "done", JSON.stringify(doneTask));

  // A break, then skip it.
  await click(`Take a 5-minute break`);
  ctx.check("focus: a break counts down", (await waitState("break")) && /^Break \d/.test(await b.eval("document.title")));
  await click("Skip the break");
  await waitState("idle");

  // Left running with the tab closed: ends at the plan, not now. 50 minutes
  // back, not hours: started yesterday, it wouldn't count today (a run soon
  // after midnight failed that way).
  await api("focus_sessions", { method: "POST", body: JSON.stringify({ planned_min: 25, kind: "pomodoro", started_at: new Date(Date.now() - Math.min(50, sinceMidnight - 2) * 60_000).toISOString() }) });
  await open();
  ctx.check("focus: a session left running while away ends at its planned time", (await waitState("finished")) && (await has("while you were away")) && (await has("25 min of focus")));
  ctx.check("focus: the week adds up only focused time", (await b.eval(`document.querySelector('[data-testid=week-total]').textContent`)) === "55 min");

  // Reaching zero with the page open: move this page's clock 26 minutes on.
  await click("Start 25 min");
  await waitState("running");
  await b.eval(`(() => { const real = Date.now; Date.now = () => real() + 26 * 60_000; })()`);
  ctx.check("focus: reaching zero with the page open ends the session", (await waitState("finished", 5000)) && (await has("25 min of focus")) && !(await has("while you were away", 500)));
  ctx.check("focus: reaching the daily goal says so", (await wrapText()).startsWith("That’s your 1 h for today.") && (await b.eval(`!!document.querySelector('[data-testid=day-ring][data-full]')`)), await wrapText());
  await open(); // a fresh page with the real clock
  const afterLive = await b.eval(`document.querySelector('[data-testid=week-total]').textContent`);
  ctx.check("focus: …and it counts in the week", afterLive === "1 h 20 min", afterLive);

  // Stopping within a minute cancels instead of recording.
  const before = await b.eval(`document.querySelectorAll('[data-session]').length`);
  await click("Start 25 min");
  await waitState("running");
  await click("Stop");
  await waitState("idle");
  await sleep(300);
  ctx.check("focus: stopping within a minute keeps nothing", (await b.eval(`document.querySelectorAll('[data-session]').length`)) === before && (await b.eval(`document.body.innerText.includes('Cancelled')`)));

  // Deleting a session.
  await b.eval(`document.querySelector('[data-session] button').click()`);
  await click("Delete");
  await sleep(400);
  await open();
  ctx.check("focus: a session can be deleted", (await b.eval(`document.querySelectorAll('[data-session]').length`)) === before - 1);
}
