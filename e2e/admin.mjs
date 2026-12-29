// Admin sign-in, MFA enrolment and challenge, guards, and session storage,
// through the real supabase-js client against the mock auth server.
const CODE = "246810"; // VALID_TOTP in mock-supabase.mjs
const PASSWORD = "correct horse battery";

export async function adminSuite(ctx) {
  const b = ctx.browser;
  const path = () => b.eval("location.pathname");
  const at = (p, ms = 8000) => b.waitFor(`location.pathname === ${JSON.stringify(p)} && document.querySelector('h1') && !document.body.textContent.includes('Checking your session')`, ms);
  const h1 = () => b.eval(`document.querySelector('main h1')?.textContent ?? ''`);
  const text = (s) => b.eval(`document.body.textContent.includes(${JSON.stringify(s)})`);
  const fill = (selector, value) =>
    b.eval(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, ${JSON.stringify(value)});
      el.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
  const press = (label) =>
    b.eval(`(() => {
      const btn = [...document.querySelectorAll('button')].find(x => (x.textContent.trim() || x.getAttribute('aria-label')) === ${JSON.stringify(label)});
      if (!btn) throw new Error('no button ' + ${JSON.stringify(label)});
      btn.click();
    })()`);
  const signIn = async (email, password = PASSWORD) => {
    await b.goto(`${ctx.base}/admin/login/`, 200);
    await at("/admin/login/");
    await fill('input[name="email"]', email);
    await fill('input[name="password"]', password);
    await press("Continue");
  };
  const code = async (c) => {
    await b.waitFor(`!!document.querySelector('input[autocomplete="one-time-code"]')`);
    await fill('input[autocomplete="one-time-code"]', c);
    await b.eval(`document.querySelector('input[autocomplete="one-time-code"]').form.requestSubmit()`);
  };

  await ctx.control("reset-auth");

  // Signed out: every admin page sends you to the login.
  await b.goto(`${ctx.base}/admin/security/`, 200);
  ctx.check("signed out: /admin/security/ goes to the login", Boolean(await at("/admin/login/")), await path());
  ctx.check("…and admin pages ask search engines to stay away", await b.eval(`document.querySelector('meta[name="robots"]')?.content.includes('noindex')`));

  // Wrong password: generic message.
  await signIn("owner@example.com", "wrong password");
  ctx.check("wrong password shows a generic error", Boolean(await b.waitFor(`document.querySelector('[role=alert]')?.textContent.includes('don’t match')`)));

  // First sign-in: no authenticator yet → setup.
  await signIn("owner@example.com");
  ctx.check("first sign-in goes to authenticator setup", Boolean(await at("/admin/mfa/setup/")), await path());
  ctx.check("…showing a QR code and the manual key", Boolean(await b.waitFor(`document.querySelector('img[alt^="QR code"]')?.src.startsWith('data:image/svg+xml') && document.body.textContent.includes('JBSWY3DPEHPK3PXP')`)));

  // Password-only session can't reach the dashboard.
  await b.goto(`${ctx.base}/admin/`, 200);
  ctx.check("password-only session is kept out of the dashboard", Boolean(await at("/admin/mfa/setup/")), await path());

  await code("111111");
  ctx.check("wrong code is rejected", Boolean(await b.waitFor(`document.querySelector('[role=alert]')?.textContent.includes('didn’t work')`)));
  await code(CODE);
  ctx.check("correct code opens Today", Boolean(await at("/admin/")) && /^(Good|Working)/.test(await h1()), await path());
  await b.goto(`${ctx.base}/admin/site/`, 300);
  ctx.check("…and the site overview has numbers from admin_overview()", Boolean(await b.waitFor(`document.body.textContent.includes('Unread messages') && document.body.textContent.includes('Security check passed')`)));

  // Session storage: per tab, never localStorage.
  ctx.check(
    "session is kept in sessionStorage, not localStorage",
    await b.eval(`!!sessionStorage.getItem('admin-auth') && !Object.keys(localStorage).some(k => k.includes('auth'))`),
  );

  // Security: one authenticator → warning, remove disabled; add a backup.
  await b.goto(`${ctx.base}/admin/security/`, 200);
  await at("/admin/security/");
  await b.waitFor(`document.body.textContent.includes('Added')`);
  ctx.check("one authenticator: warns to add a backup", await text("Add a backup now"));
  ctx.check("…and won't remove the only one", await b.eval(`[...document.querySelectorAll('button')].find(x => x.innerText.trim()==='Remove')?.getAttribute('aria-disabled') === 'true'`));
  await press("Add an authenticator");
  await code(CODE);
  ctx.check(
    "backup authenticator added",
    Boolean(await b.waitFor(`[...document.querySelectorAll('button')].filter(x => x.textContent.trim()==='Remove' && !x.disabled).length === 2`)),
  );

  // Sign out, sign in again → challenge (not setup), then dashboard.
  await press("Sign out");
  ctx.check("sign out returns to the login", Boolean(await at("/admin/login/")));
  ctx.check("…and clears the session", await b.eval(`!sessionStorage.getItem('admin-auth')`));
  await signIn("owner@example.com");
  ctx.check("next sign-in asks for a code", Boolean(await at("/admin/mfa/")), await path());
  ctx.check("…letting you pick between two authenticators", Boolean(await b.waitFor(`document.querySelectorAll('select option').length === 2`)));
  await code(CODE);
  ctx.check("…then opens the dashboard", Boolean(await at("/admin/")), await path());

  // A different account, even after a password, is turned away.
  await press("Sign out");
  await at("/admin/login/");
  await signIn("stranger@example.com");
  ctx.check("another account is told it is not the owner", Boolean(await b.waitFor(`document.body.textContent.includes('Not the owner')`)));
  const strangerOverview = await b.eval(`fetch('http://localhost:8787/rest/v1/rpc/admin_overview', { method: 'POST', headers: { apikey: 'x', Authorization: 'Bearer ' + JSON.parse(sessionStorage.getItem('admin-auth')).access_token } }).then(r => r.status)`);
  ctx.check("another account cannot read admin data", strangerOverview === 403, String(strangerOverview));

  // Owner not registered yet: the setup step is explained.
  await ctx.control("reset-auth");
  await ctx.control("owner", { configured: false });
  await b.eval(`sessionStorage.clear()`);
  await signIn("owner@example.com");
  ctx.check("missing app.owner row is explained", Boolean(await b.waitFor(`document.body.textContent.includes('One setup step left')`)));
  // The server forgets every session (e.g. "sign out everywhere" elsewhere):
  // the stale one in this tab must lead back to the login, not to an error.
  await ctx.control("reset-auth");
  await b.goto(`${ctx.base}/admin/`, 200);
  ctx.check("a revoked session falls back to the login", Boolean(await at("/admin/login/")), await path());
  ctx.check("…and is cleared from the tab", await b.eval(`!sessionStorage.getItem('admin-auth')`));
}
