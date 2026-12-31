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

  // The sidebar folds to a strip of icons, and stays folded.
  const width = () => b.eval(`Math.round(document.querySelector('aside[aria-label=Sidebar]').getBoundingClientRect().width)`);
  const press = (label) => b.eval(`document.querySelector('aside[aria-label=Sidebar] button[aria-label^=${q(label)}]').click()`);
  await press("Collapse sidebar");
  await b.waitFor(`document.querySelector('aside[aria-label=Sidebar]').getBoundingClientRect().width < 100`, 3000).catch(() => false);
  ctx.check("nav: the sidebar folds to icons", (await width()) < 100, String(await width()));
  ctx.check("…its links keep their names for screen readers and on hover", (await b.eval(`(() => { const a = document.querySelector('nav[aria-label=Admin] a[href="/admin/tasks/"]'); return a?.title === 'Tasks' && a.textContent.trim() === 'Tasks'; })()`)) === true);
  await b.goto(`${ctx.base}/admin/tasks/`, 300);
  await b.waitFor(`!!document.querySelector('aside[aria-label=Sidebar] nav')`, 10000);
  ctx.check("…and stays folded on the next page", (await width()) < 100);
  await b.eval(`document.dispatchEvent(new KeyboardEvent('keydown', { key: '\\\\', ctrlKey: true, bubbles: true }))`);
  await b.waitFor(`document.querySelector('aside[aria-label=Sidebar]').getBoundingClientRect().width > 200`, 3000).catch(() => false);
  ctx.check("nav: Ctrl+\\ opens it again", (await width()) > 200, String(await width()));
  await b.eval(`localStorage.removeItem('admin-sidebar-rail')`);
  await b.eval(`localStorage.removeItem('admin-nav-groups'); localStorage.removeItem('admin-nav-pins')`);
}
