// Mind: check-in, help panel, and each tool, end to end against the mock database.
export async function mindSuite(ctx) {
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
  const fill = (selector, value) =>
    b.eval(`(() => {
      const el = document.querySelector(${q(selector)});
      if (!el) throw new Error('no field ' + ${q(selector)});
      const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement : el instanceof HTMLSelectElement ? HTMLSelectElement : HTMLInputElement;
      Object.getOwnPropertyDescriptor(proto.prototype, 'value').set.call(el, ${q(String(value))});
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
  const click = (label) =>
    b.eval(`(() => {
      const btn = [...document.querySelectorAll('button')].find(x => (x.getAttribute('aria-label') || x.textContent.trim()) === ${q(label)} && !x.disabled);
      if (!btn) throw new Error('no button ' + ${q(label)});
      btn.click();
    })()`);
  const has = (s, ms = 8000) => b.waitFor(`((document.querySelector('main')?.innerText ?? '') + (document.getElementById('record-column')?.innerText ?? '')).includes(${q(s)})`, ms).then(Boolean, () => false);
  const open = async (path) => {
    await b.goto(`${ctx.base}/admin/mind/${path}`, 200);
    await b.waitFor(`location.pathname === '/admin/mind/${path}' && !!document.querySelector('main h1') && !document.querySelector('main .animate-pulse')`, 15000);
    await sleep(250);
  };
  const submit = (selector) => b.eval(`document.querySelector(${q(selector)}).form.requestSubmit()`);
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

  const anon = await fetch("http://localhost:8787/rest/v1/checkins?select=*", { headers: { apikey: "x", "Accept-Profile": "os" } });
  ctx.check("mind: the public key can't read check-ins", anon.status === 401, `HTTP ${anon.status}`);

  // Check-in: one per day, updated in place.
  await open("");
  await click("Good");
  await click("Steady");
  await click("calm");
  await click("tired");
  await fill("#ci-note", "Long day, good talk with Sam");
  await submit("#ci-note");
  ctx.check("mind: a check-in is saved and shows on the mood grid", Boolean(await b.waitFor(`document.querySelector('main').innerText.includes('Today’s check-in') && document.querySelectorAll('[data-testid=mood-grid] [data-mood="4"]').length === 1`)));
  await open("");
  ctx.check("mind: today's check-in comes back filled in", Boolean(await b.waitFor(`document.querySelector('[aria-label=Mood] [role=radio][aria-checked=true]')?.textContent.includes('Good') && document.querySelector('#ci-note')?.value.includes('Sam')`)));
  await click("Okay");
  await click("Update");
  await b.waitFor(`document.querySelectorAll('[data-testid=mood-grid] [data-mood="3"]').length === 1`);
  ctx.check("mind: updating keeps one check-in a day", (await api("checkins?select=id")).length === 1);

  // Need help now?
  await click("Need help now?");
  await b.waitFor(`!!document.querySelector('[data-testid=help-panel]')`);
  ctx.check("mind: help lists a helpline directory and the breathing pacer", Boolean(await b.eval(`!!document.querySelector('[data-testid=help-panel] a[href="https://findahelpline.com/"][rel~=noopener]') && !!document.querySelector('[data-testid=help-panel] a[href="/admin/mind/ground/"]')`)));
  await fill("#hc-name", "Sam");
  await fill("#hc-detail", "+44 7700 900123");
  await submit("#hc-name");
  ctx.check("mind: a contact's phone number becomes a tap-to-call link", Boolean(await b.waitFor(`!!document.querySelector('[data-testid=contacts] a[href="tel:+447700900123"]')`)));
  await fill("#hc-name", "Trap");
  await fill("#hc-detail", "javascript:alert(1)");
  await submit("#hc-name");
  ctx.check("mind: a script link is refused", (await b.waitFor(`document.querySelector('[data-testid=help-panel]').innerText.includes('refused')`, 5000).then(Boolean, () => false)) && !(await b.eval(`[...document.querySelectorAll('[data-testid=contacts] a')].some(a => a.href.startsWith('javascript'))`)));

  // A heavy stretch gets one gentle note, which can be hidden.
  const today = new Date();
  for (let i = 1; i <= 8; i++) await api("checkins", { method: "POST", body: JSON.stringify({ day: iso(new Date(today.getFullYear(), today.getMonth(), today.getDate() - i)), mood: i % 2 ? 1 : 2 }) });
  await open("");
  ctx.check("mind: low check-ins for two weeks bring a gentle suggestion", await has("heavy"));
  await click("Hide this for 30 days");
  await open("");
  ctx.check("mind: the suggestion stays hidden once dismissed", !(await b.eval(`!!document.querySelector('[data-testid=low-note]')`)));

  // Let it pass.
  await open("pass/");
  await fill("#pass-thought", "Everyone thinks I'm boring.");
  await fill("#pass-before", 80);
  await submit("#pass-thought");
  await b.waitFor(`!!document.querySelector('[data-testid=pass-steps]')`);
  await click("Next");
  await click("Next");
  ctx.check("mind: the thought is held at a distance", await has("I notice I’m having the thought that everyone thinks I'm boring."));
  await click("Put it on a leaf");
  await sleep(200);
  ctx.check("mind: then it drifts away on a leaf", Boolean(await b.eval(`!!document.querySelector('.a-drift')`)));
  await click("Continue");
  await b.waitFor(`!!document.querySelector('#pass-after')`);
  await fill("#pass-after", 30);
  await click("Save");
  ctx.check("mind: Let it pass saves the change in belief", Boolean(await b.waitFor(`document.querySelector('[data-testid=pass-history]')?.innerText.includes('80 → 30')`)));
  const wrap = await b.waitFor(`document.querySelector('[data-testid=wrap-up]')?.innerText`);
  ctx.check("mind: finishing a tool shows how much it eased, kindly", (wrap ?? "").includes("That has much less grip now.") && wrap.includes("Your first time with this tool.") && (await b.eval(`document.querySelector('[data-testid=wrap-up]').dataset.change`)) === "-50", wrap);
  const shots = process.argv.find((a) => a.startsWith("--shots="))?.slice(8);
  if (shots) await b.screenshot(`${shots}/mind-wrap-up.png`);
  await click("Do another");
  ctx.check("…and “Do another” starts fresh", Boolean(await b.waitFor(`!document.querySelector('[data-testid=wrap-up]') && document.querySelector('#pass-thought')?.value === ''`)));

  // Worry time.
  await open("worry/");
  ctx.check("mind: no worries yet", await has("Nothing parked"));
  for (const w of ["Rent is going up", "What if the presentation goes badly"]) {
    await fill("#worry-text", w);
    await submit("#worry-text");
    await b.waitFor(`!!document.querySelector('[data-worry=${q(w)}]')`);
  }
  ctx.check("mind: worries are parked", (await b.eval(`document.querySelectorAll('[data-testid=parked] li').length`)) === 2);
  await b.eval(`[...document.querySelector('[data-worry="Rent is going up"]').querySelectorAll('button')].find(x => x.textContent.includes('Make it a task')).click()`);
  await b.waitFor(`!document.querySelector('[data-worry="Rent is going up"]')`);
  ctx.check("mind: a worry you can act on becomes a task", (await api("tasks?select=title")).some((t) => t.title === "Rent is going up"));
  await b.eval(`[...document.querySelector('[data-worry="What if the presentation goes badly"]').querySelectorAll('button')].find(x => x.textContent.includes('Let it go')).click()`);
  ctx.check("mind: let go, and counted for the month", Boolean(await b.waitFor(`document.querySelector('[data-testid=settled]')?.innerText.includes('1 turned into tasks, 1 let go')`)));
  await fill("#worry-text", "The car noise");
  await submit("#worry-text");
  await b.waitFor(`!!document.querySelector('[data-worry="The car noise"]')`);
  await click("Start worry time");
  ctx.check("mind: worry time runs for 15 minutes", Boolean(await b.waitFor(`/1[45]:\\d\\d/.test(document.querySelector('[data-testid=countdown]')?.innerText ?? '')`)));
  const slotForm = await b.waitFor(`!!document.querySelector('form[aria-label="Set a worry time"]')`, 5000);
  if (slotForm) {
    await b.eval(`document.querySelector('form[aria-label="Set a worry time"]').requestSubmit()`);
    ctx.check("mind: a daily worry time is set as a reminder", Boolean(await b.waitFor(`document.querySelector('[data-testid=slot]')?.innerText.includes('every day at 18:30')`)));
  } else ctx.check("mind: a daily worry time is set as a reminder", false, "no slot form");

  // Untangle.
  await open("untangle/");
  await fill("#u-situation", "Manager didn't reply to my message");
  await fill("#u-thought", "She thinks my work is bad");
  await click("Mind reading");
  await fill("#u-against", "She praised the last report");
  await submit("#u-thought");
  ctx.check("mind: Untangle asks for a balanced thought", await has("Try a more balanced thought"));
  await fill("#u-balanced", "She's probably just busy");
  await fill("#u-before", 75);
  await fill("#u-after", 25);
  await submit("#u-thought");
  ctx.check("mind: an untangled thought is saved with its traps", Boolean(await b.waitFor(`(document.querySelector('[data-testid=untangle-history]')?.innerText ?? '').includes('Mind reading') && document.querySelector('[data-testid=untangle-history]').innerText.includes('75 → 25')`)));

  // Ground me.
  await open("ground/");
  await click("Start");
  ctx.check("mind: the pacer breathes in first", Boolean(await b.waitFor(`document.querySelector('[data-testid=pacer]')?.dataset.phase === 'in' && document.querySelector('[data-testid=pacer]').innerText.includes('Breathe in')`, 3000)));
  await click("Stop");
  await click("Begin");
  for (let i = 0; i < 4; i++) await click("Next");
  await click("Done");
  ctx.check("mind: 5-4-3-2-1 completes and is counted", (await has("You’re here, in this moment")) && Boolean(await b.waitFor(`document.querySelector('[data-testid=ground-count]')?.innerText.includes('1 time ')`)));

  // Fear of losing someone.
  await open("folp/");
  await fill("#f-who", "Alex");
  await fill("#f-fear", "They're pulling away from me");
  await fill("#f-facts", "Busy week at work for them");
  await submit("#f-who");
  ctx.check("mind: reaching out kindly becomes a task", Boolean(await b.waitFor(`!!document.querySelector('[data-testid=folp-history]')`)) && (await api("tasks?select=title")).some((t) => t.title === "Reach out to Alex"));
  await api("mind_entries", { method: "POST", body: JSON.stringify({ kind: "folp", thought: "She'll stop being my friend", before: 90, after: 60, data: { who: "Jo", facts: "", kind: "", action: "note" }, created_at: new Date(Date.now() - 20 * 86_400_000).toISOString() }) });
  await open("folp/");
  ctx.check("mind: two weeks on, it asks whether the fear came true", Boolean(await b.waitFor(`document.querySelector('[data-testid=follow-up]')?.innerText.includes('Jo')`)));
  await click("No, it didn’t");
  ctx.check("mind: looking back counts how often fears came true", Boolean(await b.waitFor(`document.querySelector('[data-testid=folp-stats]')?.innerText.includes('Of 1 fear you looked back on, 0 came true')`)));

  // FOMO.
  await open("fomo/");
  await fill("#fo-missing", "the party");
  await fill("#fo-instead", "an early night");
  await submit("#fo-missing");
  ctx.check("mind: a FOMO check goes into the joy-of-missing-out log", Boolean(await b.waitFor(`document.querySelector('[data-testid=fomo-history]')?.innerText.includes('Chose an early night over the party')`)));

  // Mind lives in its own nav group, and every tool keeps the help button.
  ctx.check("mind: help is on every tool", Boolean(await b.eval(`[...document.querySelectorAll('button')].some(x => x.textContent.includes('Need help now?'))`)) && Boolean(await b.eval(`[...document.querySelectorAll('nav[aria-label=Admin] a')].some(a => a.textContent.includes('Worry time'))`)));
}
