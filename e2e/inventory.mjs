// Inventory: places, items, stock to Tasks, warranties (and the Today panel), loans, photos, search.
export async function inventorySuite(ctx) {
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
  const inDays = (n) => {
    const d = new Date();
    d.setDate(d.getDate() + n);
    return local(d);
  };
  const open = async () => {
    await b.goto(`${ctx.base}/admin/inventory/`, 200);
    await b.waitFor(`location.pathname === '/admin/inventory/' && !!document.querySelector('main h1') && !document.querySelector('main .animate-pulse')`, 15000);
    await sleep(250);
  };
  const type = (sel, value, blur = false) =>
    b.eval(`(() => {
      const el = document.querySelector(${q(sel)});
      if (!el) throw new Error('no field ' + ${q(sel)});
      const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${q(value)});
      el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
      if (${blur}) el.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    })()`);
  const press = (label, scope = "main, #record-column") =>
    b.eval(`(() => {
      const btn = [...document.querySelectorAll(${q(scope)})].flatMap((el) => [...el.querySelectorAll('button')]).find(x => (x.getAttribute('aria-label') || x.textContent.trim()) === ${q(label)} && !x.disabled);
      if (!btn) throw new Error('no button ' + ${q(label)});
      btn.click();
    })()`);
  const submit = (form) => b.eval(`document.querySelector('form[aria-label=${q(form)}]').requestSubmit()`);
  // Quantity, lending and the like update on screen at once and save in the background: poll the database.
  const eventually = async (fn) => {
    for (let t = 0; t < 40; t++) {
      if (await fn()) return true;
      await sleep(100);
    }
    return false;
  };
  const text = (sel) => b.eval(`document.querySelector(${q(sel)})?.innerText ?? ''`);

  await open();
  ctx.check("inventory: starts empty with a hint", (await text("main")).includes("Nothing here yet"));

  // Places: a room, then a cupboard inside it.
  await type('input[aria-label="New room"]', "Kitchen");
  await b.eval(`document.querySelector('input[aria-label="New room"]').form.requestSubmit()`);
  await b.waitFor(`!!document.querySelector('[data-place="Kitchen"]')`);
  await press("Add a place inside Kitchen");
  await b.waitFor(`!!document.querySelector('input[aria-label="New place inside Kitchen"]')`);
  await type('input[aria-label="New place inside Kitchen"]', "Cupboard");
  await b.eval(`document.querySelector('input[aria-label="New place inside Kitchen"]').form.requestSubmit()`);
  ctx.check("inventory: places nest (room → cupboard)", !!(await b.waitFor(`!!document.querySelector('[data-place="Cupboard"]') && document.querySelector('[data-place="Cupboard"]').style.paddingLeft === '14px'`)));

  // An item in the cupboard; its editor opens.
  const cupboard = (await api("places?name=eq.Cupboard"))[0];
  await type('select[aria-label="Place"]', cupboard.id);
  await type('input[aria-label="Find or add an item"]', "Coffee");
  ctx.check("inventory: one bar finds and offers to add what isn't there", !!(await b.waitFor(`document.querySelector('[data-testid=no-match]')?.innerText.includes('Nothing called “Coffee” yet')`)));
  await submit("Find or add an item");
  await b.waitFor(`!!document.querySelector('[data-item="Coffee"]') && !!document.querySelector('[data-testid=item-editor]')`);
  ctx.check("inventory: …into the place being shown", (await api("items?name=eq.Coffee"))[0]?.place_id === cupboard.id);
  await type('select[aria-label="Place"]', "");
  ctx.check("inventory: items are grouped under their place's full path", (await text("[data-testid=items]")).includes("Kitchen › Cupboard"));

  // Low at 2 with 1 left: on the shopping list; to Tasks.
  const coffee = (await api("items?name=eq.Coffee"))[0];
  await type(`#item-${coffee.id}-min_quantity`, "2", true);
  ctx.check("inventory: below the minimum puts it on the shopping list", !!(await b.waitFor(`document.querySelector('[data-testid=shopping]')?.innerText.includes('Coffee')`)));
  await press("To Tasks", "[data-testid=shopping]");
  await b.waitFor(`document.querySelector('[data-testid=shopping]')?.innerText.includes('In Tasks')`);
  const task = (await api(`tasks?title=eq.${encodeURIComponent("Buy Coffee (2)")}`))[0];
  const shop = (await api("projects?name=eq.Shopping"))[0];
  const linked = (await api(`items?id=eq.${coffee.id}`))[0].buy_task_id;
  const shops = await api("projects?name=eq.Shopping");
  ctx.check("inventory: shopping goes to a Shopping project in Tasks", task?.title === "Buy Coffee (2)" && task.project_id === shop?.id && linked === task.id && shops.length === 1, JSON.stringify({ task, shops, linked }));
  ctx.check("inventory: …and isn't added twice", !(await b.eval(`[...document.querySelectorAll('[data-testid=shopping] button')].some(x => x.textContent.includes('To Tasks'))`)));

  // + and −.
  await press("One more Coffee");
  await b.waitFor(`document.querySelector('[data-item="Coffee"] [data-testid=qty]').innerText === '2'`);
  await press("One more Coffee");
  ctx.check("inventory: restocking takes it off the list", !!(await b.waitFor(`!document.querySelector('[data-testid=shopping]')`)) && (await eventually(async () => Number((await api(`items?id=eq.${coffee.id}`))[0].quantity) === 3)));

  // A warranty ending in 5 days, a person, a loan.
  await api("items", { method: "POST", body: JSON.stringify({ name: "Laptop", bought_on: inDays(-700), warranty_until: inDays(5), price: 1200, currency: "EUR", category: "Electronics" }) });
  await api("people", { method: "POST", body: JSON.stringify({ name: "Sam" }) });
  await open();
  ctx.check("inventory: warranties ending soon are listed", (await text("[data-testid=warranties]")).includes("Warranty ends in 5 days"));
  ctx.check("inventory: what you paid is added up", (await text("[data-testid=inventory-total]")).includes("1,200"));
  const sam = (await api("people?name=eq.Sam"))[0];
  const laptop = (await api("items?name=eq.Laptop"))[0];
  await b.eval(`document.querySelector('[data-item="Laptop"] button[aria-expanded]').click()`);
  await b.waitFor(`!!document.querySelector('#item-${laptop.id}-lent')`);
  await type(`#item-${laptop.id}-lent`, sam.id);
  await b.waitFor(`document.querySelector('[data-testid=lent]')?.innerText.includes('Sam')`);
  const lentOk = await eventually(async () => {
    const row = (await api(`items?id=eq.${laptop.id}`))[0];
    return row.lent_to === sam.id && row.lent_on === inDays(0);
  });
  ctx.check("inventory: lending records who and since when", lentOk && (await text("[data-testid=lent]")).includes("today"));
  await press("Returned");
  ctx.check("inventory: …and Returned clears it", !!(await b.waitFor(`!document.querySelector('[data-testid=lent]')`)) && (await eventually(async () => (await api(`items?id=eq.${laptop.id}`))[0].lent_to === null)));

  // A warranty that can't end before the purchase is refused in the form.
  await type(`#item-${laptop.id}-warranty_until`, inDays(-800), true);
  ctx.check("inventory: a warranty ending before purchase is refused", !!(await b.waitFor(`document.querySelector('main').innerText.includes('can’t end before you bought it')`)) && (await api(`items?id=eq.${laptop.id}`))[0].warranty_until === inDays(5));

  // A photo goes to Drive → Inventory and shows as a thumbnail.
  await b.eval(`(async () => {
    const c = document.createElement('canvas'); c.width = 400; c.height = 300;
    const g = c.getContext('2d'); g.fillStyle = '#456'; g.fillRect(0, 0, 400, 300);
    const blob = await new Promise(res => c.toBlob(res, 'image/png'));
    const dt = new DataTransfer(); dt.items.add(new File([blob], 'laptop.png', { type: 'image/png' }));
    const input = document.querySelector('[data-testid=item-editor] input[aria-label=Photo]'); input.files = dt.files; input.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
  await b.waitFor(`!!document.querySelector('[data-item="Laptop"] img')`, 20000);
  const withPhoto = (await api(`items?id=eq.${laptop.id}`))[0];
  const photo = (await api(`files?id=eq.${withPhoto.photo_id}`))[0];
  const folder = photo && (await api(`folders?id=eq.${photo.folder_id}`))[0];
  ctx.check("inventory: a photo is kept in Drive → Inventory", photo?.status === "ready" && folder?.name === "Inventory");

  // Today panel on the Overview.
  await b.goto(`${ctx.base}/admin/`, 200);
  ctx.check("inventory: the Today panel mentions the warranty", !!(await b.waitFor(`document.querySelector('[data-testid=today-warranties]')?.innerText === 'A warranty ends soon'`, 15000)));

  // Search, place filter, deleting a place.
  await open();
  await type('input[aria-label="Find or add an item"]', "cupboard");
  ctx.check("inventory: search looks at places too", !!(await b.waitFor(`!!document.querySelector('[data-item="Coffee"]') && !document.querySelector('[data-item="Laptop"]')`)));
  await type('input[aria-label="Find or add an item"]', "");
  const kitchen = (await api("places?name=eq.Kitchen"))[0];
  await type('select[aria-label="Place"]', kitchen.id);
  ctx.check("inventory: a room shows what's in the places inside it", !!(await b.waitFor(`!!document.querySelector('[data-item="Coffee"]') && !document.querySelector('[data-item="Laptop"]')`)));
  await type('select[aria-label="Place"]', "");
  await press("Delete Kitchen");
  await b.waitFor(`document.querySelector('[data-testid=places]').innerText.includes('The things there stay')`);
  await press("Delete", "[data-testid=places]");
  await b.waitFor(`!document.querySelector('[data-place="Kitchen"]')`);
  ctx.check("inventory: deleting a room takes the places inside, keeping the things", (await api("places")).length === 0 && (await api(`items?id=eq.${coffee.id}`))[0].place_id === null && (await text("[data-testid=items]")).includes("No place"));
}
