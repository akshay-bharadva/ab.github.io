// PersonalOS Calendar, end to end against the mock database. Runs signed in, after the os suite.
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const plus = (day, n) => {
  const [y, m, d] = day.split("-").map(Number);
  return iso(new Date(y, m - 1, d + n));
};

export async function calendarSuite(ctx) {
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
      const btn = [...${scope}.querySelectorAll('button, [role=tab]')].find(x => (x.getAttribute('aria-label') || x.textContent.trim()) === ${q(label)} && !x.disabled);
      if (!btn) throw new Error('no button ' + ${q(label)});
      btn.click();
    })()`);
  const count = (sel) => b.eval(`document.querySelectorAll(${q(sel)}).length`);
  const has = (s, ms = 8000) => b.waitFor(`document.body.innerText.includes(${q(s)})`, ms).then(Boolean, () => false);
  const ready = () => b.waitFor(`!document.body.innerText.includes('Checking your session') && !document.querySelector('main .animate-pulse')`).then(() => sleep(200));
  const open = async () => {
    await b.goto(`${ctx.base}/admin/calendar/`, 200);
    await b.waitFor(`location.pathname === '/admin/calendar/'`);
    await ready();
  };
  const submitEvent = async () => {
    await b.eval(`document.querySelector('#event-title').form.requestSubmit()`);
    await b.waitFor(`!document.querySelector('#event-title')`, 8000).catch(() => {});
    await sleep(200);
  };
  const week = (title) => `[data-testid=week] [data-day] [data-event=${q(title).replace(/'/g, "\\'")}]`;

  const today = iso(new Date());
  const monday = plus(today, -((new Date().getDay() + 6) % 7));
  const wednesday = plus(monday, 2);

  const anon = await fetch("http://localhost:8787/rest/v1/events?select=*", { headers: { apikey: "x", "Accept-Profile": "os" } });
  ctx.check("calendar: the public key can't read events", anon.status === 401, `HTTP ${anon.status}`);

  // A task due today, to see it on the calendar.
  await b.goto(`${ctx.base}/admin/tasks/`, 200);
  await b.waitFor(`location.pathname === '/admin/tasks/'`);
  await ready();
  await fill("#quick-add", "Pay rent today");
  await b.eval(`document.querySelector('#quick-add').form.requestSubmit()`);
  ctx.check("calendar: (setup) a task due today was added", Boolean(await b.waitFor(`!!document.querySelector('[data-task="Pay rent"]')`).catch(() => false)));

  await open();
  ctx.check("calendar: with no calendars, it says the first event makes one", await has("Your first event creates"));

  // One-off event, created from the button.
  await click("New event");
  await b.waitFor(`!!document.querySelector('#event-title')`);
  await fill("#event-title", "Dentist");
  await fill("#event-start-date", today);
  await fill("#event-start-time", "10:00");
  await fill("#event-end-time", "11:30");
  await fill("#event-location", "High Street");
  await submitEvent();
  await open();
  ctx.check("calendar: an event is saved and shown in the week", (await count(week("Dentist"))) === 1);
  ctx.check("calendar: the first event made a Personal calendar", (await count('[data-calendar="Personal"]')) === 1);
  const height = await b.eval(`document.querySelector(${q(week("Dentist"))}).getBoundingClientRect().height`);
  ctx.check("calendar: its block is 90 minutes tall", Math.abs(height - 72 + 2) <= 3, `${height}px`);
  ctx.check("calendar: tasks due today show too", (await count('[data-testid=week] [data-due-task="Pay rent"]')) === 1);

  // Validation.
  await click("New event");
  await b.waitFor(`!!document.querySelector('#event-title')`);
  await fill("#event-title", "Backwards");
  await fill("#event-start-time", "15:00");
  await fill("#event-end-time", "14:00");
  await b.eval(`document.querySelector('#event-title').form.requestSubmit()`);
  ctx.check("calendar: an end before the start is explained", await has("It ends before it starts."));
  await click("Close event");

  // A repeating event: every weekday from Monday, at 09:00.
  await click("New event");
  await b.waitFor(`!!document.querySelector('#event-title')`);
  await fill("#event-title", "Standup");
  await fill("#event-start-date", monday);
  await fill("#event-start-time", "09:00");
  await fill("#event-end-time", "09:15");
  await fill("#event-repeat", "WEEKDAYS");
  ctx.check("calendar: the repeat is described in words", (await b.eval(`document.querySelector('[data-testid=rule-label]')?.textContent`)) === "Every weekday");
  await submitEvent();
  ctx.check("calendar: a weekday series fills Monday to Friday", (await count(week("Standup"))) === 5);

  // Skip Wednesday only.
  await b.eval(`document.querySelector('[data-testid=week] [data-day="${wednesday}"] [data-event="Standup"]').click()`);
  await b.waitFor(`!!document.querySelector('#event-title')`);
  ctx.check("calendar: opening one occurrence says edits apply to the series", await has("apply to the whole series"));
  await click("Delete…");
  await b.eval(`[...document.querySelectorAll('[data-drawer] button')].find(x => x.textContent.startsWith('Only ')).click()`);
  await sleep(400);
  await open();
  ctx.check("calendar: one occurrence can be removed and stays removed", (await count(week("Standup"))) === 4 && (await count(`[data-day="${wednesday}"] [data-event="Standup"]`)) === 0);

  // Rename the series.
  await b.eval(`document.querySelector(${q(week("Standup"))}).click()`);
  await b.waitFor(`!!document.querySelector('#event-title')`);
  await fill("#event-title", "Team standup");
  await submitEvent();
  ctx.check("calendar: editing renames every occurrence", (await count(week("Team standup"))) === 4 && (await count(week("Standup"))) === 0);

  // It continues next week.
  await click("Next");
  await sleep(200);
  ctx.check("calendar: the series continues next week", (await count(week("Team standup"))) === 5);
  await click("Today");

  // An all-day event over two days.
  await click("New event");
  await b.waitFor(`!!document.querySelector('#event-title')`);
  await fill("#event-title", "Conference");
  await b.eval(`document.querySelector('#event-all-day').click()`);
  await b.waitFor(`!document.querySelector('#event-start-time')`);
  await fill("#event-start-date", monday);
  await fill("#event-end-date", plus(monday, 1));
  await submitEvent();
  ctx.check("calendar: an all-day event covers each of its days", (await count('[data-testid=week] [aria-label="All day"] [data-event="Conference"]')) === 2);

  // Month and agenda, by keyboard.
  await b.eval(`document.activeElement?.blur(); window.dispatchEvent(new KeyboardEvent('keydown', { key: 'm' }))`);
  await b.waitFor(`!!document.querySelector('[data-testid=month]')`);
  ctx.check("calendar: M opens the month, with the events", (await count('[data-testid=month] [data-event="Dentist"]')) === 1);
  await click("agenda");
  await b.waitFor(`!!document.querySelector('[data-testid=agenda]')`);
  ctx.check("calendar: the agenda lists what's coming", (await has("High Street")) && (await count('[data-testid=agenda] [data-event="Dentist"]')) === 1);
  await click("week");

  // Hiding a calendar, then deleting it with its events.
  await b.eval(`document.querySelector('[data-calendar="Personal"] label').click()`);
  await sleep(300);
  ctx.check("calendar: hiding a calendar hides its events", (await count(week("Dentist"))) === 0);
  await b.eval(`document.querySelector('[data-calendar="Personal"] label').click()`);
  await sleep(300);
  await click("Delete calendar Personal");
  await click("Delete all");
  await sleep(400);
  await open();
  ctx.check("calendar: deleting a calendar removes its events", (await count('[data-testid=week] [data-event]')) === 0 && (await count("[data-calendar]")) === 0);

  // Overlapping events sit side by side (and leave the screen populated for --shots).
  const add = async (title, day, from, to, repeat = "") => {
    await click("New event");
    await b.waitFor(`!!document.querySelector('#event-title')`);
    await fill("#event-title", title);
    await fill("#event-start-date", day);
    await fill("#event-start-time", from);
    await fill("#event-end-time", to);
    if (repeat) await fill("#event-repeat", repeat);
    await submitEvent();
  };
  await add("Focus time", monday, "09:30", "12:00", "WEEKDAYS");
  await add("Design review", plus(monday, 1), "10:00", "11:00");
  await add("Lunch with Sam", plus(monday, 3), "12:30", "13:30");
  const widths = await b.eval(`['Focus time', 'Design review'].map(t => Math.round(document.querySelector('[data-day="${plus(monday, 1)}"] [data-event="' + t + '"]').getBoundingClientRect().width))`);
  const lone = await b.eval(`Math.round(document.querySelector('[data-day="${plus(monday, 2)}"] [data-event="Focus time"]').getBoundingClientRect().width)`);
  ctx.check("calendar: overlapping events share the column", widths[0] === widths[1] && widths[0] < lone * 0.6, `${widths} vs ${lone}`);
}
