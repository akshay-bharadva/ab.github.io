// Mind, growing: kind self-talk, good things, treats, best version, and where they show up.
export async function growSuite(ctx) {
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
  const click = (label, scope = "document") =>
    b.eval(`(() => {
      const btn = [...${scope}.querySelectorAll('button')].find(x => (x.getAttribute('aria-label') || x.textContent.trim()) === ${q(label)} && !x.disabled);
      if (!btn) throw new Error('no button ' + ${q(label)});
      btn.click();
    })()`);
  const has = (s, ms = 8000) => b.waitFor(`((document.querySelector('main')?.innerText ?? '') + (document.getElementById('record-column')?.innerText ?? '')).includes(${q(s)})`, ms).then(Boolean, () => false);
  const open = async (path) => {
    await b.goto(`${ctx.base}/admin/${path}`, 200);
    await b.waitFor(`location.pathname === '/admin/${path}' && !!document.querySelector('main h1') && !document.querySelector('main .animate-pulse')`, 15000);
    await sleep(250);
  };
  const submit = (selector) => b.eval(`document.querySelector(${q(selector)}).form.requestSubmit()`);
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const now = new Date();
  const yesterday = iso(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));

  const anon = await fetch("http://localhost:8787/rest/v1/self_talk?select=*", { headers: { apikey: "x", "Accept-Profile": "os" } });
  ctx.check("grow: the public key can't read self-talk", anon.status === 401, `HTTP ${anon.status}`);

  // Kind self-talk.
  await open("mind/kind/");
  await fill("#k-harsh", "You always mess things up");
  await fill("#k-kind", "One mistake on a hard day doesn't define you");
  await submit("#k-kind");
  await b.waitFor(`document.querySelectorAll('[data-testid=phrases] li').length === 1`);
  ctx.check("grow: a kind answer is kept, with what it replaces", (await has("doesn't define you")) && (await has("Instead of: You always mess things up")));
  await click("Pin");
  ctx.check("grow: a kind word can be pinned", Boolean(await b.waitFor(`document.querySelector('[data-testid=phrases] li')?.dataset.pinned === 'true'`)));
  await click("Remind me daily");
  await sleep(500);
  ctx.check("grow: a kind word can become a daily reminder", (await api("reminders?select=title,body")).some((r) => r.title === "A kind word" && r.body.includes("doesn't define you")));

  // Good things.
  await api("good_things", { method: "POST", body: JSON.stringify({ kind: "good", text: "Sunny walk", day: yesterday }) });
  await open("mind/good/");
  for (const t of ["Coffee with Mia", "Finished the report", "The sunset"]) {
    await fill("#g-good", t);
    await submit("#g-good");
    await b.waitFor(`document.querySelector('[data-testid=tonight]')?.innerText.includes(${q(t)})`);
  }
  ctx.check("grow: three good things, and the streak counts yesterday", Boolean(await b.waitFor(`!!document.querySelector('[data-testid=three-done]') && document.querySelector('[data-testid=good-streak]')?.innerText.includes('2 days')`)));
  await fill("#g-win", "Made the dentist call");
  await submit("#g-win");
  await fill("#g-words", "You made that so much easier");
  await fill("#g-words-from", "Priya");
  await submit("#g-words");
  ctx.check("grow: wins and kind words from others are kept", Boolean(await b.waitFor(`document.querySelector('[data-testid=wins]')?.innerText.includes('dentist') && document.querySelector('[data-testid=kind-words]')?.innerText.includes('Priya')`)));
  await click("Show me");
  ctx.check("grow: the evidence file can be shuffled for a low day", Boolean(await b.waitFor(`document.querySelectorAll('[data-testid=evidence] li').length === 2`)));

  // Treats.
  await open("mind/treats/");
  await click("Add 8 ideas");
  await b.waitFor(`document.querySelectorAll('[data-testid=treats] li').length === 8`);
  await click("15 min");
  ctx.check("grow: treats filter by time", Boolean(await b.waitFor(`document.querySelectorAll('[data-testid=treats] li').length === 1 && !!document.querySelector('[data-treat="A favourite hot drink, slowly"]')`)));
  await click("Any time");
  await click("Free");
  await click("Low energy");
  ctx.check("grow: …and by cost and effort", Boolean(await b.waitFor(`document.querySelectorAll('[data-testid=treats] li').length === 4`)), await b.eval(`document.querySelectorAll('[data-testid=treats] li').length`));
  await b.eval(`[...document.querySelector('[data-treat="A long bath or shower"]').querySelectorAll('button')].find(x => x.textContent.includes('Had it')).click()`);
  ctx.check("grow: having a treat is logged for the month", Boolean(await b.waitFor(`document.querySelector('main').innerText.includes('This month: 1 treat') && document.querySelector('[data-testid=treat-log]')?.innerText.includes('bath')`)));
  ctx.check("grow: after a hard week of check-ins, a treat is suggested", Boolean(await b.waitFor(`document.querySelectorAll('[data-testid=treat-nudge] button').length === 3`)));
  await fill("#t-name", "Fresh flowers");
  await fill("#t-cost", 1);
  await submit("#t-name");
  await click("Free");
  await click("Low energy");
  ctx.check("grow: your own treats join the menu", Boolean(await b.waitFor(`!!document.querySelector('[data-treat="Fresh flowers"]')`)));

  // Best version.
  await open("mind/values/");
  await click("+ Kindness");
  await fill("#v-name", "Health");
  await fill("#v-why", "So I can keep up with the people I love");
  await submit("#v-name");
  await b.waitFor(`document.querySelectorAll('[data-testid=values] li').length === 2`);
  await fill("#i-statement", "I'm someone who moves every day");
  const health = await b.eval(`[...document.querySelectorAll('#i-value option')].find(o => o.textContent === 'Health')?.value ?? ''`);
  await fill("#i-value", health);
  const habit = await b.eval(`document.querySelector('#i-habit option:nth-child(2)')?.value ?? ''`);
  if (habit) await fill("#i-habit", habit);
  await submit("#i-statement");
  ctx.check(
    "grow: who you want to be, tied to a value and a habit",
    Boolean(await b.waitFor(`(() => { const t = document.querySelector('[data-testid=identities]')?.innerText ?? ''; return t.includes('I’m someone who moves every day') && t.includes('Health') && (${q(habit)} === '' || t.includes('this week')); })()`)),
    habit ? "with a habit" : "no habits to link",
  );

  // Where it shows up: the Weekly review and a low day on the Mind page.
  await open("review/");
  ctx.check("grow: the Weekly review shows Mind and who you want to be", Boolean(await b.waitFor(`document.querySelector('[data-testid=review-mind]')?.innerText.includes('good things noticed') && document.querySelector('[data-testid=review-identities]')?.innerText.includes('moves every day')`, 10000)), await b.eval(`[document.querySelector('[data-testid=review-mind]')?.innerText, document.querySelector('[data-testid=review-identities]')?.innerText].join(' || ')`));
  await open("mind/");
  await click("Low");
  await click("Update");
  ctx.check("grow: on a low day, the Mind page brings back your kind words", Boolean(await b.waitFor(`document.querySelector('[data-testid=hold-on]')?.innerText.includes("doesn't define you")`)));

  // ── The life wheel ──
  const today = iso(now);
  const monthAgo = iso(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 30));
  await api("life_ratings", { method: "POST", body: JSON.stringify([{ day: monthAgo, area: "Health", score: 5 }, { day: monthAgo, area: "Money", score: 6 }]) });
  await open("mind/wheel/");
  ctx.check("wheel: a page to rate the areas of your life", (await b.eval(`document.querySelectorAll('main [data-area] [role=radiogroup]').length`)) === 8);
  for (const label of ["Health: 7", "Money: 3", "Fun: 3", "Work: 8"]) await click(label);
  await click("Save ratings");
  await b.waitFor(`document.querySelector('[data-testid=wheel]')?.getAttribute('aria-label').includes('Health 7')`, 8000).catch(() => {});
  const rated = await api(`life_ratings?day=eq.${today}&select=area,score`);
  ctx.check("wheel: ratings are saved for today", rated.length === 4 && rated.some((r) => r.area === "Money" && r.score === 3), JSON.stringify(rated));
  ctx.check("wheel: the wheel draws them", (await b.eval(`document.querySelector('[data-testid=wheel]').getAttribute('aria-label')`)).includes("Work 8"));
  const start = await b.eval(`document.querySelector('[data-testid=wheel-start]')?.innerText ?? ''`);
  ctx.check("wheel: it points at the lowest areas", start.includes("Money") && start.includes("Fun") && !start.includes("Work is lowest"), start);
  ctx.check("wheel: …and what moved since last time", (await b.eval(`document.querySelector('[data-testid=wheel-moved]')?.innerText ?? ''`)).includes("Money 6 → 3"));
  ctx.check("wheel: past ratings line up over time", (await b.eval(`document.querySelector('[data-testid=wheel-history]')?.innerText ?? ''`)).includes("Average"));
  await click("Make Money a goal this week");
  ctx.check("wheel: the lowest area can become this week's goal", Boolean(await b.waitFor(`document.querySelector('[data-testid=wheel-start]')?.innerText.includes('Added')`, 8000).catch(() => false)) && (await api("notes?select=body_md")).some((n) => n.body_md.includes("One small step for money")));
  await click("Money: 4");
  await click("Update ratings");
  await sleep(700);
  const again = await api(`life_ratings?day=eq.${today}&select=area,score`);
  ctx.check("wheel: rating again the same day replaces it", again.length === 4 && again.find((r) => r.area === "Money")?.score === 4, JSON.stringify(again));
  await open("review/");
  ctx.check("wheel: the Weekly review shows it at a glance", Boolean(await b.waitFor(`document.querySelector('[data-testid=review-wheel]')?.innerText.includes('Lowest: Fun (3)')`, 10000).catch(() => false)));
}
