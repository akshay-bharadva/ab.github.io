// Tasks: your own fields, and rules that run as you add and change tasks.
export async function taskRulesSuite(ctx) {
  const b = ctx.browser;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const q = (s) => JSON.stringify(s);
  const token = () => b.eval(`JSON.parse(sessionStorage.getItem('admin-auth')).access_token`);
  const api = async (path, init = {}) => {
    const r = await fetch(`http://localhost:8787/rest/v1/${path}`, {
      ...init,
      headers: { apikey: "x", Authorization: `Bearer ${await token()}`, "Content-Type": "application/json", "Accept-Profile": "os", "Content-Profile": "os", Prefer: "return=representation", ...(init.headers ?? {}) },
    });
    return r.status === 204 ? null : r.json();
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
  const open = async (path) => {
    await b.goto(`${ctx.base}/admin/${path}`, 200);
    await b.waitFor(`location.pathname === '/admin/${path}' && !!document.querySelector('main h1') && !document.querySelector('main .animate-pulse')`, 15000);
    await sleep(300);
  };
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const now = new Date();
  const today = iso(now);
  const in3 = iso(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 3));
  const task = async (title) => (await api(`tasks?title=eq.${encodeURIComponent(title)}&select=*`))[0];

  const anon = await fetch("http://localhost:8787/rest/v1/task_rules?select=*", { headers: { apikey: "x", "Accept-Profile": "os" } });
  ctx.check("rules: the public key can't read task rules", anon.status === 401, `HTTP ${anon.status}`);

  // Fields: one from the suggestions, one of your own.
  await open("tasks/customize/");
  await click("Stagechoice");
  await b.waitFor(`!!document.querySelector('[data-field-row=Stage]')`, 8000).catch(() => {});
  await fill("#field-name", "Hours");
  await fill("#field-kind", "number");
  await b.eval(`document.querySelector('#field-name').form.requestSubmit()`);
  await b.waitFor(`!!document.querySelector('[data-field-row=Hours]')`, 8000).catch(() => {});
  const fields = await api("task_fields?select=*");
  const stage = fields.find((f) => f.name === "Stage");
  const hours = fields.find((f) => f.name === "Hours");
  ctx.check("rules: fields are added, a choice with its options", stage?.kind === "select" && stage.options.includes("Shipped") && hours?.kind === "number", JSON.stringify(fields.map((f) => [f.name, f.kind])));

  // A rule from the ideas, then one built by hand.
  await b.eval(`[...document.querySelectorAll('[data-testid=task-rules] button')].find(x => x.textContent.startsWith('Urgent goes to today')).click()`);
  await b.waitFor(`document.querySelector('#rule-name')?.value === 'Urgent goes to today'`, 5000);
  await click("Turn rule on");
  await b.waitFor(`!!document.querySelector('[data-rule="Urgent goes to today"]')`, 8000).catch(() => {});
  await click("New rule");
  await fill("#rule-name", "Invoice clients");
  await fill("#rule-condition", "#client");
  await fill('[aria-label="Action 1"]', "create_task");
  await fill('[aria-label="Action 1 value: title"]', "Invoice {title}");
  await fill('[aria-label="Action 1 value: due"]', "+3d");
  await click("Add an action");
  await fill('[aria-label="Action 2"]', "set_field");
  await fill('[aria-label="Action 2 value: field"]', stage.id);
  if (!(await b.waitFor(`!!document.querySelector('[data-action="1"] [aria-label="Stage"]')`, 3000))) console.log("action row:", await b.eval(`document.querySelector('form[aria-label="New rule"]')?.outerHTML.slice(0, 3000)`));
  await fill('[data-action="1"] [aria-label="Stage"]', "Shipped");
  const preview = await b.eval(`document.querySelector('[data-testid=rule-preview]').innerText`);
  ctx.check("rules: a rule reads as a sentence as you build it", preview === "When a task is completed, if it matches #client: add “Invoice {title}”, due in 3 days and set Stage to Shipped.", preview);
  await click("Turn rule on");
  await b.waitFor(`!!document.querySelector('[data-rule="Invoice clients"]')`, 8000).catch(() => {});
  const rules = await api("task_rules?select=*");
  ctx.check("rules: rules are saved", rules.length === 2 && rules.find((r) => r.name === "Invoice clients")?.actions.length === 2, JSON.stringify(rules.map((r) => r.name)));

  // They run on the Tasks screen.
  await open("tasks/");
  await b.eval(`[...document.querySelectorAll('nav[aria-label="Task views"] button')].find(x => x.textContent.startsWith('Inbox')).click()`);
  await sleep(300);
  ctx.check("rules: Tasks links to fields & rules, with how many are on", (await b.eval(`document.querySelector('[data-testid=tasks-customize]')?.innerText ?? ''`)).includes("2 on"));
  await fill("#quick-add", "Fix the login bug p1");
  await b.eval(`document.querySelector('#quick-add').form.requestSubmit()`);
  await sleep(900);
  ctx.check("rules: a new urgent task is made due today", (await task("Fix the login bug"))?.due_on === today, JSON.stringify(await task("Fix the login bug")));

  await api("tasks", { method: "POST", body: JSON.stringify({ title: "Logo for Acme", tags: ["client"], due_on: today }) });
  await open("tasks/");
  await b.waitFor(`!!document.querySelector('[data-task="Logo for Acme"]')`, 8000);
  await click("Complete “Logo for Acme”");
  await sleep(1200);
  const logo = await task("Logo for Acme");
  const invoice = await task("Invoice Logo for Acme");
  ctx.check("rules: completing a client task lines up the invoice", invoice?.due_on === in3, JSON.stringify(invoice));
  ctx.check("rules: …and sets the field", logo?.fields?.[stage.id] === "Shipped", JSON.stringify(logo?.fields));
  ctx.check("rules: you're told a rule ran", (await b.eval(`document.body.innerText`)).includes("Rule ran: “Invoice clients”"));
  ctx.check("rules: a rule counts its runs", (await api("task_rules?name=eq.Invoice%20clients&select=runs"))[0]?.runs === 1);

  // Fields on a task: the panel, the filter, the table and grouping.
  await b.eval(`[...document.querySelectorAll('[data-task="Fix the login bug"] button')].find(x => x.textContent.startsWith('Fix the login bug')).click()`);
  await b.waitFor(`!!document.querySelector('#task-field-${hours.id}')`, 5000);
  await fill(`#task-field-${stage.id}`, "Review");
  await sleep(700);
  ctx.check("rules: a field is set from the task's details", (await task("Fix the login bug"))?.fields?.[stage.id] === "Review");
  await fill("#task-filter", "stage:review");
  await sleep(300);
  ctx.check("rules: tasks filter by a field", (await b.eval(`[...document.querySelectorAll('[data-task]')].map(x => x.dataset.task).join('|')`)) === "Fix the login bug");
  await fill("#task-filter", "");
  await b.eval(`[...document.querySelectorAll('[role=radiogroup][aria-label=Layout] [role=radio]')].find(x => x.textContent.trim() === 'Table').click()`);
  await sleep(300);
  ctx.check("rules: the table has a column per field", (await b.eval(`document.querySelectorAll('[data-testid=task-table] [data-field-cell=Hours]').length`)) > 0);
  await fill("#task-group", `field:${stage.id}`);
  await sleep(300);
  ctx.check("rules: a view can be grouped by a field", (await b.eval(`document.querySelector('[data-group="v:Review"]')?.innerText ?? ''`)).includes("Fix the login bug"));

  // Rules run wherever a task is completed, and what they did can be undone.
  await api("tasks", { method: "POST", body: JSON.stringify({ title: "Poster for Bloom", tags: ["client"], due_on: today }) });
  await b.goto(`${ctx.base}/admin/`, 200);
  await b.waitFor(`!!document.querySelector('[aria-label="Complete Poster for Bloom"]')`, 15000);
  await click("Complete Poster for Bloom");
  await sleep(1500);
  ctx.check("rules: they run when a task is completed on Today too", (await task("Invoice Poster for Bloom"))?.due_on === in3);
  await click("Undo rule");
  await sleep(1000);
  const poster = await task("Poster for Bloom");
  ctx.check("rules: …and Undo rule takes back what the rule did", !(await task("Invoice Poster for Bloom")) && poster?.status === "done" && !poster?.fields?.[stage.id], JSON.stringify(poster?.fields));
  if (poster) await api(`tasks?id=eq.${poster.id}`, { method: "DELETE" });
  await open("tasks/");
  await fill("#task-group", `field:${stage.id}`);
  await b.eval(`[...document.querySelectorAll('[role=radiogroup][aria-label=Layout] [role=radio]')].find(x => x.textContent.trim() === 'Table').click()`);
  await fill("#task-filter", "");
  await sleep(300);

  // --shots=<dir>: the table with fields, and the page with fields and rules, for a visual check.
  const shotDir = process.argv.find((x) => x.startsWith("--shots="))?.slice(8);
  if (shotDir) {
    await b.screenshot(`${shotDir}/tasks-fields-table.png`);
    await open("tasks/customize/");
    await b.screenshot(`${shotDir}/tasks-customize-filled.png`, { fullPage: true });
  }

  // Leave the other suites as they found it.
  for (const r of await api("task_rules?select=id")) await api(`task_rules?id=eq.${r.id}`, { method: "DELETE" });
  for (const f of await api("task_fields?select=id")) await api(`task_fields?id=eq.${f.id}`, { method: "DELETE" });
  for (const t of ["Fix the login bug", "Logo for Acme", "Invoice Logo for Acme"]) {
    const row = await task(t);
    if (row) await api(`tasks?id=eq.${row.id}`, { method: "DELETE" });
  }
}
