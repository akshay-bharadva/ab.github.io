// The weekly review, against the mock database. Runs signed in, after the module suites.
export async function reviewSuite(ctx) {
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
  const card = (id) => b.eval(`document.querySelector('[data-testid=${id}]')?.innerText ?? ''`);
  const open = async () => {
    await b.goto(`${ctx.base}/admin/review/`, 200);
    await b.waitFor(`!!document.querySelector('[data-testid=review-tasks]') && !!document.querySelector('#review-well')`, 15000);
    await sleep(250);
  };
  const fill = (selector, value) =>
    b.eval(`(() => {
      const el = document.querySelector(${q(selector)});
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(el, ${q(value)});
      el.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
  const click = (label) => b.eval(`[...document.querySelectorAll('button')].find(x => (x.getAttribute('aria-label') || x.textContent.trim()) === ${q(label)}).click()`);

  // A task finished this week (the database stamps completed_at), and an account with money in and out.
  await post("tasks", { title: "Review: shipped it", status: "done" });
  const [acc] = await post("accounts", { name: "Review account", type: "checking", currency: "CHF", opening_balance: 0 });
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const today = iso(new Date());
  await post("transactions", { account_id: acc.id, date: today, amount: "-42.00", payee: "Groceries" });
  await post("transactions", { account_id: acc.id, date: today, amount: "100.00", payee: "Refund" });

  await open();
  const sentence = await b.waitFor(`document.querySelector('[data-testid=week-sentence]')?.textContent`).catch(() => null);
  ctx.check("review: opens with the week in a sentence", /^So far this week, you finished \d+ tasks?/.test(sentence ?? ""), sentence);
  ctx.check("review: tasks finished this week are listed", (await card("review-tasks")).includes("Review: shipped it"));
  const money = await card("review-money");
  ctx.check("review: money in and out per currency", money.includes("CHF") && money.includes("42.00") && money.includes("100.00"), money.replace(/\s+/g, " ").slice(0, 200));
  ctx.check("review: focus, habits and learning are summarised", Boolean((await card("review-focus")) && (await card("review-learning"))));
  ctx.check("review: can't move past this week", await b.eval(`document.querySelector('[aria-label="Next week"]').getAttribute('aria-disabled') === 'true'`));

  // Reflection is saved as a note.
  await fill("#review-well", "Weekly review e2e works.");
  await click("Save review");
  await b.waitFor(`document.querySelector('[aria-label=Reflection]')?.innerText.includes('Saved in Notes')`);
  await open();
  ctx.check("review: the reflection is kept", (await b.eval(`document.querySelector('#review-well').value`)) === "Weekly review e2e works.");
  // The Reviews folder also keeps each week's focus goals; the reflection is the "Week of" note.
  const notes = (await api(`notes?folder=eq.Reviews&select=title,body_md`)).filter((n) => n.title.startsWith("Week of"));
  ctx.check("…as a note in the Reviews folder", notes.length === 1 && notes[0].body_md.includes("## What went well\n\nWeekly review e2e works.") && notes[0].body_md.includes("## Anything else"), JSON.stringify(notes).slice(0, 160));

  // Last week is its own review.
  const label = await b.eval(`document.querySelector('[data-testid=week-label]').textContent`);
  await click("Previous week");
  await sleep(200);
  ctx.check(
    "review: last week has its own numbers and a blank reflection",
    (await b.eval(`document.querySelector('[data-testid=week-label]').textContent`)) !== label && !(await card("review-tasks")).includes("Review: shipped it") && !(await b.eval(`document.querySelector('#review-well').value`)).includes("e2e works"),
  );
  ctx.check("review: an area with nothing that week is a quiet row", await b.eval(`[...document.querySelectorAll('[data-quiet=true]')].some(r => /None|Not rated|—/.test(r.innerText))`));
  await click("This week");

  // A reflection saved before the three fields opens in them, nothing lost.
  const mon = new Date();
  mon.setDate(mon.getDate() - ((mon.getDay() + 6) % 7) - 7);
  const lastMonday = iso(mon);
  const oldTitle = `Week of ${new Date(`${lastMonday}T00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}`;
  await post("notes", { title: oldTitle, folder: "Reviews", body_md: "## What went well\n\nOld\n\n## What didn’t\n\n\n## Next week’s focus\n\nRest\n", tags: ["review"] });
  await open();
  await click("Previous week");
  await b.waitFor(`document.querySelector('#review-well')?.value === 'Old'`, 5000).catch(() => false);
  ctx.check("review: an old reflection opens in the three fields", (await b.eval(`document.querySelector('#review-well').value === 'Old' && document.querySelector('#review-other').value.includes('Rest')`)) === true);
  await click("This week");

  // In-app navigation fetches each route's prefetch file; a 404 there means full page reloads
  // (the Windows export bug that scripts/fix-export-segments.mjs works around).
  await b.goto(`${ctx.base}/admin/review/`, 1500);
  await b.eval(`document.querySelector('nav a[href="/admin/notes/"]').click()`);
  await b.waitFor(`location.pathname === '/admin/notes/'`, 8000);
  await sleep(800);
  const missing = b.logs.filter((l) => l.includes("404") && l.includes("__next"));
  ctx.check("navigation: in-app links find their prefetch files", missing.length === 0, missing.join("; ").slice(0, 300));
}
