// PersonalOS Money, end to end against the mock database. Runs signed in, after the os suite.
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export async function moneySuite(ctx) {
  const b = ctx.browser;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const q = (s) => JSON.stringify(s);
  const fill = (selector, value, { blur = false } = {}) =>
    b.eval(`(() => {
      const el = document.querySelector(${q(selector)});
      if (!el) throw new Error('no field ' + ${q(selector)});
      el.focus();
      const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement : el instanceof HTMLSelectElement ? HTMLSelectElement : HTMLInputElement;
      Object.getOwnPropertyDescriptor(proto.prototype, 'value').set.call(el, ${q(value)});
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      if (${blur}) el.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    })()`);
  const choose = (selector, label) =>
    b.eval(`(() => {
      const el = document.querySelector(${q(selector)});
      const opt = [...el.options].find(o => o.textContent.trim() === ${q(label)});
      if (!opt) throw new Error('no option ' + ${q(label)} + ' in ' + ${q(selector)});
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(el, opt.value);
      el.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
  const click = (label, scope = "document") =>
    b.eval(`(() => {
      const btn = [...${scope}.querySelectorAll('button')].find(x => (x.getAttribute('aria-label') || x.textContent.trim()) === ${q(label)} && !x.disabled);
      if (!btn) throw new Error('no button ' + ${q(label)});
      btn.click();
    })()`);
  const text = () => b.eval(`document.querySelector('main').innerText`);
  const has = (s, ms = 8000) => b.waitFor(`((document.querySelector('main')?.innerText ?? '') + (document.getElementById('record-column')?.innerText ?? '')).includes(${q(s)})`, ms).then(Boolean, () => false);
  const tab = async (name) => {
    await click(name);
    await sleep(250);
  };
  const open = async (hash = "") => {
    await b.goto(`${ctx.base}/admin/money/${hash}`, 200);
    await b.waitFor(`location.pathname === '/admin/money/' && !document.body.innerText.includes('Checking your session') && !document.querySelector('main .animate-pulse')`);
    await sleep(250);
  };
  const balance = (name) => b.eval(`document.querySelector('[data-account=${q(name)}] [data-balance]')?.textContent ?? ''`);
  const addTxn = async ({ mode = "Money out", payee, amount, category, to }) => {
    await click(mode);
    if (to) await choose("#txn-to-account", to);
    if (payee !== undefined) await fill("#txn-payee", payee);
    await fill("#txn-amount", amount);
    if (category) await choose("#txn-category", category);
    await b.eval(`document.querySelector('#txn-amount').form.requestSubmit()`);
    await b.waitFor(`document.querySelector('#txn-amount').value === ''`, 5000);
    await sleep(150);
  };
  const today = iso(new Date());

  const anon = await fetch("http://localhost:8787/rest/v1/transactions?select=*", { headers: { apikey: "x", "Accept-Profile": "os" } });
  ctx.check("money: the public key can't read transactions", anon.status === 401, `HTTP ${anon.status}`);

  // First account.
  await open();
  ctx.check("money: it starts by asking for an account", await has("Start with an account"));
  await fill("#account-name", "Current");
  await fill("#account-currency", "EUR");
  await fill("#account-opening", "1.000,00"); // European format works too
  await b.eval(`document.querySelector('#account-name').form.requestSubmit()`);
  await b.waitFor(`!!document.querySelector('[data-account="Current"]')`);
  ctx.check("money: the account shows its opening balance", (await balance("Current")).includes("1,000.00"), await balance("Current"));

  // Categories and a budget.
  await tab("Budget");
  await click("Add starter categories");
  await b.waitFor(`!!document.querySelector('[data-budget="Groceries"]')`);
  ctx.check("money: starter categories are added", (await b.eval(`document.querySelectorAll('[data-budget]').length`)) === 9);
  await fill('[aria-label="Budget for Groceries"]', "300", { blur: true });
  await sleep(400);

  // Transactions.
  await tab("Transactions");
  await addTxn({ payee: "Tesco", amount: "45.50", category: "Groceries" });
  await addTxn({ mode: "Money in", payee: "Employer", amount: "3000", category: "Salary" });
  await addTxn({ payee: "Kiosk", amount: "0.10" });
  await addTxn({ payee: "Kiosk", amount: "0.20" });
  ctx.check("money: transactions are listed newest first, signed", (await b.eval(`[...document.querySelectorAll('[data-txn] [data-amount]')].map(x => x.textContent).join(' ')`)).startsWith("−€0.20"));
  await fill("#txn-payee", "Tesco");
  ctx.check("money: a known payee fills in its category", (await b.eval(`document.querySelector('#txn-category').selectedOptions[0].textContent`)) === "Groceries");
  await fill("#txn-payee", "");
  await choose("#txn-category", "No category");
  await fill("#txn-amount", "abc");
  await b.eval(`document.querySelector('#txn-amount').form.requestSubmit()`);
  ctx.check("money: a non-number amount is explained", await has("Enter an amount"));
  await fill("#txn-amount", "");

  // A second account and a transfer.
  await tab("Overview");
  await click("Add account");
  await b.waitFor(`!!document.querySelector('#account-name')`);
  await fill("#account-name", "Savings");
  await choose("#account-type", "Savings");
  await b.eval(`document.querySelector('#account-name').form.requestSubmit()`);
  await b.waitFor(`!!document.querySelector('[data-account="Savings"]')`);
  await tab("Transactions");
  await addTxn({ mode: "Transfer", amount: "200", to: "Savings" });
  ctx.check("money: a transfer shows on both accounts", (await has("To Savings")) && (await has("From Current")));

  await open("#overview");
  // 1000 - 45.50 + 3000 - 0.10 - 0.20 - 200 = 3754.20, exactly.
  ctx.check("money: balances are exact (0.10 + 0.20 is 0.30)", (await balance("Current")).includes("3,754.20"), await balance("Current"));
  ctx.check("money: the transfer moved money, not net worth", (await balance("Savings")).includes("200.00") && (await text()).includes("3,954.20"));
  ctx.check("money: income and spending this month leave out the transfer", (await text()).includes("€3,000.00") && (await text()).includes("€45.80"));

  // Budget against spending, after a reload.
  await tab("Budget");
  ctx.check("money: the budget is saved and compared with spending", (await b.eval(`document.querySelector('[aria-label="Budget for Groceries"]').value`)) === "300.00" && (await b.eval(`document.querySelector('[data-budget="Groceries"]').innerText`)).includes("15%"));
  ctx.check("money: what's left of the budget is shown", (await b.eval(`document.querySelector('[data-budget="Groceries"]').innerText`)).includes("254.50"));

  // Deleting one side of a transfer removes both.
  await tab("Transactions");
  await b.eval(`[...document.querySelectorAll('[data-txn="transfer"]')].find(x => x.innerText.includes('From Current')).click()`);
  await b.waitFor(`!!document.querySelector('[data-drawer][aria-label="Edit transaction"]')`);
  await click("Delete…");
  await click("Delete both sides");
  await sleep(400);
  await open("#overview");
  ctx.check("money: deleting a transfer removes both sides", (await balance("Savings")).includes("0.00") && (await balance("Current")).includes("3,954.20"));

  // Editing an amount.
  await tab("Transactions");
  await b.eval(`document.querySelector('[data-txn="Tesco"]').click()`);
  await b.waitFor(`!!document.querySelector('#edit-amount')`);
  await fill("#edit-amount", "-50");
  await b.eval(`document.querySelector('#edit-amount').form.requestSubmit()`);
  await sleep(400);
  await open("#overview");
  ctx.check("money: editing an amount updates the balance", (await balance("Current")).includes("3,949.70"), await balance("Current"));

  // CSV import, with a duplicate and a broken row; importing again adds nothing.
  const [y, m, d] = today.split("-");
  const csv = [`Txn Date,Narration,Withdrawal Amt.,Deposit Amt.`, `${d}/${m}/${y},TESCO,50.00,`, `${d}/${m}/${y},"Cafe, Corner",3.20,`, `${d}/${m}/${y},Refund,,"1,200.00"`, `31/02/${y},Broken,1.00,`].join("\n");
  await tab("Import");
  await choose("#import-account", "Current (EUR)");
  await fill("#import-paste", csv);
  await b.waitFor(`!!document.querySelector('[data-testid=import-summary]')`);
  await fill("#import-date-format", "DMY"); // 11/12 reads both ways; the preview lets you say which
  const summary = await b.eval(`document.querySelector('[data-testid=import-summary]').innerText`);
  ctx.check("money: import finds debit/credit columns, skips what's there, flags bad rows", summary.includes("2 to import") && summary.includes("1 already there") && summary.includes("1 can’t be read"), summary);
  await click("Import 2 transactions");
  await b.waitFor(`location.hash === '#transactions'`);
  ctx.check("money: imported rows appear in the account", (await has("Cafe, Corner")) && (await has("Refund")));
  await tab("Import");
  await fill("#import-paste", csv);
  await b.waitFor(`!!document.querySelector('[data-testid=import-summary]')`);
  await fill("#import-date-format", "DMY");
  ctx.check("money: importing the same file twice adds nothing", (await b.eval(`document.querySelector('[data-testid=import-summary]').innerText`)).startsWith("0 to import"));
  await open("#overview");
  ctx.check("money: imports count in the balance", (await balance("Current")).includes("5,146.50"), await balance("Current"));

  // Deleting an account asks first and takes its transactions with it.
  await b.eval(`[...document.querySelector('[data-account="Savings"]').querySelectorAll('button')].find(x => x.textContent === 'Edit').click()`);
  await click("Delete…");
  ctx.check("money: deleting an account says what goes with it", await has("and its 0 transactions"));
  await click("Delete for good");
  await sleep(400);
  await open("#overview");
  ctx.check("money: the account is gone", !(await b.eval(`!!document.querySelector('[data-account="Savings"]')`)) && (await b.eval(`!!document.querySelector('[data-account="Current"]')`)));

  // A big spend early last month: this month is going lighter, and it says so.
  const token = await b.eval(`JSON.parse(sessionStorage.getItem('admin-auth')).access_token`);
  const rest = (path, init = {}) =>
    fetch(`http://localhost:8787/rest/v1/${path}`, { ...init, headers: { apikey: "x", Authorization: `Bearer ${token}`, "Content-Type": "application/json", "Accept-Profile": "os", "Content-Profile": "os", Prefer: "return=representation" } }).then((r) => r.json());
  const current = (await rest("accounts")).find((a) => a.name === "Current");
  const now = new Date();
  const lastMonth = iso(new Date(now.getFullYear(), now.getMonth() - 1, 1));
  await rest("transactions", { method: "POST", body: JSON.stringify({ account_id: current.id, date: lastMonth, amount: -100000, payee: "Pace e2e" }) });
  // Same page, new hash: reload so it reads the database again.
  await b.goto(`${ctx.base}/admin/`, 200);
  await open("#overview");
  const pace = await b.waitFor(`document.querySelector('[data-testid=spending-pace]')?.textContent`);
  ctx.check("money: spending is compared with this time last month", /^Spending: \d{1,2}% less than this time last month\.$/.test(pace ?? ""), pace);

  // ── Recurring ──
  const ago = (n) => iso(new Date(Date.now() - n * 86_400_000));
  const reload = async (hash) => {
    await b.goto(`${ctx.base}/admin/`, 200);
    await open(hash);
  };
  await reload("#recurring");
  await click("Add recurring");
  await b.waitFor(`!!document.querySelector('#rec-payee')`);
  await fill("#rec-payee", "Rent");
  await fill("#rec-amount", "950");
  await fill("#rec-next", today);
  await b.eval(`document.querySelector('#rec-payee').form.requestSubmit()`);
  ctx.check("money: a recurring payment is added", Boolean(await b.waitFor(`document.querySelector('[data-rule="Rent"]')?.innerText.includes('Every month')`)));
  ctx.check("…and today's is due, ready to add", Boolean(await b.waitFor(`!!document.querySelector('[data-testid=due] [data-due="Rent"]')`)));
  await b.eval(`[...document.querySelector('[data-due="Rent"]').querySelectorAll('button')].find(x => x.textContent === 'Add').click()`);
  await b.waitFor(`!document.querySelector('[data-due="Rent"]')`);
  const rentTxns = (await rest("transactions")).filter((t) => t.payee === "Rent");
  const rentRule = (await rest("recurring")).find((r) => r.payee === "Rent");
  ctx.check("money: adding it makes a transaction linked to the rule", rentTxns.length === 1 && rentTxns[0].recurring_id === rentRule.id && Number(rentTxns[0].amount) === -950 && rentTxns[0].date === today, JSON.stringify(rentTxns));
  ctx.check("…and moves the rule on a month", rentRule.next_on > ago(-27) && rentRule.next_on <= ago(-31), rentRule.next_on);
  ctx.check("money: the rule counts what it added", Boolean(await b.waitFor(`document.querySelector('[data-rule="Rent"]')?.innerText.includes('added 1 time')`)));
  await click("Pause Rent");
  ctx.check("money: a rule can be paused", Boolean(await b.waitFor(`document.querySelector('[data-rule="Rent"]')?.innerText.includes('Paused')`)));
  await click("Resume Rent");
  await b.waitFor(`!document.querySelector('[data-rule="Rent"]')?.innerText.includes('Paused')`);
  await sleep(300);
  ctx.check("…and resuming doesn't offer what was already added", !(await b.eval(`!!document.querySelector('[data-due="Rent"]')`)) && (await rest("recurring")).find((r) => r.payee === "Rent").next_on === rentRule.next_on);

  // Something paid about monthly, three times, is offered as recurring.
  for (const n of [90, 60, 30]) await rest("transactions", { method: "POST", body: JSON.stringify({ account_id: current.id, date: ago(n), amount: -15.99, payee: "Streamy" }) });
  await reload("#recurring");
  ctx.check("money: a monthly payment without a rule is suggested", Boolean(await b.waitFor(`!!document.querySelector('[data-suggest="Streamy"]')`)));
  await b.eval(`[...document.querySelector('[data-suggest="Streamy"]').querySelectorAll('button')].find(x => x.textContent === 'Make recurring').click()`);
  ctx.check("…and becomes one in a click", Boolean(await b.waitFor(`!!document.querySelector('[data-rule="Streamy"]') && !document.querySelector('[data-suggest="Streamy"]')`)));
  ctx.check("money: recurring totals per month", /^About .+ out each month\.$/.test(await b.eval(`document.querySelector('[data-testid=recurring-totals]').innerText`)));

  // ── Insights ──
  await reload("#insights");
  const ahead = await b.waitFor(`document.querySelector("[data-testid=forecast-summary]")?.innerText`);
  ctx.check("money: the forecast says where the month ends", /^With what’s recurring and already dated ahead, about .+ at the end of /.test(ahead ?? ""), ahead);
  ctx.check("money: insights chart the forecast, net worth, and money in and out", (await b.eval(`['forecast', 'worth-history', 'flow-history'].every(id => document.querySelector('[data-testid=' + id + '] svg, [data-testid=' + id + '] [role=img]'))`)) === true);
  const cats = await b.eval(`[...document.querySelectorAll('[data-testid=by-category] [data-category]')].map(x => x.dataset.category)`);
  ctx.check("money: spending by category, this month", cats.includes("Groceries") && cats.includes("No category") && cats.at(-1) === "No category", JSON.stringify(cats));
  await click("Previous month");
  ctx.check("…and any earlier month", Boolean(await b.waitFor(`document.querySelector('[data-testid=by-category]').innerText.includes('No category') && document.querySelector('[data-testid=category-month]').innerText !== ''`)));
  const shots = process.argv.find((a) => a.startsWith("--shots="))?.slice(8);
  if (shots) {
    await click("Next month");
    await sleep(400);
    await b.screenshot(`${shots}/money-insights.png`, { fullPage: true });
    await reload("#recurring");
    await b.screenshot(`${shots}/money-recurring.png`);
  }
}
