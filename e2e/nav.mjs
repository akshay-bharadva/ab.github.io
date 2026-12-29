// Sidebar: groups fold (only Plan open by default), remembered across pages;
// the current page's group stays open; pages can be pinned to the top.
export async function navSuite(ctx) {
  const b = ctx.browser;
  const q = (s) => JSON.stringify(s);
  const group = (name) => `[...document.querySelectorAll('nav[aria-label=Admin] button[aria-expanded]')].find(x => x.textContent.trim().replace(/\\d+$/, '') === ${q(name)})`;
  const isOpen = (name) => b.eval(`${group(name)}?.getAttribute('aria-expanded') === 'true'`);
  const linkVisible = (href) => b.eval(`(() => { const a = document.querySelector('nav[aria-label=Admin] a[href=${q(href)}]'); return !!a && a.offsetParent !== null; })()`);

  await b.eval(`localStorage.removeItem('admin-nav-groups'); localStorage.removeItem('admin-nav-pins')`);
  await b.goto(`${ctx.base}/admin/`, 300);
  await b.waitFor(`!!${group("Grow")}`, 10000);
  ctx.check("nav: modules are grouped", (await b.eval(`[...document.querySelectorAll('nav[aria-label=Admin] button[aria-expanded]')].map(x => x.textContent.trim().replace(/\\d+$/, '')).join(',')`)) === "Plan,Site,Life,Mind,Grow,Settings");
  ctx.check("nav: only Plan is open at first, so the list is short", (await isOpen("Plan")) && !(await isOpen("Grow")) && !(await linkVisible("/admin/library/")));
  await b.eval(`${group("Grow")}.click()`);
  ctx.check("nav: a group opens", (await isOpen("Grow")) && (await linkVisible("/admin/library/")));
  await b.goto(`${ctx.base}/admin/tasks/`, 300);
  await b.waitFor(`!!${group("Grow")}`, 10000);
  ctx.check("nav: …and stays open on other pages", await isOpen("Grow"));
  await b.eval(`${group("Grow")}.click()`);
  ctx.check("nav: …and folds again", !(await isOpen("Grow")));
  await b.goto(`${ctx.base}/admin/library/`, 300);
  await b.waitFor(`!!${group("Grow")}`, 10000);
  ctx.check("nav: the current page's group is always open", (await isOpen("Grow")) && (await linkVisible("/admin/library/")));
  await b.eval(`document.querySelector('nav[aria-label=Admin] button[aria-label="Pin Library to the top"]').click()`);
  ctx.check("nav: a page can be pinned to the top", Boolean(await b.waitFor(`!!document.querySelector('nav[aria-label=Admin] ul[aria-label=Pinned] a[href="/admin/library/"]')`, 3000)));
  await b.goto(`${ctx.base}/admin/`, 300);
  await b.waitFor(`!!${group("Grow")}`, 10000);
  ctx.check("nav: …and stays there, with its group folded", Boolean(await b.eval(`!!document.querySelector('nav[aria-label=Admin] ul[aria-label=Pinned] a[href="/admin/library/"]')`)) && !(await isOpen("Grow")));
  await b.eval(`document.querySelector('nav[aria-label=Admin] ul[aria-label=Pinned] button[aria-label="Unpin Library"]').click()`);
  ctx.check("nav: …and unpinned", Boolean(await b.waitFor(`!document.querySelector('nav[aria-label=Admin] ul[aria-label=Pinned]')`, 3000)));
  await b.eval(`localStorage.removeItem('admin-nav-groups'); localStorage.removeItem('admin-nav-pins')`);
}
