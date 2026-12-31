// Memories, looking forward, and letters to future you.
export async function memoriesSuite(ctx) {
  const b = ctx.browser;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const q = (s) => JSON.stringify(s);
  const token = () => b.eval(`JSON.parse(sessionStorage.getItem('admin-auth')).access_token`);
  const api = async (path, init = {}) => {
    const r = await fetch(`http://localhost:8787/rest/v1/${path}`, {
      ...init,
      headers: { apikey: "x", Authorization: `Bearer ${await token()}`, "Content-Type": "application/json", "Accept-Profile": "os", "Content-Profile": "os", Prefer: "return=representation", ...(init.headers ?? {}) },
    });
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  const stored = async () => (await fetch("http://localhost:8787/__control/storage")).json();
  const local = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const now = new Date();
  const today = local(now);
  const lastYear = `${now.getFullYear() - 1}${today.slice(4)}`;
  const inDays = (n) => local(new Date(now.getFullYear(), now.getMonth(), now.getDate() + n));
  const open = async (path) => {
    await b.goto(`${ctx.base}${path}`, 200);
    await b.waitFor(`location.pathname === ${q(path)} && !!document.querySelector('main h1') && !document.querySelector('main .animate-pulse')`, 15000);
    await sleep(250);
  };
  const type = (sel, value) =>
    b.eval(`(() => {
      const el = document.querySelector(${q(sel)});
      const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${q(value)});
      el.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
  const click = (label) =>
    b.eval(`(() => {
      const btn = [...document.querySelectorAll('button')].find(x => (x.getAttribute('aria-label') || x.textContent.trim()) === ${q(label)} && !x.disabled);
      if (!btn) throw new Error('no button ' + ${q(label)});
      btn.click();
    })()`);
  const text = () => b.eval(`document.querySelector('main').innerText`);

  // ── Memories ──
  await open("/admin/mind/memories/");
  ctx.check("memories: an empty timeline suggests a first memory", (await text()).includes("Your first memory could be small"));

  await type("#m-title", "Lake swim");
  await type("#m-body", "Cold, then perfect.");
  await b.eval(`(async () => {
    const c = document.createElement('canvas'); c.width = 600; c.height = 400;
    const g = c.getContext('2d'); g.fillStyle = '#3a7'; g.fillRect(0, 0, 600, 400); g.fillStyle = '#fd3'; g.beginPath(); g.arc(450, 100, 60, 0, 7); g.fill();
    const blob = await new Promise(res => c.toBlob(res, 'image/png'));
    const dt = new DataTransfer(); dt.items.add(new File([blob], 'lake.png', { type: 'image/png' }));
    const input = document.querySelector('[data-testid=memory-photos]'); input.files = dt.files; input.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
  await b.waitFor(`document.querySelectorAll('[data-testid=pending-photos] img').length === 1`);
  await click("Save memory");
  await b.waitFor(`!!document.querySelector('[data-memory="Lake swim"] [data-testid=photos] img[src*="token="]')`, 20000);
  const mem = (await api("memories?select=*")).body.find((m) => m.title === "Lake swim");
  const folders = (await api("folders?select=*")).body;
  const photo = mem && (await api(`files?select=*&id=eq.${mem.photo_ids[0]}`)).body[0];
  ctx.check(
    "memories: a memory saves with its photo, kept in Drive → Memories",
    Boolean(mem && mem.photo_ids.length === 1 && photo?.status === "ready" && folders.some((f) => f.name === "Memories" && f.id === photo.folder_id) && (await stored()).some((o) => o.name === photo.id)),
    JSON.stringify({ mem, photo }),
  );

  await api("memories", { method: "POST", body: JSON.stringify({ title: "First day at the new job", day: lastYear, body: "Nervous, then fine." }) });
  await open("/admin/mind/memories/");
  ctx.check("memories: the same day last year comes back as On this day", Boolean(await b.waitFor(`document.querySelector('[data-testid=on-this-day]')?.innerText.includes('A YEAR AGO') || document.querySelector('[data-testid=on-this-day]')?.innerText.toLowerCase().includes('a year ago')`, 15000)));
  ctx.check("memories: the timeline groups by month", Boolean(await b.waitFor(`document.querySelectorAll('[data-testid=timeline] section').length === 2`, 8000)), await b.eval(`String(document.querySelectorAll('[data-testid=timeline] section').length)`));

  // ── Looking forward ──
  await b.waitFor(`!!document.querySelector('input[aria-label="Looking forward to"]')`, 10000);
  await type('input[aria-label="Looking forward to"]', "Concert");
  await type('input[aria-label="When (optional)"]', inDays(3));
  await b.eval(`document.querySelector('form[aria-label="Something to look forward to"]').requestSubmit()`);
  ctx.check("ahead: a dated plan counts down", Boolean(await b.waitFor(`document.querySelector('[data-ahead="Concert"]')?.innerText.includes('in 3 days')`)));
  await click("Concert happened");
  await b.waitFor(`[...document.querySelectorAll('[data-ahead="Concert"] button')].some(x => x.textContent.includes('Keep it as a memory'))`);
  await b.eval(`[...document.querySelectorAll('[data-ahead="Concert"] button')].find(x => x.textContent.includes('Keep it as a memory')).click()`);
  const prefilled = await b.waitFor(`document.querySelector('#m-title')?.value === 'Concert'`);
  await type("#m-body", "Front row.");
  await click("Save memory");
  await b.waitFor(`document.querySelector('[data-ahead="Concert"]')?.innerText.includes('Kept as a memory')`);
  const plan = (await api("looking_forward?select=*")).body.find((x) => x.title === "Concert");
  ctx.check("ahead: something that happened becomes a memory, linked back", Boolean(prefilled && plan?.memory_id && plan.done_at), JSON.stringify(plan));

  // Delete with photos.
  await click("Delete Lake swim");
  await click("Delete");
  await b.waitFor(`!document.querySelector('[data-memory="Lake swim"]')`);
  ctx.check("memories: deleting a memory can delete its photos too", !(await stored()).some((o) => o.name === photo?.id) && (await api(`files?select=id&id=eq.${photo?.id}`)).body.length === 0);

  // ── Letters ──
  await open("/admin/mind/letters/");
  await type("#l-subject", "After the move");
  await type("#l-body", "I hope the new flat feels like home.");
  await click("In a year");
  await click("Seal the letter");
  await b.waitFor(`!!document.querySelector('[data-letter="After the move"]')`);
  const sealed = (await api("future_letters?select=*")).body.find((l) => l.subject === "After the move");
  ctx.check("letters: a sealed letter waits a year, its text not on screen", Boolean(sealed && sealed.open_on > today) && !(await b.eval(`document.body.innerText.includes('new flat feels like home')`)) && (await text()).includes("Opens in 1 year"));
  const early = await api(`future_letters?id=eq.${sealed?.id}`, { method: "PATCH", body: JSON.stringify({ opened_at: new Date().toISOString() }) });
  const rewrite = await api(`future_letters?id=eq.${sealed?.id}`, { method: "PATCH", body: JSON.stringify({ body: "changed" }) });
  ctx.check("letters: a sealed letter can't be opened early or rewritten", early.status === 400 && rewrite.status === 400);

  await api("future_letters", { method: "POST", body: JSON.stringify({ subject: "One year on", body: "You were braver than you thought.", written_on: lastYear, open_on: today }) });
  await open("/admin/mind/");
  ctx.check("hub: a ready letter and On this day are flagged", Boolean(await b.waitFor(`/letter from past you is ready/.test(document.querySelector('[data-testid=waiting]')?.innerText ?? '') && /On this day/.test(document.querySelector('[data-testid=waiting]').innerText)`)));

  await open("/admin/mind/letters/");
  await b.waitFor(`!!document.querySelector('[data-testid=ready-letter]')`);
  await click("Open it");
  ctx.check("letters: on its day a letter opens and reads", Boolean(await b.waitFor(`document.querySelector('[data-testid=letter-body]')?.innerText.includes('braver than you thought')`)) && Boolean((await api("future_letters?select=*")).body.find((l) => l.subject === "One year on")?.opened_at));
}
