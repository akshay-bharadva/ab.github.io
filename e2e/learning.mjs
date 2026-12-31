// PersonalOS Learning, end to end against the mock database. Runs signed in, after the os suite.
export async function learningSuite(ctx) {
  const b = ctx.browser;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const q = (s) => JSON.stringify(s);
  const fill = (selector, value) =>
    b.eval(`(() => {
      const el = document.querySelector(${q(selector)});
      if (!el) throw new Error('no field ' + ${q(selector)});
      const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement : el instanceof HTMLSelectElement ? HTMLSelectElement : HTMLInputElement;
      Object.getOwnPropertyDescriptor(proto.prototype, 'value').set.call(el, ${q(value)});
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
  const click = (label) =>
    b.eval(`(() => {
      const btn = [...document.querySelectorAll('button')].find(x => (x.getAttribute('aria-label') || x.textContent.trim()).startsWith(${q(label)}) && !x.disabled);
      if (!btn) throw new Error('no button ' + ${q(label)});
      btn.click();
    })()`);
  const submit = (selector) => b.eval(`document.querySelector(${q(selector)}).form.requestSubmit()`);
  const key = (k) => b.eval(`window.dispatchEvent(new KeyboardEvent('keydown', { key: ${q(k)}, bubbles: true }))`);
  const text = () => b.eval(`document.querySelector('main')?.innerText ?? ''`);
  const has = (s, ms = 8000) => b.waitFor(`((document.querySelector('main')?.innerText ?? '') + (document.getElementById('record-column')?.innerText ?? '')).includes(${q(s)})`, ms).then(Boolean, () => false);
  const topic = (t) => `document.querySelector('[data-topic=${q(t).replace(/'/g, "\\'")}]')`;
  const open = async () => {
    await b.goto(`${ctx.base}/admin/learning/`, 200);
    await b.waitFor(`location.pathname === '/admin/learning/' && !!document.querySelector('[data-testid=learning-stats]')`, 15000);
    await sleep(250);
  };

  const anon = await fetch("http://localhost:8787/rest/v1/topics?select=*", { headers: { apikey: "x", "Accept-Profile": "os" } });
  ctx.check("learning: the public key can't read it", anon.status === 401, `HTTP ${anon.status}`);

  await open();
  ctx.check("learning: starts by asking for a subject", await has("Start with a subject"));

  await fill("#new-subject", "Spanish");
  await submit("#new-subject");
  await b.waitFor(`!!document.querySelector('#new-topic')`);
  for (const t of ["Subjunctive", "Por vs para"]) {
    await fill("#new-topic", t);
    await submit("#new-topic");
    await b.waitFor(`!!${topic(t)}`);
  }
  ctx.check("learning: new topics are due at once", (await has("2 topics to review")) && (await b.eval(`${topic("Subjunctive")}.querySelector('[data-next]').textContent`)) === "Due today");

  // Notes, shown after recall.
  await b.eval(`${topic("Subjunctive")}.querySelector('button').click()`);
  await b.waitFor(`!!document.querySelector('#topic-notes')`);
  await fill("#topic-notes", "**Triggers:** wishes, emotions, doubt (WEIRDO).");
  await submit("#topic-notes");
  await has("Saved");
  await click("Close details");

  // Review with the keyboard: Space shows notes, 3 = Good, 1 = Again.
  await click("Start review");
  await b.waitFor(`!!document.querySelector('[data-testid=review-title]')`);
  const first = await b.eval(`document.querySelector('[data-testid=review-title]').textContent`);
  ctx.check("learning: review hides the notes until you've tried", !(await text()).includes("WEIRDO"));
  await sleep(150);
  // Show notes for the topic that has them, whichever comes first.
  await key(" ");
  await b.waitFor(`!!document.querySelector('[role=group][aria-label="How did it go?"]')`);
  if (first === "Subjunctive") ctx.check("learning: Space reveals the notes, rendered", Boolean(await b.waitFor(`!!document.querySelector('[data-testid=review] strong')`, 5000)));
  const goodLabel = await b.eval(`[...document.querySelectorAll('[role=group] button')][2].getAttribute('aria-label')`);
  ctx.check("learning: grade buttons show the next interval", goodLabel === "Good, next in 1d", goodLabel);
  await key(first === "Subjunctive" ? "3" : "1");
  await b.waitFor(`document.querySelector('[data-testid=review]')?.innerText.includes('2 of 2')`);
  await key(" ");
  await b.waitFor(`!!document.querySelector('[role=group][aria-label="How did it go?"]')`);
  await key(first === "Subjunctive" ? "1" : "3");
  await b.waitFor(`!!document.querySelector('[data-testid=review-done]')`);
  ctx.check("learning: the summary counts what to see again", (await has("Reviewed 2 topics")) && (await has("1 to see again tomorrow")));
  ctx.check("learning: clearing the queue says the day is clear", (await has("Nothing else is due today.")) && (await b.eval(`document.querySelector('[data-testid=review-done]').dataset.clear`)) === "true");
  await click("Done");

  await open();
  const next = (t) => b.eval(`${topic(t)}.querySelector('[data-next]').textContent`);
  ctx.check("learning: reviews are saved and rescheduled", (await next("Subjunctive")) === "Tomorrow" && (await next("Por vs para")) === "Tomorrow" && (await has("Nothing to review today")));
  // "Again" on a topic never yet remembered isn't a lapse, but it does count against retention.
  ctx.check("learning: Again lowers retention without a lapse on a new topic", !(await b.eval(`${topic("Por vs para")}.innerText`)).includes("forgotten") && (await has("remembered 50%")));

  // Study time.
  await b.eval(`${topic("Subjunctive")}.querySelector('button').click()`);
  await b.waitFor(`!!document.querySelector('#study-minutes')`);
  await fill("#study-minutes", "25");
  await fill("#study-note", "Worksheet 3");
  await submit("#study-minutes");
  await b.waitFor(`document.querySelectorAll('[data-study]').length === 1`);
  ctx.check("learning: study time is logged and counted", (await has("25 min studied this week")) && (await has("Worksheet 3")));
  ctx.check("learning: review history is kept", (await b.eval(`document.querySelector('[aria-label="Review history"]')?.innerText ?? ''`)).includes("Good"));

  // Reset brings it back today.
  await click("Reset schedule");
  await has("Schedule reset");
  ctx.check("learning: reset makes it due again", (await has("1 topic to review")) && (await next("Subjunctive")) === "Due today");

  // Deleting a subject takes its topics.
  await b.eval(`document.querySelector('[data-subject=Spanish] button').click()`);
  await click("Delete subject…");
  await click("Delete with its 2 topics");
  await has("deleted, with 2 topics");
  await open();
  ctx.check("learning: deleting a subject removes its topics", (await has("Start with a subject")) && !(await b.eval(`!!${topic("Subjunctive")}`)));

  // Leave something to look at for --shots.
  await fill("#new-subject", "Algorithms");
  await submit("#new-subject");
  await b.waitFor(`!!document.querySelector('#new-topic')`);
  for (const t of ["Dijkstra's algorithm", "Union-find", "Topological sort"]) {
    await fill("#new-topic", t);
    await submit("#new-topic");
    await b.waitFor(`!!${topic(t)}`);
  }
  await b.eval(`document.querySelector('[aria-current=true]') && [...document.querySelectorAll('aside[aria-label=Subjects] button')][0].click()`);
}
