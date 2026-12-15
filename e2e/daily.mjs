// The Overview's daily home: rhythm, one-tap mood, jotting into today's
// journal, and something from your own entries brought back.
export async function dailySuite(ctx) {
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
  const local = (offsetDays = 0) => {
    const d = new Date();
    d.setDate(d.getDate() + offsetDays);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };
  const eventually = async (fn, ms = 6000) => {
    for (const end = Date.now() + ms; Date.now() < end; await sleep(150)) if (await fn()) return true;
    return false;
  };
  const today = local();
  const lastYear = `${Number(today.slice(0, 4)) - 1}${today.slice(4)}`;

  // Make sure the tab is signed in, then set the scene: nothing checked in
  // today, check-ins on the two days before, a memory from this day last
  // year, and an older good thing.
  await b.goto(`${ctx.base}/admin/`, 200);
  await b.waitFor(`location.pathname === '/admin/' && !document.body.innerText.includes('Checking your session')`, 15000);
  for (const c of (await api("checkins")) ?? []) if (c.day >= local(-3)) await api(`checkins?id=eq.${c.id}`, { method: "DELETE" });
  for (const day of [local(-2), local(-1)]) await api("checkins", { method: "POST", body: JSON.stringify({ day, mood: 4 }) });
  await api("memories", { method: "POST", body: JSON.stringify({ day: lastYear.endsWith("-02-29") ? lastYear.replace("-29", "-28") : lastYear, title: "First snow on the balcony", body: "We built a tiny snowman.", photo_ids: [] }) });
  await api("good_things", { method: "POST", body: JSON.stringify({ kind: "good", day: local(-10), text: "A long call with an old friend", source: "" }) });

  await b.goto(`${ctx.base}/admin/`, 200);
  ctx.check("daily: the Overview opens on your day", !!(await b.waitFor(`!!document.querySelector('[data-testid=daily] [data-testid=rhythm]')`, 15000)));
  const line = await b.eval(`document.querySelector('[data-testid=rhythm]').textContent`);
  // Other suites may have done things today already: either way the line is encouraging.
  ctx.check("daily: it counts the days you've shown up, kindly", /^(\d+ days in a row\. (Nice rhythm|One small thing today keeps it going)\.|You showed up today.*)$/.test(line) && !/miss|broke|lost|fail/i.test(line), line);
  const moment = () => b.eval(`(() => { const f = document.querySelector('[data-testid=from-you]'); return f ? f.dataset.moment + '|' + f.innerText : ''; })()`);
  ctx.check("daily: what's due today comes first (a letter, a memory, something close)", /^(letter|memory|ahead)\|/.test(await b.waitFor(`(() => { const f = document.querySelector('[data-testid=from-you]'); return f && f.dataset.moment + '|'; })()`)));
  let seen = await moment();
  let found = seen.includes("First snow on the balcony") && seen.includes("A year ago");
  let changed = false;
  for (let i = 0; i < 20 && !found; i++) {
    await b.eval(`document.querySelector('[data-testid=from-you] button[aria-label="Show another"]').click()`);
    await sleep(80);
    const next = await moment();
    changed ||= next !== seen;
    seen = next;
    found = seen.includes("First snow on the balcony") && seen.includes("A year ago");
  }
  ctx.check("daily: a memory from this day is there, with how long ago", found);
  if (!changed) {
    await b.eval(`document.querySelector('[data-testid=from-you] button[aria-label="Show another"]').click()`);
    await sleep(80);
    changed = (await moment()) !== seen;
  }
  ctx.check("daily: “Another” brings back something else of yours", changed);

  // One tap: a check-in for today, and today counts.
  await b.eval(`document.querySelector('[data-testid=daily] [role=group][aria-label=Mood] button[aria-label="Good"]').click()`);
  ctx.check("daily: one tap saves today's mood", await eventually(async () => ((await api("checkins")) ?? []).some((c) => c.day === today && c.mood === 4)));
  ctx.check("daily: three check-in days in a row gets a cheer", Boolean(await b.waitFor(`document.body.innerText.includes('3 days of check-ins in a row')`).catch(() => false)));
  ctx.check("daily: …and today lights up", !!(await b.waitFor(`!!document.querySelector('[data-testid=mood-done]') && document.querySelectorAll('[aria-label="The last 7 days"] [data-on]').length >= 3 && document.querySelector('[aria-label="The last 7 days"] li:last-child [data-on]') && document.querySelector('[data-testid=rhythm]').textContent.endsWith('Nice rhythm.')`)));

  // Jot: lines go into today's journal, with the time.
  const jot = async (text) => {
    await b.eval(`(() => { const el = document.querySelector('#jot'); el.focus(); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, ${q(text)}); el.dispatchEvent(new Event('input', { bubbles: true })); el.form.requestSubmit(); })()`);
    await b.waitFor(`document.querySelector('#jot')?.value === '' && !document.querySelector('#jot').disabled`);
  };
  await jot("Called the bank");
  await jot("Tea in the sun");
  const journal = async () => ((await api("notes")) ?? []).find((n) => n.journal_date === today)?.body_md ?? "";
  ctx.check(
    "daily: jots go into today's journal, one timed line each",
    await eventually(async () => /(^|\n)- \d\d:\d\d Called the bank\n- \d\d:\d\d Tea in the sun$/.test(await journal())),
    await journal(),
  );
}
