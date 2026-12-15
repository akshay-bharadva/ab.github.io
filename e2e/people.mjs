// People and Boundaries.
export async function peopleSuite(ctx) {
  const b = ctx.browser;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const q = (s) => JSON.stringify(s);
  const token = () => b.eval(`JSON.parse(sessionStorage.getItem('admin-auth')).access_token`);
  const api = async (path, init = {}) => {
    const r = await fetch(`http://localhost:8787/rest/v1/${path}`, {
      ...init,
      headers: { apikey: "x", Authorization: `Bearer ${await token()}`, "Content-Type": "application/json", "Accept-Profile": "os", "Content-Profile": "os", Prefer: "return=representation", ...(init.headers ?? {}) },
    });
    return r.json().catch(() => null);
  };
  const local = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const now = new Date();
  const inDays = (n) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + n);
  const open = async (path) => {
    await b.goto(`${ctx.base}${path}`, 200);
    await b.waitFor(`location.pathname === ${q(path)} && !!document.querySelector('main h1') && !document.querySelector('main .animate-pulse')`, 15000);
    await sleep(250);
  };
  const type = (sel, value, blur = false) =>
    b.eval(`(() => {
      const el = document.querySelector(${q(sel)});
      const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      el.focus();
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${q(value)});
      el.dispatchEvent(new Event('input', { bubbles: true }));
      if (${blur}) el.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    })()`);
  const choose = (sel, value) =>
    b.eval(`(() => {
      const el = document.querySelector(${q(sel)});
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(el, ${q(value)});
      el.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
  const press = (scope, label) =>
    b.eval(`(() => {
      const root = document.querySelector(${q(scope)}) ?? document;
      const btn = [...root.querySelectorAll('button')].find(x => (x.getAttribute('aria-label') || x.textContent.trim()) === ${q(label)} && !x.disabled);
      if (!btn) throw new Error('no button ' + ${q(label)});
      btn.click();
    })()`);
  const panel = `document.querySelector('[data-testid=person-panel]')`;

  // ── People ──
  await open("/admin/people/");
  ctx.check("people: an empty list suggests where to start", (await b.eval(`document.querySelector('main').innerText`)).includes("No one here yet"));

  await type('form[aria-label="Add a person"] input', "Sam Rivera");
  await b.eval(`document.querySelector('form[aria-label="Add a person"]').requestSubmit()`);
  await b.waitFor(`${panel}?.innerText.includes('Sam Rivera')`);
  await type("#p-relation", "Friend", true);
  await type("#p-contact", "sam@example.com", true);
  await choose("#p-reach", "7");
  const linked = await b.waitFor(`!!${panel}.querySelector('a[href="mailto:sam@example.com"]')`).then(Boolean, () => false);
  ctx.check("people: details save, and an email becomes a link", linked);

  await press('form[aria-label="Log time with Sam Rivera"]', "Energised");
  await press('form[aria-label="Log time with Sam Rivera"]', "They did");
  await type('form[aria-label="Log time with Sam Rivera"] input[aria-label="Note"]', "Coffee by the river");
  await press('form[aria-label="Log time with Sam Rivera"]', "Log it");
  ctx.check("people: time together is logged in their history", Boolean(await b.waitFor(`document.querySelector('[data-testid=history]')?.innerText.includes('Coffee by the river')`)));

  const sam = (await api("people?select=*")).find((p) => p.name === "Sam Rivera");
  ctx.check("people: saved as entered", sam?.relation === "Friend" && sam?.reach_every_days === 7, JSON.stringify(sam));
  const bday = inDays(5);
  await api(`people?id=eq.${sam.id}`, { method: "PATCH", body: JSON.stringify({ birth_month: bday.getMonth() + 1, birth_day: bday.getDate(), birth_year: bday.getFullYear() - 30 }) });
  for (const [feeling, initiated, ago] of [[1, "them", 20], [1, "them", 30], [-1, "me", 40]]) await api("interactions", { method: "POST", body: JSON.stringify({ person_id: sam.id, feeling, initiated, day: local(inDays(-ago)) }) });
  await api("mind_entries", { method: "POST", body: JSON.stringify({ kind: "folp", thought: "They’re drifting away", data: { who: "Sam Rivera", facts: "", kind: "", action: "wait", outcome: "didnt" } }) });
  const old = await api("people", { method: "POST", body: JSON.stringify({ name: "Old friend", reach_every_days: 30 }) });
  await api("interactions", { method: "POST", body: JSON.stringify({ person_id: old[0].id, day: local(inDays(-40)) }) });

  await open("/admin/people/");
  ctx.check("people: a birthday coming up shows, with the age", Boolean(await b.waitFor(`/Sam Rivera[\\s\\S]*in 5 days · turns 30/.test(document.querySelector('[data-testid=birthdays]')?.innerText ?? '')`)));
  ctx.check("people: someone past their rhythm is suggested", Boolean(await b.waitFor(`/Old friend[\\s\\S]*last 40 days ago/.test(document.querySelector('[data-testid=due]')?.innerText ?? '')`)) && !(await b.eval(`document.querySelector('[data-testid=due]').innerText.includes('Sam')`)));

  // One tap logs today's contact; Undo takes it back.
  await press('[data-due-person="Old friend"]', "Messaged Old friend today");
  ctx.check("people: a tap logs a message today, and they leave the list", Boolean(await b.waitFor(`!document.querySelector('[data-due-person="Old friend"]')`)) && (await api(`interactions?select=kind,day,initiated&person_id=eq.${old[0].id}`)).some((i) => i.kind === "message" && i.day === local(now) && i.initiated === "me"));
  await b.eval(`[...document.querySelectorAll('button')].find(x => x.textContent === 'Undo').click()`);
  ctx.check("…and Undo puts them back", Boolean(await b.waitFor(`!!document.querySelector('[data-due-person="Old friend"]')`)) && (await api(`interactions?select=id&person_id=eq.${old[0].id}`)).length === 1);

  // The Overview suggests them too, with birthdays this week.
  await open("/admin/");
  const reach = await b.waitFor(`document.querySelector('[data-testid=reach-out]')?.innerText`);
  ctx.check("people: the Overview suggests who to reach out to, and birthdays this week", /Sam Rivera[\s\S]*Birthday in 5 days/.test(reach ?? "") && /Old friend[\s\S]*Last 40 days ago/.test(reach ?? ""), reach);
  await press('[data-reach="Old friend"]', "Called Old friend today");
  ctx.check("…and logs it there in a tap", Boolean(await b.waitFor(`document.body.innerText.includes('Called Old friend')`)) && (await api(`interactions?select=kind,day&person_id=eq.${old[0].id}`)).some((i) => i.kind === "call" && i.day === local(now)));
  await open("/admin/people/");
  await b.eval(`document.querySelector('[data-person="Sam Rivera"] button').click()`);
  await b.waitFor(`!!document.querySelector('[data-testid=patterns]')`);
  const patterns = await b.eval(`document.querySelector('[data-testid=patterns]').innerText`);
  ctx.check("people: patterns show where energy goes and who reaches out", patterns.includes("Usually leaves you energised") && patterns.includes("Mostly they reach out"), patterns);
  ctx.check("people: fear-of-losing checks about them are linked by name", patterns.includes("You feared losing Sam Rivera once; it happened none of the 1 times you checked"), patterns);

  await press("[data-testid=person-panel]", "Delete person");
  await press("[data-testid=person-panel]", "Delete");
  await b.waitFor(`!document.querySelector('[data-person="Sam Rivera"]')`);
  ctx.check("people: deleting someone deletes their history", (await api(`interactions?select=id&person_id=eq.${sam.id}`)).length === 0);

  // ── Boundaries ──
  await open("/admin/mind/boundaries/");
  await press("main", "+ No work messages after 7 pm");
  await b.waitFor(`!!document.querySelector('[data-boundary="No work messages after 7 pm"]')`);
  ctx.check("boundaries: a starter adds a boundary with words to say it", (await b.eval(`document.querySelector('[data-boundary="No work messages after 7 pm"]').innerText`)).includes("I’ll reply in the morning"));
  const id = (await api("boundaries?select=*"))[0].id;
  await choose('select[aria-label="Which boundary"]', id);
  await choose('select[aria-label="With whom (optional)"]', old[0].id);
  await type('textarea[aria-label="What happened"]', "Manager pinged at 9 pm");
  await press('form[aria-label="Log a moment"]', "Held it");
  await press('form[aria-label="Log a moment"]', "4");
  await press('form[aria-label="Log a moment"]', "Log it");
  ctx.check("boundaries: a tested moment is logged, with who", Boolean(await b.waitFor(`/Held it[\\s\\S]*No work messages after 7 pm[\\s\\S]*with Old friend[\\s\\S]*Manager pinged/.test(document.querySelector('[data-testid=moments]')?.innerText ?? '')`)));
  ctx.check("boundaries: practice is counted kindly", (await b.eval(`document.querySelector('[data-testid=boundary-stats]')?.innerText`)) === "You held it the one time it was tested.");
  await b.eval(`document.querySelector('[data-boundary="No work messages after 7 pm"] button').click()`);
  await press("main", "Delete boundary (its moments stay)");
  await b.waitFor(`!document.querySelector('[data-boundary]')`);
  ctx.check("boundaries: deleting a boundary keeps its moments", (await b.eval(`document.querySelector('[data-testid=moments]')?.innerText ?? ''`)).includes("Manager pinged"));
}
