// Data export and paging past Supabase's 1000-row cap, against the mock database.
export async function exportSuite(ctx) {
  const b = ctx.browser;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const q = (s) => JSON.stringify(s);
  const token = () => b.eval(`JSON.parse(sessionStorage.getItem('admin-auth')).access_token`);
  const api = async (path, init = {}) => {
    const r = await fetch(`http://localhost:8787/rest/v1/${path}`, {
      ...init,
      headers: { apikey: "x", Authorization: `Bearer ${await token()}`, "Content-Type": "application/json", "Accept-Profile": "os", "Content-Profile": "os", Prefer: "return=representation", ...(init.headers ?? {}) },
    });
    return { body: await r.json(), range: r.headers.get("content-range") };
  };
  const post = async (table, row) => (await api(table, { method: "POST", body: JSON.stringify(row) })).body;
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

  // 1205 transactions: more than one answer from the API can hold.
  const [acc] = await post("accounts", { name: "Paging account", type: "checking", currency: "EUR", opening_balance: 0 });
  const day = iso(new Date());
  await post("transactions", Array.from({ length: 1205 }, (_, i) => ({ account_id: acc.id, date: day, amount: "-1.00", payee: `Paging ${i}` })));
  await post("tasks", { title: "=HYPERLINK(\"http://evil.example\")" });
  const capped = await api("transactions?select=id", { headers: { Prefer: "count=exact" } });
  const total = Number(capped.range?.split("/")[1]);
  ctx.check("paging: the API caps one answer at 1000 rows, like Supabase", capped.body.length === 1000 && total >= 1205, `${capped.body.length} rows, range ${capped.range}`);

  // The Money screen pages through, so the balance counts all 1205.
  await b.goto(`${ctx.base}/admin/money/`, 200);
  await b.waitFor(`((document.querySelector('main')?.innerText ?? '') + (document.getElementById('record-column')?.innerText ?? '')).includes('Paging account')`, 15000);
  await sleep(300);
  const money = await b.eval(`document.querySelector('main').innerText`);
  ctx.check("paging: Money counts every transaction past 1000", money.includes("1,205.00"), (money.match(/[^\n]*1,[02]0[05]\.00[^\n]*/) ?? ["(no balance found)"])[0]);

  // Export.
  await b.goto(`${ctx.base}/admin/export/`, 200);
  const ready = await b.waitFor(`document.querySelector('[data-testid=export-summary]')?.textContent.includes('rows from')`, 20000);
  ctx.check("export: reads every table", Boolean(ready), await b.eval(`document.querySelector('[data-testid=export-summary]')?.textContent`));
  const shown = await b.eval(`document.querySelector('[data-export="os.transactions"] [data-count]')?.textContent`);
  ctx.check("export: counts all transactions, not just the first 1000", shown === `${total.toLocaleString("en-US")} rows`, `${shown} vs ${total}`);

  // Capture downloads instead of saving them.
  await b.eval(`window.__dl = []; HTMLAnchorElement.prototype.click = function () { window.__dl.push({ name: this.download, href: this.href }); }`);
  const grab = (i) => b.eval(`fetch(window.__dl[${i}].href).then(r => r.arrayBuffer()).then(buf => new TextDecoder('utf-8', { ignoreBOM: true }).decode(buf)).then(text => ({ name: window.__dl[${i}].name, text }))`);
  await b.eval(`[...document.querySelectorAll('button')].find(x => x.textContent.trim() === 'Download JSON').click()`);
  const json = await grab(0);
  const data = JSON.parse(json.text);
  ctx.check(
    "export: the JSON has every table and row",
    json.name.startsWith("personal-data-") && data.format === "personalos-export" && data.tables["os.transactions"].length === total && data.missing.length === 0 && "public.posts" in data.tables,
    `${json.name}: ${Object.keys(data.tables ?? {}).length} tables, ${data.tables?.["os.transactions"]?.length} transactions`,
  );
  await b.eval(`document.querySelector('[aria-label=${q("Download Tasks as CSV")}]').click()`);
  const csv = await grab(1);
  ctx.check("export: CSV defuses spreadsheet formulas", csv.name.startsWith("os.tasks-") && csv.text.startsWith("\uFEFFid,") && csv.text.includes(`"'=HYPERLINK(""http://evil.example"")"`), csv.text.slice(0, 120));
}
