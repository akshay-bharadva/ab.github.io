// Urges: surfing, if-then plans, the emergency card, days free and insights.
export async function urgesSuite(ctx) {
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
  const daysAgo = (n, hour = 12) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - n, hour);
  const open = async () => {
    await b.goto(`${ctx.base}/admin/mind/urges/`, 200);
    await b.waitFor(`location.pathname === '/admin/mind/urges/' && !!document.querySelector('main h1') && !document.querySelector('main .animate-pulse')`, 15000);
    await sleep(250);
  };
  const type = (sel, value, blur = false) =>
    b.eval(`(() => {
      const el = document.querySelector(${q(sel)});
      const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${q(value)});
      el.dispatchEvent(new Event('input', { bubbles: true }));
      if (${blur}) el.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    })()`);
  const press = (scope, label) =>
    b.eval(`(() => {
      const root = document.querySelector(${q(scope)}) ?? document;
      const btn = [...root.querySelectorAll('button')].find(x => (x.getAttribute('aria-label') || x.textContent.trim()) === ${q(label)} && !x.disabled);
      if (!btn) throw new Error('no button ' + ${q(label)});
      btn.click();
    })()`);
  const text = (sel) => b.eval(`document.querySelector(${q(sel)})?.innerText ?? ''`);

  await open();
  ctx.check("urges: starts by asking what to change", (await text("main")).includes("What would you like to change?"));
  await press("main", "Scrolling");
  await press("main", "Start");
  await b.waitFor(`!!document.querySelector('[data-testid=days-free]')`);
  ctx.check("urges: day one counts", /^1\s*day in a row/.test(await text("[data-testid=days-free]")), await text("[data-testid=days-free]"));

  await b.eval(`[...document.querySelectorAll('[data-testid=plans] ~ div button, main button')].find(x => x.textContent.startsWith('+ If I reach for my phone in bed')).click()`);
  ctx.check("urges: an if-then plan is added", Boolean(await b.waitFor(`document.querySelector('[data-testid=plans]')?.innerText.includes('then I put it in the kitchen')`)));

  await press("main", "Emergency card");
  await b.waitFor(`!!document.querySelector('#e-reasons')`);
  await type("#e-reasons", "Sleep better. Be present with people.", true);
  const urge = (await b.waitFor(`true`).then(() => sleep(400)).then(() => api("urges?select=*")))[0];
  ctx.check("urges: the emergency card keeps your reasons", urge?.reasons === "Sleep better. Be present with people.", JSON.stringify(urge));

  // Ride one out.
  await press("main", "I’m feeling the urge");
  await press("[data-testid=surf]", "8");
  await type('input[aria-label="Trigger"]', "Bored");
  await press("[data-testid=surf]", "Ride it out");
  const riding = await b.waitFor(`!!document.querySelector('[data-testid=urge-pacer]') && document.querySelector('[data-testid=surf-prompt]').innerText.startsWith('Notice')`).then(Boolean, () => false);
  const reasonsShown = (await text("[data-testid=surf]")).includes("Sleep better");
  ctx.check("urges: riding it out shows a pacer, prompts, your reasons and plans", riding && reasonsShown && (await text("[data-testid=surf]")).includes("then I put it in the kitchen"));
  await sleep(1200);
  await press("[data-testid=surf]", "It’s eased, rate it again");
  await b.waitFor(`document.querySelector('[data-testid=surf]')?.dataset.step === 'after'`);
  await b.eval(`document.querySelector('[aria-label="Strength now, after"] [aria-label="3"]').click()`);
  await press("[data-testid=surf]", "No");
  await press("[data-testid=surf]", "I put it in the kitchen and read a page of a book");
  await press("[data-testid=surf]", "Save");
  ctx.check("urges: a ridden-out urge is celebrated and logged", Boolean(await b.waitFor(`document.body.innerText.includes('You rode it out: 8 → 3') && /8 → 3 · rode it out 0:0[1-9]/.test(document.querySelector('[data-testid=urge-log]')?.innerText ?? '')`)));
  const logged = (await api("urge_logs?select=*"))[0];
  ctx.check("urges: the log keeps trigger, what helped and time surfed", logged?.trigger === "Bored" && logged?.helped.startsWith("I put it in the kitchen") && logged?.surfed_seconds >= 1 && logged?.acted === false, JSON.stringify(logged));

  // A slip and more history.
  await api(`urges?id=eq.${urge.id}`, { method: "PATCH", body: JSON.stringify({ started_on: local(daysAgo(10)) }) });
  await api("urge_logs", { method: "POST", body: JSON.stringify({ urge_id: urge.id, at: daysAgo(3, 23).toISOString(), before: 9, acted: true, trigger: "bored" }) });
  for (const n of [5, 6, 7]) await api("urge_logs", { method: "POST", body: JSON.stringify({ urge_id: urge.id, at: daysAgo(n, 22).toISOString(), before: 7, after: 4, trigger: "Stressed", helped: "Walk" }) });
  await open();
  const days = await text("[data-testid=days-free]");
  ctx.check("urges: a slip starts a new run but keeps the longest and the year", /^3\s*days in a row/.test(days) && /7\s*longest run/.test(days), days);
  const found = await text("[data-testid=insights]");
  ctx.check("urges: after five, the log shows triggers and what helps", found.includes("You rode out 4 of 5") && /Common triggers: (Stressed \(3\), Bored \(2\)|Bored \(2\), Stressed \(3\))/.test(found) && found.includes("Walk (held 3 of 3)"), found);

  await b.eval(`document.querySelector('main details').open = true`);
  await press("main", "Delete Scrolling");
  await press("main details", "Delete");
  await b.waitFor(`(document.querySelector('main')?.innerText ?? '').includes('What would you like to change?')`);
  ctx.check("urges: deleting an urge deletes its log", (await api("urge_logs?select=id")).length === 0 && (await api("urge_plans?select=id")).length === 0);

  // Leave one for the screenshots.
  const [u] = await api("urges", { method: "POST", body: JSON.stringify({ name: "Late-night scrolling", started_on: local(daysAgo(20)), reasons: "Sleep better." }) });
  await api("urge_plans", { method: "POST", body: JSON.stringify({ urge_id: u.id, if_text: "I reach for my phone in bed", then_text: "I put it in the kitchen" }) });
  await api("urge_logs", { method: "POST", body: JSON.stringify({ urge_id: u.id, at: daysAgo(6, 23).toISOString(), before: 8, after: null, acted: true }) });
}
