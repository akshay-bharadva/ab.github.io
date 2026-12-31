// Drive: uploads into the private bucket, previews, folders, and safety rules.
export async function driveSuite(ctx) {
  const b = ctx.browser;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const q = (s) => JSON.stringify(s);
  const token = () => b.eval(`JSON.parse(sessionStorage.getItem('admin-auth')).access_token`);
  const api = async (path, init = {}) => {
    const r = await fetch(`http://localhost:8787/rest/v1/${path}`, {
      ...init,
      headers: { apikey: "x", Authorization: `Bearer ${await token()}`, "Content-Type": "application/json", "Accept-Profile": "os", "Content-Profile": "os", Prefer: "return=representation", ...(init.headers ?? {}) },
    });
    return r.json();
  };
  const stored = async () => (await fetch("http://localhost:8787/__control/storage")).json();
  const click = (label) =>
    b.eval(`(() => {
      const btn = [...document.querySelectorAll('button')].find(x => (x.getAttribute('aria-label') || x.textContent.trim()) === ${q(label)} && !x.disabled);
      if (!btn) throw new Error('no button ' + ${q(label)});
      btn.click();
    })()`);
  const has = (s, ms = 8000) => b.waitFor(`((document.querySelector('main')?.innerText ?? '') + (document.getElementById('record-column')?.innerText ?? '')).includes(${q(s)})`, ms).then(Boolean, () => false);
  // These checks use the icon grid; the column view has its own at the end.
  await b.eval(`localStorage.setItem('drive-view', 'icons')`);
  const open = async () => {
    await b.goto(`${ctx.base}/admin/drive/`, 200);
    await b.waitFor(`location.pathname === '/admin/drive/' && !!document.querySelector('[data-testid=usage]') && !document.querySelector('main .animate-pulse')`, 15000);
    await sleep(250);
  };
  // Files are built in the page (no file picker in a headless browser). `make` is a JS expression giving a File or a Promise of one.
  const upload = (...makers) =>
    b.eval(`(async () => {
      const dt = new DataTransfer();
      for (const f of await Promise.all([${makers.join(",")}])) dt.items.add(f);
      const input = document.querySelector('[data-testid=picker]');
      input.files = dt.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
  const text = (name, body, type = "text/plain") => `new File([${q(body)}], ${q(name)}, { type: ${q(type)} })`;
  const photo = `new Promise(res => { const c = document.createElement('canvas'); c.width = 3000; c.height = 2000; const g = c.getContext('2d'); const d = g.createImageData(3000, 2000); for (let i = 0; i < d.data.length; i += 4) { d.data[i] = (i * 7) % 255; d.data[i + 1] = (i * 13) % 255; d.data[i + 2] = (i >> 9) % 255; d.data[i + 3] = 255; } g.putImageData(d, 0, 0); c.toBlob(bl => res(new File([bl], 'holiday.png', { type: 'image/png' })), 'image/png'); })`;
  const item = (name) => `document.querySelector('[data-file=${q(name)}]')`;
  const waitJobs = () => b.waitFor(`!document.querySelector('[data-testid=jobs] li:not(:has(.text-a-bad))')`, 30000);

  const anon = await fetch("http://localhost:8787/storage/v1/object/sign/os-files", { method: "POST", headers: { apikey: "x", "Content-Type": "application/json" }, body: JSON.stringify({ expiresIn: 60, paths: ["x"] }) });
  ctx.check("drive: the bucket refuses anyone but the owner", anon.status === 400 && (await anon.json()).statusCode === "403");

  await open();
  ctx.check("drive: an empty drive says how to start", await has("Nothing here yet"));

  await upload(text("notes.txt", "Passport renewal: book by March."), photo, text("page.html", "<script>alert(1)</script>", "text/html"));
  await waitJobs();
  await b.waitFor(`document.querySelectorAll('[data-file]').length === 3`, 20000);
  const files = await api("files?select=*");
  const objects = await stored();
  const pic = files.find((f) => f.name === "holiday.webp");
  const html = files.find((f) => f.name === "page.html");
  ctx.check("drive: files upload into the private bucket, named by id", files.length === 3 && files.every((f) => f.status === "ready" && objects.some((o) => o.name === f.id)), JSON.stringify(files.map((f) => [f.name, f.status])));
  ctx.check("drive: a big photo is shrunk to 2000 px WebP", Boolean(pic && pic.width === 2000 && pic.height === 1333 && objects.find((o) => o.name === pic.id)?.type === "image/webp"), JSON.stringify(pic && [pic.width, pic.height, pic.size]));
  ctx.check("drive: an HTML file is stored as plain bytes, so it can't run", objects.find((o) => o.name === html?.id)?.type === "application/octet-stream");
  ctx.check("drive: photos get thumbnails", Boolean(await b.waitFor(`!!${item("holiday.webp")}?.querySelector('img[src*="token="]')`)));

  await b.eval(`${item("notes.txt")}.querySelector('button').click()`);
  ctx.check("drive: a text file previews as text", Boolean(await b.waitFor(`document.querySelector('[data-testid=text-preview]')?.textContent.includes('Passport renewal')`)));
  await b.eval(`${item("page.html")}.querySelector('button').click()`);
  ctx.check("drive: an HTML file isn't previewed", Boolean(await b.waitFor(`document.querySelector('[data-testid=preview] [data-kind]')?.dataset.kind === 'other'`)));

  await upload(text("notes.txt", "again"));
  await waitJobs();
  ctx.check("drive: a clashing name is numbered", Boolean(await b.waitFor(`!!${item("notes (2).txt")}`, 15000)));

  // Folders.
  await click("New folder");
  await b.waitFor(`!!document.querySelector('input[aria-label="Folder name"]')`);
  await b.eval(`(() => { const el = document.querySelector('input[aria-label="Folder name"]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, 'Taxes'); el.dispatchEvent(new Event('input', { bubbles: true })); el.form.requestSubmit(); })()`);
  await b.waitFor(`!!document.querySelector('[data-folder="Taxes"]')`);
  await click("Open folder Taxes");
  await b.waitFor(`document.querySelector('[data-testid=crumbs]')?.innerText.includes('Taxes')`);
  await upload(text("2026 return.txt", "Filed."));
  await waitJobs();
  ctx.check("drive: a file uploads into the open folder", Boolean(await b.waitFor(`!!${item("2026 return.txt")}`, 15000)) && (await api("files?select=name,folder_id")).find((f) => f.name === "2026 return.txt")?.folder_id !== null);
  await b.eval(`[...document.querySelectorAll('[data-testid=crumbs] button')].find(x => x.textContent === 'Drive').click()`);
  await b.waitFor(`!!document.querySelector('[data-folder="Taxes"]')`);
  ctx.check("drive: a folder with files in it can't be deleted", Boolean(await b.eval(`document.querySelector('[aria-label="Delete Taxes"]').disabled`)));

  // Move, search.
  await b.eval(`${item("notes.txt")}.querySelector('button').click()`);
  await b.waitFor(`!!document.querySelector('[data-testid=preview] select[aria-label="Move to folder"]')`);
  await b.eval(`(() => { const s = document.querySelector('select[aria-label="Move to folder"]'); const o = [...s.options].find(x => x.textContent === 'Taxes'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, o.value); s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  ctx.check("drive: moving a file takes it out of this folder", Boolean(await b.waitFor(`!${item("notes.txt")}`)));
  await b.eval(`(() => { const el = document.querySelector('input[aria-label="Search files"]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, 'notes'); el.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  ctx.check("drive: search finds files in every folder, with where they are", Boolean(await b.waitFor(`${item("notes.txt")}?.innerText.includes('Taxes') && !!${item("notes (2).txt")}`)));

  // Delete, unfinished uploads, the size limit.
  await open();
  await b.eval(`${item("notes (2).txt")}.querySelector('button').click()`);
  await click("Delete file");
  const gone = await api("files?select=id&name=eq.notes%20(2).txt");
  await click("Delete");
  await b.waitFor(`!${item("notes (2).txt")}`);
  ctx.check("drive: deleting removes the file and its bytes", !(await stored()).some((o) => o.name === gone[0]?.id) && (await api("files?select=id")).length === 4);

  await api("files", { method: "POST", body: JSON.stringify({ name: "cut-off.mov", size: 1000, status: "uploading" }) });
  await open();
  const shows = await has("Upload didn’t finish");
  await b.eval(`${item("cut-off.mov")}?.querySelector('button').click()`);
  await b.waitFor(`!!document.querySelector('[data-testid=preview]')`);
  await click("Remove");
  await click("Delete");
  const removed = await b.waitFor(`!${item("cut-off.mov")}`, 5000).then(Boolean, () => false);
  ctx.check("drive: an upload that didn't finish shows, and can be removed", shows && removed, JSON.stringify({ shows, removed }));

  await upload(`new File([new Uint8Array(51 * 1024 * 1024)], 'huge.bin')`);
  ctx.check("drive: files over 50 MB are refused before upload", Boolean(await b.waitFor(`document.body.innerText.includes('huge.bin is over 50 MB')`)) && !(await b.eval(`!!${item("huge.bin")}`)));
  ctx.check("drive: the meter shows space used of 1 GB", Boolean(await b.eval(`/of 1\\.0 GB used/.test(document.querySelector('[data-testid=usage]').innerText)`)));

  // Columns, like Finder: each folder opened adds a column; older ones fold to strips.
  const [work] = await api("folders", { method: "POST", body: JSON.stringify({ name: "Col work", parent_id: null }) });
  const [year] = await api("folders", { method: "POST", body: JSON.stringify({ name: "Col 2026", parent_id: work.id }) });
  const [q1] = await api("folders", { method: "POST", body: JSON.stringify({ name: "Col Q1", parent_id: year.id }) });
  await b.eval(`localStorage.removeItem('drive-view')`);
  await open();
  const cols = () => b.eval(`document.querySelectorAll('[data-testid=drive-columns] [data-col]').length`);
  const rails = () => b.eval(`document.querySelectorAll('[data-testid=drive-columns] [data-rail]').length`);
  const tap = (sel) => b.eval(`document.querySelector(${q(sel)}).click()`);
  ctx.check("drive: columns are the default view", (await cols()) === 1);
  await tap(`[data-col=root] button[data-folder-id="${work.id}"]`);
  await b.waitFor(`!!document.querySelector('[data-col="${work.id}"]')`, 3000);
  await tap(`[data-col="${work.id}"] button[data-folder-id="${year.id}"]`);
  await b.waitFor(`!!document.querySelector('[data-col="${year.id}"]')`, 3000);
  ctx.check("drive: opening folders adds columns, marking the way in", (await cols()) === 2 && (await rails()) === 1 && (await b.eval(`document.querySelector('[data-col="${work.id}"] button[data-folder-id="${year.id}"]').getAttribute('aria-current')`)) === "true", JSON.stringify({ cols: await cols(), rails: await rails() }));
  await tap(`[data-col="${year.id}"] button[data-folder-id="${q1.id}"]`);
  await b.waitFor(`!!document.querySelector('[data-col="${q1.id}"]')`, 3000);
  ctx.check("drive: …the older ones fold to strips, the last two stay full", (await cols()) === 2 && (await rails()) === 2 && (await has("Empty folder")));
  await b.eval(`(() => { const x = document.querySelector('[data-col="${year.id}"] button[data-folder-id="${q1.id}"]'); x.focus(); x.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })); })()`);
  await b.waitFor(`!document.querySelector('[data-col="${year.id}"]')`, 3000).catch(() => false);
  ctx.check("drive: Left arrow goes back a level, keeping the place", (await b.eval(`!document.querySelector('[data-col="${year.id}"]') && document.activeElement?.dataset.folderId === ${q(year.id)}`)) === true);
  await tap(`[data-col="${work.id}"] button[data-folder-id="${year.id}"]`);
  await b.waitFor(`!!document.querySelector('[data-rail=root]')`, 3000);
  await tap(`[data-rail=root]`);
  await b.waitFor(`document.querySelectorAll('[data-testid=drive-columns] [data-col]').length === 1`, 3000).catch(() => false);
  ctx.check("drive: a strip takes you back to that folder", (await cols()) === 1 && (await rails()) === 0);
  const firstFile = await b.eval(`document.querySelector('[data-col=root] button[data-file-id]')?.dataset.fileId ?? null`);
  if (firstFile) {
    await tap(`[data-col=root] button[data-file-id="${firstFile}"]`);
    ctx.check("drive: a file opens in the column beside the page", Boolean(await b.waitFor(`!!document.querySelector('#record-column [data-testid=preview]')`, 5000).catch(() => false)));
    await click("Close preview");
  }
  for (const f of [q1, year, work]) await api(`folders?id=eq.${f.id}`, { method: "DELETE" });
  await b.eval(`localStorage.removeItem('drive-view')`);
}
