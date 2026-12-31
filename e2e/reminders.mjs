// Reminders: the page, turning notifications on, and the service worker showing a push.
// Headless Chrome can't reach a real push service, so the browser's PushManager is
// stubbed; the push itself is delivered to the real service worker through DevTools.
export async function remindersSuite(ctx) {
  const b = ctx.browser;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const q = (s) => JSON.stringify(s);
  const fill = (selector, value) =>
    b.eval(`(() => {
      const el = document.querySelector(${q(selector)});
      if (!el) throw new Error('no field ' + ${q(selector)});
      const proto = el instanceof HTMLSelectElement ? HTMLSelectElement : HTMLInputElement;
      Object.getOwnPropertyDescriptor(proto.prototype, 'value').set.call(el, ${q(value)});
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
  const open = async () => {
    await b.goto(`${ctx.base}/admin/reminders/`, 300);
    await b.waitFor(`location.pathname === '/admin/reminders/' && !!document.querySelector('[data-testid=this-device]') && !document.querySelector('main .animate-pulse')`, 15000);
    await sleep(250);
  };

  const anon = await fetch("http://localhost:8787/rest/v1/push_subscriptions?select=*", { headers: { apikey: "x", "Accept-Profile": "os" } });
  ctx.check("reminders: the public key can't read devices", anon.status === 401, `HTTP ${anon.status}`);

  // A fake push subscription for every page from now on, and permission granted.
  const endpoint = "https://push.example.test/e2e-device-1";
  const { identifier } = await b.send("Page.addScriptToEvaluateOnNewDocument", {
    source: `(() => {
      if (!self.PushManager) return;
      const sub = { endpoint: ${q(endpoint)}, toJSON: () => ({ endpoint: ${q(endpoint)}, keys: { p256dh: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4", auth: "BTBZMqHH6r4Tts7J_aSIgg" } }) };
      let on = sessionStorage.getItem('e2e-push') === '1';
      PushManager.prototype.getSubscription = async () => (on ? sub : null);
      PushManager.prototype.subscribe = async (opts) => {
        if (!opts?.userVisibleOnly || !(opts.applicationServerKey?.byteLength === 65)) throw new Error('bad subscribe options');
        on = true; sessionStorage.setItem('e2e-push', '1'); return sub;
      };
    })()`,
  });
  await b.send("Browser.grantPermissions", { origin: new URL(ctx.base).origin, permissions: ["notifications"] }).catch(() => {});

  try {
    await open();
    ctx.check("reminders: an empty list offers starters", (await has("No reminders yet")) && (await has("No devices yet")));

    await click("Turn on notifications here");
    ctx.check("reminders: turning notifications on saves this device", Boolean(await b.waitFor(`!!document.querySelector('[data-testid=device-on]') && document.querySelector('[data-testid=devices]')?.innerText.includes('Chrome')`, 8000)));
    await open();
    ctx.check("reminders: the device is still on after a reload, listed once", Boolean(await b.waitFor(`!!document.querySelector('[data-testid=device-on]') && document.querySelectorAll('[data-testid=devices] li').length === 1`, 8000)));

    await click("Plan your day");
    ctx.check("reminders: a starter adds a weekday reminder with its next time", Boolean(await b.waitFor(`[...document.querySelectorAll('[data-testid=reminder]')].some(r => r.innerText.includes('Plan your day') && r.innerText.includes('Weekdays at 08:30') && r.innerText.includes('Next:'))`)));

    // Custom: no days is refused.
    await fill("#r-title", "Drink water");
    for (let i = 0; i < 7; i++) await b.eval(`document.querySelectorAll('[aria-label=Days] button')[${i}].click()`);
    await b.eval(`document.querySelector('#r-title').form.requestSubmit()`);
    ctx.check("reminders: a repeating reminder needs a day", await has("Pick at least one day"));
    await b.eval(`[...document.querySelectorAll('[aria-label=Days] button')].filter((_, i) => i === 0 || i === 2).forEach(x => x.click())`);
    await fill("#r-time", "07:15");
    await fill("#r-url", "/admin/habits/");
    await b.eval(`document.querySelector('#r-title').form.requestSubmit()`);
    ctx.check("reminders: a custom reminder is saved with its days and time", Boolean(await b.waitFor(`[...document.querySelectorAll('[data-testid=reminder]')].some(r => r.innerText.includes('Drink water') && r.innerText.includes('Mon, Wed at 07:15'))`)));

    await click("Pause Drink water");
    ctx.check("reminders: pausing shows it", Boolean(await b.waitFor(`[...document.querySelectorAll('[data-testid=reminder]')].some(r => r.innerText.includes('Drink water') && r.innerText.includes('Paused'))`)));
    await click("Delete Drink water");
    await sleep(300);
    await open();
    ctx.check("reminders: delete removes it for good", (await b.eval(`document.querySelectorAll('[data-testid=reminder]').length`)) === 1);

    await click("Send a test from the server");
    ctx.check("reminders: a server test queues a one-off due now", Boolean(await b.waitFor(`[...document.querySelectorAll('[data-testid=reminder]')].some(r => r.innerText.includes('Test reminder') && r.innerText.includes('Once,'))`)));

    // The real service worker shows a pushed message, and only ever links into the admin.
    await b.send("ServiceWorker.enable");
    const reg = await new Promise((resolve) => {
      const stop = b.onEvent((m) => {
        if (m.method !== "ServiceWorker.workerRegistrationUpdated") return;
        const r = m.params.registrations.find((x) => x.scopeURL.endsWith("/admin/") && !x.isDeleted);
        if (r) {
          stop();
          resolve(r);
        }
      });
      setTimeout(() => resolve(null), 5000);
    });
    if (!reg) ctx.check("reminders: found the service worker", false);
    else {
      const push = (data) => b.send("ServiceWorker.deliverPushMessage", { origin: new URL(ctx.base).origin, registrationId: reg.registrationId, data: JSON.stringify(data) });
      await push({ title: "Evening check-in", body: "One good thing today?", url: "/admin/notes/", tag: "reminder-a" });
      await push({ title: "Sneaky", body: "x", url: "https://evil.example/", tag: "reminder-b" });
      const shown = await b.waitFor(`navigator.serviceWorker.ready.then(r => r.getNotifications()).then(ns => ns.length >= 2 ? ns.map(n => ({ title: n.title, body: n.body, url: n.data?.url })) : null)`, 8000);
      const a = shown?.find?.((n) => n.title === "Evening check-in");
      const s = shown?.find?.((n) => n.title === "Sneaky");
      ctx.check("reminders: a push shows a notification that opens the right page", a?.body === "One good thing today?" && a?.url === `${ctx.base}/admin/notes/`, JSON.stringify(shown));
      ctx.check("reminders: a push can't link outside the admin", s?.url === `${ctx.base}/admin/`, JSON.stringify(s));
      await b.eval(`navigator.serviceWorker.ready.then(r => r.getNotifications()).then(ns => ns.forEach(n => n.close()))`);
    }
    await b.send("ServiceWorker.disable").catch(() => {});
  } finally {
    await b.send("Page.removeScriptToEvaluateOnNewDocument", { identifier }).catch(() => {});
  }
}
