// Whiteboard and Mind maps: real pointer and keyboard input, autosave,
// conflicts, and how long the main thread stays busy (the lag people feel).
export async function canvasSuite(ctx) {
  const b = ctx.browser;
  const shots = process.argv.find((a) => a.startsWith("--shots="))?.slice(8);
  const shot = async (name) => shots && (await b.screenshot(`${shots}/${name}.png`));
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
  const key = async (k, mods = 0) => {
    const codes = { Tab: [9, "Tab"], Enter: [13, "Enter"], Escape: [27, "Escape"], Delete: [46, "Delete"], " ": [32, "Space"], ArrowLeft: [37, "ArrowLeft"], ArrowUp: [38, "ArrowUp"], ArrowRight: [39, "ArrowRight"], ArrowDown: [40, "ArrowDown"] };
    const [code, name] = codes[k] ?? [k.toUpperCase().charCodeAt(0), `Key${k.toUpperCase()}`];
    const text = k.length === 1 && !(mods & 2) ? k : k === "Enter" ? "\r" : undefined;
    await b.send("Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", key: k, code: name, windowsVirtualKeyCode: code, modifiers: mods, text });
    await b.send("Input.dispatchKeyEvent", { type: "keyUp", key: k, code: name, windowsVirtualKeyCode: code, modifiers: mods });
  };
  const typeText = (t) => b.send("Input.insertText", { text: t });
  const mouse = (type, x, y, extra = {}) => b.send("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons: type === "mouseReleased" ? 0 : 1, clickCount: 1, ...extra });
  /** Busiest main-thread stretch (ms) while `fn` runs: long tasks are what make drawing stutter. */
  const busy = async (fn) => {
    await b.eval(`window.__long = []; window.__obs?.disconnect(); window.__obs = new PerformanceObserver((l) => window.__long.push(...l.getEntries().map((e) => e.duration))); window.__obs.observe({ type: 'longtask' }); true`);
    await fn();
    await sleep(300);
    return b.eval(`({ max: Math.round(Math.max(0, ...window.__long)), total: Math.round(window.__long.reduce((a, b) => a + b, 0)) })`);
  };
  const ready = (sel) => b.waitFor(`!!document.querySelector(${q(sel)}) && !document.querySelector('main .animate-pulse')`, 20000);

  // ── Whiteboard ──
  await b.goto(`${ctx.base}/admin/whiteboard/`, 200);
  await ready("main h1");
  ctx.check("whiteboard: empty list invites a first board", (await b.eval(`document.querySelector('main').innerText`)).includes("No boards yet"));
  const board = (await api("boards", { method: "POST", body: JSON.stringify({ title: "Plans" }) }))[0];
  await b.goto(`${ctx.base}/admin/whiteboard/?id=${board.id}`, 200);
  ctx.check("whiteboard: canvas loads with local fonts", !!(await b.waitFor(`!!document.querySelector('[data-testid=canvas] canvas.interactive')`, 25000)));
  await sleep(800);
  const box = await b.eval(`(() => { const r = document.querySelector('[data-testid=canvas] canvas.interactive').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()`);
  // Freehand strokes: 12 strokes × 40 moves, timed.
  await b.eval(`document.querySelector('[data-testid=canvas] .excalidraw')?.focus?.(); true`);
  await key("p");
  const drawing = await busy(async () => {
    for (let s = 0; s < 12; s++) {
      const x0 = box.x + 320 + s * 30, y0 = box.y + 140; // clear of the tool panel on the left
      await mouse("mousePressed", x0, y0);
      for (let i = 1; i <= 40; i++) await mouse("mouseMoved", x0 + Math.sin(i / 4) * 20, y0 + i * 4);
      await mouse("mouseReleased", x0, y0 + 160);
      await sleep(60);
    }
  });
  ctx.check(`whiteboard: drawing never blocks the page for long (longest ${drawing.max}ms)`, drawing.max < 200);
  // A rectangle, then autosave.
  await key("r");
  await mouse("mousePressed", box.x + box.w - 300, box.y + 100);
  await mouse("mouseMoved", box.x + box.w - 150, box.y + 200);
  await mouse("mouseReleased", box.x + box.w - 150, box.y + 200);
  ctx.check("whiteboard: shows unsaved right after drawing", (await b.eval(`document.querySelector('[data-testid=board-status]').dataset.status`)) !== "saved");
  await b.waitFor(`document.querySelector('[data-testid=board-status]').dataset.status === 'saved'`, 10000);
  const stored = (await api(`boards?id=eq.${board.id}`))[0];
  ctx.check("whiteboard: autosave stores the strokes and the rectangle", stored.scene.elements.filter((e) => e.type === "freedraw").length === 12 && stored.scene.elements.some((e) => e.type === "rectangle"));
  ctx.check("whiteboard: saved view state stays small (no collaborators, no open menus)", !("collaborators" in stored.scene.appState) && JSON.stringify(stored.scene.appState).length < 2000);
  // Focus mode covers the screen and leaves with Escape.
  await b.eval(`[...document.querySelectorAll('main button')].find((x) => x.textContent.includes('Focus mode')).click()`);
  ctx.check("whiteboard: focus mode fills the screen", !!(await b.waitFor(`(() => { const r = document.querySelector('[data-testid=canvas][data-focus]')?.getBoundingClientRect(); return !!r && r.width >= innerWidth - 1 && r.height >= innerHeight - 1; })()`)));
  ctx.check("whiteboard: focus mode puts the keyboard on the canvas", !!(await b.eval(`!!document.activeElement?.closest('[data-testid=canvas]')`)));
  await key("Escape");
  ctx.check("whiteboard: Escape leaves focus mode", !!(await b.waitFor(`!document.querySelector('[data-testid=canvas][data-focus]')`)));
  // Reload: the drawing comes back.
  await b.goto(`${ctx.base}/admin/whiteboard/?id=${board.id}`, 200);
  await b.waitFor(`!!document.querySelector('[data-testid=canvas] canvas.interactive')`, 25000);
  await sleep(600);
  await mouse("mousePressed", box.x + box.w / 2, box.y + box.h - 60);
  await mouse("mouseReleased", box.x + box.w / 2, box.y + box.h - 60);
  await shot("whiteboard-editor");
  ctx.check("whiteboard: the drawing comes back after a reload", (await b.eval(`document.querySelector('[data-testid=board-status]').dataset.status`)) === "saved");
  // A slow connection: a new save starts while the last is still on its way.
  // They must queue, not trip the "changed elsewhere" guard.
  await b.send("Network.enable");
  await b.send("Network.emulateNetworkConditions", { offline: false, latency: 2500, downloadThroughput: -1, uploadThroughput: -1 });
  for (let k = 0; k < 2; k++) {
    await key("r");
    await mouse("mousePressed", box.x + 380 + k * 120, box.y + 300);
    await mouse("mouseMoved", box.x + 460 + k * 120, box.y + 380);
    await mouse("mouseReleased", box.x + 460 + k * 120, box.y + 380);
    await sleep(1900); // the first save is in flight when the second change lands
  }
  await b.waitFor(`document.querySelector('[data-testid=board-status]').dataset.status === 'saved'`, 20000);
  await b.send("Network.emulateNetworkConditions", { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  const slow = (await api(`boards?id=eq.${board.id}`))[0];
  ctx.check("whiteboard: saves on a slow connection queue up instead of clashing", (await b.eval(`document.querySelector('[data-testid=board-status]').dataset.status`)) === "saved" && slow.scene.elements.filter((e) => e.type === "rectangle" && !e.isDeleted).length === 3);
  // Offline: a drawing that can't save says so, and goes once back online.
  await b.send("Network.emulateNetworkConditions", { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await key("r");
  await mouse("mousePressed", box.x + 640, box.y + 300);
  await mouse("mouseMoved", box.x + 720, box.y + 380);
  await mouse("mouseReleased", box.x + 720, box.y + 380);
  ctx.check("whiteboard: a drawing that can't save offline says Not saved, with Try again", !!(await b.waitFor(`document.querySelector('[data-testid=board-status]').dataset.status === 'failed' && [...document.querySelectorAll('main button')].some((x) => x.textContent.trim() === 'Try again')`, 10000)));
  await b.send("Network.emulateNetworkConditions", { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await b.waitFor(`document.querySelector('[data-testid=board-status]').dataset.status === 'saved'`, 10000);
  ctx.check("…and saves by itself once back online", (await api(`boards?id=eq.${board.id}`))[0].scene.elements.filter((e) => e.type === "rectangle" && !e.isDeleted).length === 4);
  // Someone else saves: this tab stops instead of overwriting.
  await api(`boards?id=eq.${board.id}`, { method: "PATCH", body: JSON.stringify({ title: "Plans (phone)" }) });
  await key("r");
  await mouse("mousePressed", box.x + 400, box.y + box.h - 200);
  await mouse("mouseMoved", box.x + 500, box.y + box.h - 120);
  await mouse("mouseReleased", box.x + 500, box.y + box.h - 120);
  ctx.check("whiteboard: a change elsewhere stops saving with a notice", !!(await b.waitFor(`document.querySelector('[data-testid=board-status]')?.dataset.status === 'conflict' && document.querySelector('main').innerText.includes('changed in another tab')`, 10000)));

  // Pictures: one on the canvas, one left over from before. Deleting the
  // picture removes both from Drive; deleting the board removes the rest.
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
  const inDrive = async () => (await (await fetch("http://localhost:8787/__control/storage")).json()).map((o) => o.name);
  const putPicture = async (name) => {
    const [row] = await api("files", { method: "POST", body: JSON.stringify({ name, mime: "image/png", size: png.length, status: "ready" }) });
    await fetch(`http://localhost:8787/storage/v1/object/os-files/${row.id}`, { method: "POST", headers: { apikey: "x", Authorization: `Bearer ${await token()}`, "Content-Type": "image/png" }, body: png });
    return row.id;
  };
  const onCanvas = await putPicture("on canvas.png");
  const leftover = await putPicture("leftover.png");
  const kept = await putPicture("kept.png");
  const image = (id, fileId, x) => ({ id, type: "image", fileId, status: "saved", scale: [1, 1], x, y: 100, width: 160, height: 160, angle: 0, strokeColor: "transparent", backgroundColor: "transparent", fillStyle: "solid", strokeWidth: 1, strokeStyle: "solid", roughness: 0, opacity: 100, groupIds: [], frameId: null, roundness: null, seed: 1, version: 1, versionNonce: 1, isDeleted: false, boundElements: null, updated: 1, link: null, locked: false });
  const [pics] = await api("boards", {
    method: "POST",
    body: JSON.stringify({ title: "Pictures", scene: { elements: [image("img1", "f1", 0), image("img2", "f3", 600)], appState: {} }, files: { f1: { drive_id: onCanvas, mime: "image/png" }, f2: { drive_id: leftover, mime: "image/png" }, f3: { drive_id: kept, mime: "image/png" } } }),
  });
  await b.goto(`${ctx.base}/admin/whiteboard/?id=${pics.id}`, 200);
  await b.waitFor(`!!document.querySelector('[data-testid=canvas] canvas.interactive')`, 25000);
  await sleep(1200);
  // The pictures are centred on screen (0–160 and 600–760 across): click the left one's middle.
  const view = await b.eval(`(() => { const r = document.querySelector('[data-testid=canvas] canvas.interactive').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()`);
  await b.eval(`document.querySelector('[data-testid=canvas] .excalidraw')?.focus?.(); true`);
  await key("v");
  await mouse("mousePressed", view.x + view.w / 2 - 300, view.y + view.h / 2);
  await mouse("mouseReleased", view.x + view.w / 2 - 300, view.y + view.h / 2);
  await key("Delete");
  await b.waitFor(`document.querySelector('[data-testid=board-status]').dataset.status === 'saved'`, 10000);
  const afterPic = (await api(`boards?id=eq.${pics.id}`))[0];
  ctx.check("whiteboard: a deleted picture leaves the board's list", JSON.stringify(Object.keys(afterPic.files)) === JSON.stringify(["f3"]) && afterPic.scene.elements.length === 1);
  const eventually = async (fn, ms = 5000) => {
    for (const end = Date.now() + ms; Date.now() < end; await sleep(150)) if (await fn()) return true;
    return false;
  };
  ctx.check(
    "whiteboard: deleted and leftover pictures are removed from Drive",
    await eventually(async () => {
      const s = await inDrive();
      const rows = (await api("files")).map((r) => r.id).filter((id) => [onCanvas, leftover, kept].includes(id));
      return !s.includes(onCanvas) && !s.includes(leftover) && s.includes(kept) && JSON.stringify(rows) === JSON.stringify([kept]);
    }),
  );
  // Deleting the board takes its remaining picture with it.
  await b.goto(`${ctx.base}/admin/whiteboard/`, 200);
  await ready("[data-testid=boards]");
  await b.eval(`document.querySelector('[data-board="Pictures"] button[aria-label="Delete Pictures"]').click()`);
  await b.waitFor(`[...document.querySelectorAll('[data-board="Pictures"] button')].some((x) => x.textContent === 'Delete')`);
  await b.eval(`[...document.querySelectorAll('[data-board="Pictures"] button')].find((x) => x.textContent === 'Delete').click()`);
  await b.waitFor(`!document.querySelector('[data-board="Pictures"]')`);
  ctx.check("whiteboard: deleting a board removes its pictures from Drive", await eventually(async () => !(await inDrive()).includes(kept) && !(await api(`files?id=eq.${kept}`)).length));

  // ── Mind maps ──
  await b.goto(`${ctx.base}/admin/mindmaps/`, 200);
  await ready("main h1");
  await b.eval(`(() => { const el = document.querySelector('input[aria-label="Central idea"]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, 'Trip'); el.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await b.eval(`document.querySelector('form[aria-label="New mind map"]').requestSubmit()`);
  ctx.check("mindmaps: a new map opens on its central idea", !!(await b.waitFor(`location.search.includes('id=') && !!document.querySelector('[data-idea="Trip"]')`, 15000)));
  const mapId = await b.eval(`new URLSearchParams(location.search).get('id')`);
  await b.eval(`document.querySelector('[data-testid=map]').focus(); true`);
  // Tab: child; typing; Enter confirms; Enter again: sibling.
  const typing = await busy(async () => {
    await key("Tab");
    await b.waitFor(`document.activeElement?.getAttribute('aria-label') === 'Idea'`);
    await typeText("Where");
    await key("Tab");
    await b.waitFor(`!!document.querySelector('[data-idea="Where"]') && document.activeElement?.getAttribute('aria-label') === 'Idea'`);
    await typeText("Lisbon");
    await key("Enter");
    await b.waitFor(`!!document.querySelector('[data-idea="Lisbon"]') && document.activeElement?.dataset.testid === 'map'`);
    await key("Enter");
    await b.waitFor(`document.activeElement?.getAttribute('aria-label') === 'Idea'`);
    await typeText("Porto");
    await key("Enter");
  });
  ctx.check(`mindmaps: Tab adds a child, Enter a sibling, typing names them (longest busy ${typing.max}ms)`, !!(await b.waitFor(`['Where','Lisbon','Porto'].every((t) => !!document.querySelector('[data-idea="' + t + '"]'))`)) && typing.max < 200);
  // Arrow keys follow the picture: left from Porto goes to Where.
  await key("ArrowLeft");
  ctx.check("mindmaps: arrow keys move between ideas", !!(await b.waitFor(`document.querySelector('.react-flow__node.selected [data-idea]')?.dataset.idea === 'Where'`)));
  // Typing on a selected idea replaces it.
  await key("P");
  await b.waitFor(`document.activeElement?.getAttribute('aria-label') === 'Idea'`);
  await typeText("ortugal");
  await key("Enter");
  ctx.check("mindmaps: typing on a selected idea renames it", !!(await b.waitFor(`!!document.querySelector('[data-idea="Portugal"]') && !document.querySelector('[data-idea="Where"]')`)));
  // Space collapses and shows how many are hidden.
  await key(" ");
  ctx.check("mindmaps: Space collapses a branch and counts what's inside", !!(await b.waitFor(`!document.querySelector('[data-idea="Lisbon"]') && document.querySelector('[data-idea="Portugal"]').innerText.includes('+2')`)));
  await key(" ");
  await b.waitFor(`!!document.querySelector('[data-idea="Lisbon"]')`);
  // Undo and redo.
  await key("z", 2);
  ctx.check("mindmaps: Ctrl+Z undoes", !!(await b.waitFor(`!!document.querySelector('[data-idea="Portugal"]') && !document.querySelector('[data-idea="Lisbon"]')`)));
  await key("z", 2 | 8);
  await b.waitFor(`!!document.querySelector('[data-idea="Lisbon"]')`);
  // Make task from Lisbon.
  await b.eval(`document.querySelector('[data-idea="Lisbon"]').closest('.react-flow__node').dispatchEvent(new MouseEvent('click', { bubbles: true }))`);
  await b.waitFor(`document.querySelector('.react-flow__node.selected [data-idea]')?.dataset.idea === 'Lisbon'`);
  await b.eval(`[...document.querySelectorAll('[role=toolbar] button')].find((x) => x.textContent.includes('Make task')).click()`);
  await b.waitFor(`document.querySelector('[data-testid=map-note]')?.innerText.includes('to Tasks')`);
  ctx.check("mindmaps: an idea becomes a task", (await api(`tasks?title=eq.Lisbon`)).length === 1 && !!(await b.waitFor(`!!document.querySelector('[data-idea="Lisbon"] [aria-label="Has a task"]')`)));
  await b.waitFor(`document.querySelector('[data-testid=map-status]').dataset.status === 'saved'`, 8000);
  const saved = (await api(`mindmaps?id=eq.${mapId}`))[0];
  const byText = Object.fromEntries(saved.nodes.map((n) => [n.text, n]));
  ctx.check("mindmaps: autosave keeps the tree", byText.Lisbon?.parent === byText.Portugal?.id && byText.Porto?.parent === byText.Portugal?.id && byText.Portugal?.parent === byText.Trip?.id && !!byText.Lisbon?.task_id);

  await shot("mindmap-editor");
  // Slow connection: rename twice, the second while the first save is on its way.
  await b.send("Network.emulateNetworkConditions", { offline: false, latency: 2500, downloadThroughput: -1, uploadThroughput: -1 });
  for (const [from, to] of [["Porto", "Porto city"], ["Porto city", "Porto town"]]) {
    await b.eval(`document.querySelector('[data-idea="${from}"]').closest('.react-flow__node').dispatchEvent(new MouseEvent('click', { bubbles: true }))`);
    await b.waitFor(`document.querySelector('.react-flow__node.selected [data-idea]')?.dataset.idea === ${q(from)}`);
    await key("F2");
    await b.waitFor(`document.activeElement?.getAttribute('aria-label') === 'Idea'`);
    await typeText(to); // replaces the selected text
    await key("Enter");
    await sleep(1200); // past the 800ms autosave delay: that save is now in flight
  }
  await b.waitFor(`document.querySelector('[data-testid=map-status]').dataset.status === 'saved'`, 20000);
  await b.send("Network.emulateNetworkConditions", { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  ctx.check("mindmaps: saves on a slow connection queue up instead of clashing", (await b.eval(`document.querySelector('[data-testid=map-status]').dataset.status`)) === "saved" && (await api(`mindmaps?id=eq.${mapId}`))[0].nodes.some((n) => n.text === "Porto town"));

  // Offline: a rename that can't save says so; leaving the map holds it, and it saves once back online.
  await b.send("Network.emulateNetworkConditions", { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await b.eval(`document.querySelector('[data-idea="Porto town"]').closest('.react-flow__node').dispatchEvent(new MouseEvent('click', { bubbles: true }))`);
  await b.waitFor(`document.querySelector('.react-flow__node.selected [data-idea]')?.dataset.idea === 'Porto town'`);
  await key("F2");
  await b.waitFor(`document.activeElement?.getAttribute('aria-label') === 'Idea'`);
  await typeText("Porto old");
  await key("Enter");
  ctx.check("mindmaps: a change that can't save offline says Not saved, with Try again", !!(await b.waitFor(`document.querySelector('[data-testid=map-status]').dataset.status === 'failed' && [...document.querySelectorAll('main button')].some((x) => x.textContent.trim() === 'Try again')`, 8000)));
  await b.eval(`document.querySelector('a[aria-label="All maps"]').click()`);
  await b.waitFor(`location.pathname === '/admin/mindmaps/' && !location.search`);
  await b.send("Network.emulateNetworkConditions", { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  let held = false;
  for (let i = 0; i < 40 && !held; i++) {
    held = (await api(`mindmaps?id=eq.${mapId}`))[0].nodes.some((n) => n.text === "Porto old");
    if (!held) await sleep(200);
  }
  ctx.check("…and leaving holds it, saving by itself once back online", held);
  await b.goto(`${ctx.base}/admin/mindmaps/?id=${mapId}`, 300);
  await b.waitFor(`!!document.querySelector('[data-idea="Lisbon"]') && !!document.querySelector('[data-idea="Porto old"]')`, 15000);
  await sleep(400);

  // Drag Lisbon onto the central idea: its branch moves there.
  const centre = (t) => b.eval(`(() => { const r = document.querySelector('[data-idea="${t}"]').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
  const from = await centre("Lisbon");
  const to = await centre("Trip");
  await b.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: from.x, y: from.y, button: "none", buttons: 0 });
  await mouse("mousePressed", from.x, from.y);
  for (let i = 1; i <= 15; i++) await mouse("mouseMoved", from.x + ((to.x - from.x) * i) / 15, from.y + ((to.y - from.y) * i) / 15);
  ctx.check("mindmaps: dragging highlights where the idea will land", !!(await b.waitFor(`!!document.querySelector('[data-idea="Trip"]').className.includes('ring-a-ok')`, 3000)));
  await mouse("mouseReleased", to.x, to.y);
  await b.waitFor(`document.querySelector('[data-testid=map-status]').dataset.status === 'saved'`, 8000);
  const moved = (await api(`mindmaps?id=eq.${mapId}`))[0].nodes;
  const lis = moved.find((n) => n.text === "Lisbon");
  ctx.check("mindmaps: dropping an idea on another moves its branch", lis?.parent === moved.find((n) => n.text === "Trip")?.id);
  ctx.check("mindmaps: React Flow raises no warnings", !b.logs.some((l) => String(l.text ?? l).includes("[React Flow]")));

  // A big map: 1500 ideas should open and respond without stalling.
  const nodes = [{ id: "r0", text: "Big", parent: null, order: 0 }];
  for (let i = 0; i < 1499; i++) nodes.push({ id: `n${i}`, text: `Idea number ${i}`, parent: i < 10 ? "r0" : `n${Math.floor(i / 5) - 2}`, order: i });
  const big = (await api("mindmaps", { method: "POST", body: JSON.stringify({ title: "Big", nodes }) }))[0];
  const t0 = Date.now();
  await b.goto(`${ctx.base}/admin/mindmaps/?id=${big.id}`, 100);
  await b.waitFor(`!!document.querySelector('[data-idea="Big"]')`, 20000);
  const opened = Date.now() - t0;
  ctx.check(`mindmaps: a 1500-idea map opens quickly (${opened}ms)`, opened < 6000);
  await sleep(500);
  await shot("mindmap-big");
  await b.eval(`document.querySelector('[data-testid=map]').focus(); true`);
  // Median of three adds, so one garbage-collection pause doesn't decide it.
  const runs = [];
  for (let k = 0; k < 3; k++) {
    runs.push(
      await busy(async () => {
        for (let i = 0; i < 3; i++) {
          await key("ArrowRight");
          await sleep(40);
        }
        await key("Tab");
        await b.waitFor(`document.activeElement?.getAttribute('aria-label') === 'Idea'`);
        await typeText(`New ${k}`);
        await key("Enter");
        await b.waitFor(`document.activeElement?.dataset.testid === 'map'`);
      }),
    );
  }
  const moving = runs.map((r) => r.max).sort((x, y) => x - y)[1];
  ctx.check(`mindmaps: big map stays responsive (median longest busy ${moving}ms of ${runs.map((r) => r.max).join(", ")})`, moving < 250);
  console.log(`  perf: whiteboard draw ${JSON.stringify(drawing)}, map typing ${JSON.stringify(typing)}, big map open ${opened}ms, big map edit ${JSON.stringify(runs)}`);
}
