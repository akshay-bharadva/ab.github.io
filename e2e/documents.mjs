// Editing the site's pages (site settings, home, about, now, uses) in the admin,
// end to end: repo file as the starting point → edit → validate → save →
// live on the public site without a rebuild → conflict → back to the repo
// file. Runs after the content suite, in the same signed-in tab.
export async function documentsSuite(ctx) {
  const b = ctx.browser;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const fill = (selector, value) =>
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
  const has = (s, ms = 8000) => b.waitFor(`document.body.innerText.includes(${JSON.stringify(s)})`, ms).then(Boolean, () => false);
  const ready = (p) => b.waitFor(`location.pathname === ${JSON.stringify(p)} && !document.body.innerText.includes('Checking your session') && !!document.querySelector('main h1') && !document.querySelector('main [aria-busy]')`);
  const open = async (p) => {
    await b.goto(`${ctx.base}${p}`, 200);
    await ready(p);
    await sleep(300);
  };
  const publicPage = async (p) => {
    await b.goto(`${ctx.base}${p}`, 0);
    await b.eval(`sessionStorage.removeItem('live:down-until')`).catch(() => {});
  };

  for (const key of ["site", "now", "uses"]) await ctx.control("doc", { key, data: null });

  // ── The list ──
  await open("/admin/pages/");
  ctx.check("pages: the admin lists all five pages", (await b.eval(`[...document.querySelectorAll('main a[href*="/admin/pages/"]')].length`)) === 5);
  ctx.check("…and says which use the repo file", await has("Repo file"));

  // ── Now: starts from the repo file, edit, add an update, save ──
  await open("/admin/pages/now/");
  ctx.check("pages: an unsaved page starts from its repo file", (await has("Showing content/now.ts")) && (await b.eval(`document.querySelector('#d-intro').value.startsWith('Working as an AI Project Specialist')`)));
  await fill("#d-intro", "Edited in the admin editor.");
  ctx.check("…and notices unsaved changes", await has("Unsaved changes"));
  await press("Add update");
  await sleep(100);
  ctx.check("…a new update goes first, dated today", (await b.eval(`document.querySelector('#d-updates-0-date').value`)) === new Date().toISOString().slice(0, 10));
  await fill("#d-updates-0-body", "Shipped the page editors.");
  await press("Save");
  ctx.check("pages: saving says visitors see it now", await has("Saved. Visitors see it now"));
  ctx.check("…and the page is in the database", await has("From the database"));
  await publicPage("/now/");
  ctx.check("pages: /now/ shows the edit without a rebuild", (await has("Edited in the admin editor.", 10000)) && (await has("Shipped the page editors.")));

  // ── Site settings: validation lands on the field; a fixed save changes the header everywhere ──
  await open("/admin/pages/site/");
  await fill("#d-email", "not-an-email");
  await press("Save");
  ctx.check("pages: an invalid email is flagged on its field", Boolean(await b.waitFor(`document.querySelector('#d-email')?.getAttribute('aria-invalid') === 'true'`)) && (await has("Fix 1 field")));
  await fill("#d-email", "ada@example.com");
  await fill("#d-name", "Ada Admin");
  await press("Save");
  ctx.check("pages: the fixed site settings save", await has("Saved. Visitors see it now"));
  await publicPage("/about/");
  ctx.check("pages: the header shows the new name", Boolean(await b.waitFor(`document.querySelector('header a[aria-label]')?.getAttribute('aria-label')?.startsWith('Ada Admin')`, 10000)));
  ctx.check("…and About uses it", await has("Hi, I'm Ada."));

  // ── Uses: reorder a list, save, see the new order ──
  await open("/admin/pages/uses/");
  const second = await b.eval(`document.querySelector('#d-groups-1 button[aria-expanded] span').textContent.split(' · ')[0]`);
  await press("Move group 2 up");
  await press("Save");
  await has("Saved. Visitors see it now");
  await publicPage("/uses/");
  ctx.check("pages: a reordered list shows in the new order", Boolean(await b.waitFor(`document.querySelector('main section h2')?.textContent.endsWith(${JSON.stringify(second)})`, 10000)), second);

  // ── Conflict: someone else saved since this tab loaded ──
  await open("/admin/pages/now/");
  await ctx.control("doc", { key: "now", data: { intro: "Saved somewhere else.", updatedAt: "2026-12-10", updates: [] } });
  await fill("#d-intro", "My stale edit.");
  await press("Save");
  ctx.check("pages: a save over someone else's is refused", await has("saved in another tab or device"));
  await press("load the latest version");
  ctx.check("…and loading the latest shows their text", Boolean(await b.waitFor(`document.querySelector('#d-intro')?.value === 'Saved somewhere else.'`)));

  // ── Back to the repo file ──
  await press("Use the repo file…");
  await press("Yes, remove it");
  ctx.check("pages: removing the database copy goes back to the repo file", await has("Showing content/now.ts"));
  await publicPage("/now/");
  await sleep(2500);
  ctx.check("…and so does the public page", (await has("Working as an AI Project Specialist")) && !(await has("Saved somewhere else.", 500)));

  for (const key of ["site", "now", "uses"]) await ctx.control("doc", { key, data: null });
}
