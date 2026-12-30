// Minimal Chrome DevTools Protocol driver for end-to-end checks: no
// Puppeteer/Playwright dependency. Launches headless Chrome, opens a URL,
// collects console output and uncaught errors, and evaluates expressions.
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const CHROME =
  process.env.CHROME_PATH ??
  (process.platform === "win32"
    ? "C:/Program Files/Google/Chrome/Application/chrome.exe"
    : process.platform === "darwin"
      ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
      : "google-chrome");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function launch() {
  const profile = mkdtempSync(path.join(tmpdir(), "cdp-"));
  const port = 9300 + Math.floor(Math.random() * 500);
  const proc = spawn(CHROME, ["--headless=new", "--disable-gpu", `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, "--window-size=1280,900", "about:blank"], {
    stdio: "ignore",
  });
  let target;
  for (let i = 0; i < 50 && !target; i++) {
    await sleep(200);
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      target = list.find((t) => t.type === "page");
    } catch {
      /* not up yet */
    }
  }
  if (!target) throw new Error("Chrome did not start");

  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener("open", r, { once: true }));
  let id = 0;
  const pending = new Map();
  const logs = [];
  const listeners = new Set();
  ws.addEventListener("message", (e) => {
    const msg = JSON.parse(e.data);
    if (msg.id && pending.has(msg.id)) {
      pending.get(msg.id)(msg);
      pending.delete(msg.id);
    } else if (msg.method === "Runtime.consoleAPICalled") {
      logs.push(`${msg.params.type}: ${msg.params.args.map((a) => a.value ?? a.description ?? "").join(" ")}`);
    } else if (msg.method === "Runtime.exceptionThrown") {
      logs.push(`exception: ${msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text}`);
    } else if (msg.method === "Log.entryAdded") {
      logs.push(`${msg.params.entry.level}: ${msg.params.entry.text} ${msg.params.entry.url ?? ""}`);
    }
    // A page holding unsaved work asks before it is left; the checks navigate
    // on purpose, so say yes (and count it) rather than hang on the prompt.
    if (msg.method === "Page.javascriptDialogOpening" && msg.params.type === "beforeunload") {
      leaveAsks.count++;
      ws.send(JSON.stringify({ id: ++id, method: "Page.handleJavaScriptDialog", params: { accept: true } }));
    }
    if (msg.method) for (const l of listeners) l(msg);
  });
  const leaveAsks = { count: 0 };
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const n = ++id;
      pending.set(n, (m) => (m.error ? reject(new Error(m.error.message)) : resolve(m.result)));
      ws.send(JSON.stringify({ id: n, method, params }));
    });
  await send("Runtime.enable");
  await send("Log.enable");
  await send("Page.enable");

  return {
    logs,
    /** How many times a page asked before being left (beforeunload). */
    leaveAsks,
    /** Raw DevTools protocol call, for things like network emulation. */
    send,
    /** Calls `fn` with every protocol event; returns a function that stops it. */
    onEvent(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    async goto(url, waitMs = 2500) {
      logs.length = 0;
      await send("Page.navigate", { url });
      await sleep(waitMs);
    },
    async eval(expression) {
      const r = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? "eval failed");
      return r.result.value;
    },
    /** Poll until expression is truthy (or time out) and return its value. */
    async waitFor(expression, timeoutMs = 8000) {
      const until = Date.now() + timeoutMs;
      for (;;) {
        const v = await this.eval(expression).catch(() => undefined);
        if (v || Date.now() > until) return v;
        await sleep(150);
      }
    },
    /** Save a PNG of the viewport (or the full page). */
    async screenshot(file, { fullPage = false } = {}) {
      const { data } = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: fullPage });
      const { writeFileSync } = await import("node:fs");
      writeFileSync(file, Buffer.from(data, "base64"));
    },
    async close() {
      ws.close();
      proc.kill();
      await sleep(300);
      try {
        rmSync(profile, { recursive: true, force: true });
      } catch {
        /* Chrome may still hold a file on Windows */
      }
    },
  };
}
