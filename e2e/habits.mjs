// PersonalOS Habits, end to end against the mock database. Runs signed in, after the os suite.
export async function habitsSuite(ctx) {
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
  const click = (label, scope = "document") =>
    b.eval(`(() => {
      const btn = [...${scope}.querySelectorAll('button')].find(x => (x.getAttribute('aria-label') || x.textContent.trim()) === ${q(label)} && !x.disabled);
      if (!btn) throw new Error('no button ' + ${q(label)});
      btn.click();
    })()`);
  const row = (name) => `document.querySelector('[data-habit=${q(name).replace(/'/g, "\\'")}]')`;
  const rowText = (name) => b.eval(`${row(name)}?.innerText ?? ''`);
  const has = (s, ms = 8000) => b.waitFor(`document.body.innerText.includes(${q(s)})`, ms).then(Boolean, () => false);
  const open = async () => {
    await b.goto(`${ctx.base}/admin/habits/`, 200);
    await b.waitFor(`location.pathname === '/admin/habits/' && !document.body.innerText.includes('Checking your session') && !document.querySelector('main .animate-pulse')`);
    await sleep(200);
  };
  const create = async (name, extra = async () => {}) => {
    await click("New habit");
    await b.waitFor(`!!document.querySelector('#habit-name')`);
    await fill("#habit-name", name);
    await extra();
    await click("Create habit");
    await b.waitFor(`!!${row(name)}`);
  };

  const anon = await fetch("http://localhost:8787/rest/v1/habit_logs?select=*", { headers: { apikey: "x", "Accept-Profile": "os" } });
  ctx.check("habits: the public key can't read habit logs", anon.status === 401, `HTTP ${anon.status}`);

  await open();
  ctx.check("habits: an empty list invites the first habit", await has("No habits yet"));

  // Offline: a Save that fails says why beside the button, and the form keeps what was typed.
  await click("New habit");
  await b.waitFor(`!!document.querySelector('#habit-name')`);
  await fill("#habit-name", "Offline habit");
  await b.send("Network.enable");
  await b.send("Network.emulateNetworkConditions", { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await click("Create habit");
  ctx.check("habits: a save that fails offline is explained beside the Save button", !!(await b.waitFor(`document.querySelector('[data-drawer] [data-drawer-problem]')?.innerText.includes('Couldn’t reach the database')`, 8000)), await b.eval(`document.querySelector('[data-drawer-problem]')?.innerText ?? document.querySelector('main [role=alert]')?.innerText ?? 'nothing shown'`));
  ctx.check("…and the form stays open with what was typed", (await b.eval(`document.querySelector('#habit-name')?.value`)) === "Offline habit");
  await b.send("Network.emulateNetworkConditions", { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await b.send("Network.disable");
  await b.eval(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`);
  ctx.check("…and closing it asks before throwing the habit away", await has("Discard your changes?", 3000));
  await click("Discard");
  await b.waitFor(`!document.querySelector('[data-drawer]')`);
  ctx.check("…and once closed, the problem is back at the top of the page", !!(await b.waitFor(`document.querySelector('main [role=alert], main [role=status]')?.innerText.includes('Couldn’t reach the database')`, 3000)));
  await open();

  // A yes/no daily habit: tick today, survives a reload, streak shows.
  await create("Read 20 pages");
  await click("Done “Read 20 pages” today");
  await b.waitFor(`${row("Read 20 pages")}.innerText.includes('1 day')`).catch(() => {});
  await sleep(300);
  await open();
  ctx.check("habits: ticking today saves and starts a streak", (await rowText("Read 20 pages")).includes("1 day") && (await b.eval(`${row("Read 20 pages")}.querySelector('[aria-pressed="true"][aria-label^="Undo"]') !== null`)));

  // Back-fill yesterday from the week strip: streak becomes 2.
  await b.eval(`[...${row("Read 20 pages")}.querySelectorAll('ol button')].at(-2).click()`);
  await b.waitFor(`${row("Read 20 pages")}.innerText.includes('2 days')`).catch(() => {});
  ctx.check("habits: filling in yesterday extends the streak", (await rowText("Read 20 pages")).includes("2 days"));

  // Undo today: the streak keeps yesterday's run (today is still open).
  await click("Undo “Read 20 pages” for today");
  await sleep(400);
  ctx.check("habits: undoing today keeps yesterday's run alive", (await rowText("Read 20 pages")).includes("1 day"));

  // A counted habit: 8 glasses; done only at the target.
  await create("Water", async () => {
    await fill("#habit-target", "3");
    await fill("#habit-unit", "glasses");
  });
  for (let i = 0; i < 2; i++) {
    await click("One more glasses", row("Water"));
    await sleep(250);
  }
  ctx.check("habits: counting up below the target isn't done yet", (await rowText("Water")).includes("2/3") && (await rowText("Water")).includes("0 days"));
  await click("One more glasses", row("Water"));
  await b.waitFor(`${row("Water")}.innerText.includes('1 day')`).catch(() => {});
  ctx.check("habits: reaching the target counts the day", (await rowText("Water")).includes("3/3") && (await rowText("Water")).includes("1 day"));
  await open();
  ctx.check("habits: the count is saved as one log for the day", (await rowText("Water")).includes("3/3"));

  // A weekly habit shows progress this week.
  await create("Gym", async () => {
    await fill("#habit-cadence", "weekly");
    await b.waitFor(`!!document.querySelector('#habit-tpw')`);
    await fill("#habit-tpw", "3");
  });
  ctx.check("habits: weekly habits show this week's count", (await rowText("Gym")).includes("3× a week") && (await rowText("Gym")).includes("0 of 3 this week"));
  await click("Done “Gym” today");
  await b.waitFor(`${row("Gym")}.innerText.includes('1 of 3 this week')`).catch(() => {});
  ctx.check("habits: a weekly tick counts toward the week", (await rowText("Gym")).includes("1 of 3 this week"));
  ctx.check("habits: the header counts today's progress", await has("of 3 done"));

  // Small rewards: Read was the last thing left today (Gym is ticked for
  // today); then the day before yesterday makes three in a row.
  await click("Done “Read 20 pages” today");
  ctx.check("habits: finishing the day's last habit gets a cheer", await has("All done for today"));
  await sleep(300);
  await b.eval(`[...${row("Read 20 pages")}.querySelectorAll('ol button')].at(-3).click()`);
  ctx.check("habits: three days in a row gets a cheer", await has("3 days of Read 20 pages in a row"));
  await b.waitFor(`document.querySelector('[data-testid=day-ring]')?.getAttribute('aria-label') === '3 of 3 done today' && !!document.querySelector('[data-testid=day-ring][data-full]')`).catch(() => {});
  const ring = await b.eval(`document.querySelector('[data-testid=day-ring]')?.getAttribute('aria-label') + ''`);
  ctx.check("habits: a ring shows how much of today is done", ring === "3 of 3 done today", ring);

  // Details: stats, heatmap, edit, archive, delete.
  await b.eval(`${row("Read 20 pages")}.querySelector('button[aria-expanded]').click()`);
  await b.waitFor(`!!document.querySelector('[data-testid=heatmap]')`);
  const cells = await b.eval(`document.querySelectorAll('[data-testid=heatmap] [data-level="4"]').length`);
  ctx.check("habits: the heatmap shows the done days", cells === 3, `${cells} full cells`);
  await fill("#habit-edit-name", "Read 30 pages");
  // A Save-button form holds its edits: marked, the page held, and closing asks first.
  ctx.check("drawer: unsaved edits are marked", await has("Unsaved changes"));
  ctx.check("drawer: …and hold the page (a modal until saved)", (await b.eval(`document.querySelector('[data-drawer]')?.getAttribute('aria-modal')`)) === "true");
  await b.eval(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))`);
  ctx.check("drawer: closing with unsaved edits asks first", Boolean(await b.waitFor(`!!document.querySelector('[data-drawer] [role=alertdialog]')`, 3000)));
  await click("Keep editing");
  ctx.check("drawer: …and keeping them keeps the edits", (await b.eval(`document.querySelector('#habit-edit-name')?.value`)) === "Read 30 pages" && !(await b.eval(`!!document.querySelector('[role=alertdialog]')`)));
  await click("Save changes");
  ctx.check("habits: renaming saves", Boolean(await b.waitFor(`!!${row("Read 30 pages")}`).catch(() => false)));
  await click("Archive");
  await b.waitFor(`!${row("Read 30 pages")}`);
  await open();
  ctx.check("habits: archived habits leave the list", !(await b.eval(`!!${row("Read 30 pages")}`)) && (await b.eval(`!!${row("Water")}`)));

  await b.eval(`${row("Water")}.querySelector('button[aria-expanded]').click()`);
  await click("Delete…");
  await click("Delete with history");
  await b.waitFor(`!${row("Water")}`);
  await open();
  ctx.check("habits: deleting removes the habit", !(await b.eval(`!!${row("Water")}`)) && (await b.eval(`!!${row("Gym")}`)));
}
