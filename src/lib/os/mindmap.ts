// Mind maps: a tree of short ideas, stored as one JSON array per map.
// Pure helpers (tested in mindmap.test.ts); the editor is React Flow.

export type MapNode = { id: string; text: string; parent: string | null; order: number; collapsed?: boolean; task_id?: string; note_id?: string };
export type MindMap = { id: string; title: string; nodes: MapNode[]; created_at: string; updated_at: string; archived_at: string | null };
export type Board = { id: string; title: string; scene: { elements: unknown[]; appState: Record<string, unknown> }; files: Record<string, { drive_id: string; mime: string }>; created_at: string; updated_at: string; archived_at: string | null };

export const MAX_NODES = 2000;

const byOrder = (a: MapNode, b: MapNode) => a.order - b.order || a.id.localeCompare(b.id);
export const rootOf = (nodes: MapNode[]) => nodes.find((n) => n.parent === null)!;
export const childrenOf = (nodes: MapNode[], id: string) => nodes.filter((n) => n.parent === id).sort(byOrder);

/** A node and everything under it. */
export function subtree(nodes: MapNode[], id: string, kids = kidsIndex(nodes)): Set<string> {
  const out = new Set([id]);
  const stack = [id];
  while (stack.length) for (const k of kids.get(stack.pop()!) ?? []) if (!out.has(k.id)) {
    out.add(k.id);
    stack.push(k.id);
  }
  return out;
}

/**
 * Makes stored nodes safe to edit: exactly one root, every parent present,
 * no cycles. Anything broken is re-attached under the root, not dropped.
 */
export function repair(nodes: MapNode[], title = "Central idea"): MapNode[] {
  const seen = new Set<string>();
  const list = nodes.filter((n) => n && typeof n.id === "string" && !seen.has(n.id) && seen.add(n.id)).map((n) => ({ ...n, text: String(n.text ?? "").slice(0, 500), order: Number.isFinite(n.order) ? n.order : 0 }));
  let root = list.find((n) => n.parent === null);
  if (!root) {
    root = { id: "root", text: title, parent: null, order: 0 };
    list.unshift(root);
  }
  const ids = new Set(list.map((n) => n.id));
  for (const n of list) if (n !== root && (n.parent === null || !ids.has(n.parent))) n.parent = root.id;
  // Break cycles: walk up from each node; if we come back round, hang it on the root.
  for (const n of list) {
    const path = new Set<string>();
    let cur: MapNode | undefined = n;
    while (cur && cur.parent !== null) {
      if (path.has(cur.id)) {
        n.parent = root.id;
        break;
      }
      path.add(cur.id);
      cur = list.find((x) => x.id === cur!.parent);
    }
  }
  return list;
}

export function addChild(nodes: MapNode[], parentId: string, id: string, text = ""): MapNode[] {
  const kids = childrenOf(nodes, parentId);
  return [...nodes.map((n) => (n.id === parentId && n.collapsed ? { ...n, collapsed: false } : n)), { id, text, parent: parentId, order: (kids.at(-1)?.order ?? -1) + 1 }];
}

/** A new node right after `afterId`, at the same level (a child, for the root). */
export function addSibling(nodes: MapNode[], afterId: string, id: string, text = ""): MapNode[] {
  const after = nodes.find((n) => n.id === afterId);
  if (!after || after.parent === null) return addChild(nodes, afterId, id, text);
  const sibs = childrenOf(nodes, after.parent);
  const at = sibs.findIndex((s) => s.id === afterId) + 1;
  const ordered = [...sibs.slice(0, at), { id, text, parent: after.parent, order: 0 }, ...sibs.slice(at)];
  const order = new Map(ordered.map((n, i) => [n.id, i]));
  return [...nodes.map((n) => (order.has(n.id) ? { ...n, order: order.get(n.id)! } : n)), { id, text, parent: after.parent, order: order.get(id)! }];
}

/** Removes a node and everything under it. The root stays. */
export function remove(nodes: MapNode[], id: string): MapNode[] {
  const node = nodes.find((n) => n.id === id);
  if (!node || node.parent === null) return nodes;
  const gone = subtree(nodes, id);
  return nodes.filter((n) => !gone.has(n.id));
}

/** Moves a node (with its branch) under another, unless that would put it inside itself. */
export function reparent(nodes: MapNode[], id: string, to: string): MapNode[] | null {
  const node = nodes.find((n) => n.id === id);
  if (!node || node.parent === null || node.parent === to || subtree(nodes, id).has(to) || !nodes.some((n) => n.id === to)) return null;
  const last = childrenOf(nodes, to).at(-1)?.order ?? -1;
  return nodes.map((n) => (n.id === id ? { ...n, parent: to, order: last + 1 } : n.id === to && n.collapsed ? { ...n, collapsed: false } : n));
}

/** Moves a node up (-1) or down (1) among its siblings. */
export function shift(nodes: MapNode[], id: string, dir: -1 | 1): MapNode[] {
  const node = nodes.find((n) => n.id === id);
  if (!node?.parent) return nodes;
  const sibs = childrenOf(nodes, node.parent);
  const i = sibs.findIndex((s) => s.id === id);
  const j = i + dir;
  if (j < 0 || j >= sibs.length) return nodes;
  [sibs[i], sibs[j]] = [sibs[j], sibs[i]];
  const order = new Map(sibs.map((n, k) => [n.id, k]));
  return nodes.map((n) => (order.has(n.id) ? { ...n, order: order.get(n.id)! } : n));
}

export const update = (nodes: MapNode[], id: string, patch: Partial<MapNode>) => nodes.map((n) => (n.id === id ? { ...n, ...patch } : n));

/** Children of every node, in order, built once: keeps big maps fast (no rescanning per node). */
export function kidsIndex(nodes: MapNode[]): Map<string, MapNode[]> {
  const out = new Map<string, MapNode[]>();
  for (const n of nodes) if (n.parent !== null) {
    const list = out.get(n.parent);
    if (list) list.push(n);
    else out.set(n.parent, [n]);
  }
  for (const list of out.values()) list.sort(byOrder);
  return out;
}

/** Nodes not hidden inside a collapsed branch. */
export function visible(nodes: MapNode[], kids = kidsIndex(nodes)): MapNode[] {
  const root = nodes.find((n) => n.parent === null);
  if (!root) return [];
  const out: MapNode[] = [];
  const stack = [root];
  while (stack.length) {
    const n = stack.pop()!;
    out.push(n);
    if (!n.collapsed) stack.push(...(kids.get(n.id) ?? []).slice().reverse());
  }
  const keep = new Set(out.map((n) => n.id));
  return nodes.filter((n) => keep.has(n.id));
}

/** How many ideas are under each node (for the "+3" on a collapsed branch). */
export function descendantCounts(nodes: MapNode[], kids = kidsIndex(nodes)): Map<string, number> {
  const out = new Map<string, number>();
  const count = (id: string): number => {
    const c = (kids.get(id) ?? []).reduce((n, k) => n + 1 + count(k.id), 0);
    out.set(id, c);
    return c;
  };
  const root = nodes.find((n) => n.parent === null);
  if (root) count(root.id);
  return out;
}

/** Roughly how wide a node's label is, for spacing columns. */
export const nodeWidth = (text: string) => Math.max(90, Math.min(260, Math.round(text.length * 7.2) + 36));
export const NODE_HEIGHT = 40;

export type Side = "left" | "right";
export type Placed = { x: number; y: number; depth: number; side: Side };

/**
 * A balanced mind map: the central idea in the middle, its branches split
 * between the right and the left (by size, in order), each side a tidy tree
 * with parents centred on their children. Collapsed branches take no room.
 */
export function layout(nodes: MapNode[], gapX = 56, gapY = 14): Map<string, Placed> {
  const kids = kidsIndex(nodes);
  const root = nodes.find((n) => n.parent === null)!;
  const shownKids = (n: MapNode) => (n.collapsed ? [] : (kids.get(n.id) ?? []));
  const leaves = new Map<string, number>();
  const countLeaves = (n: MapNode): number => {
    const k = shownKids(n);
    const c = k.length ? k.reduce((s, x) => s + countLeaves(x), 0) : 1;
    leaves.set(n.id, c);
    return c;
  };
  const total = countLeaves(root) || 1;

  // Branches go right until that side holds about half the leaves; the rest go left.
  const top = shownKids(root);
  const right: MapNode[] = [];
  const left: MapNode[] = [];
  let rightLeaves = 0;
  for (const k of top) {
    if (rightLeaves < total / 2 || top.length === 1) {
      right.push(k);
      rightLeaves += leaves.get(k.id)!;
    } else left.push(k);
  }

  const pos = new Map<string, Placed>();
  const rootW = nodeWidth(root.text);
  pos.set(root.id, { x: 0, y: 0, depth: 0, side: "right" });

  const placeSide = (branches: MapNode[], side: Side) => {
    if (!branches.length) return;
    // Column widths for this side.
    const widths: number[] = [];
    const measure = (n: MapNode, d: number) => {
      widths[d] = Math.max(widths[d] ?? 0, nodeWidth(n.text));
      for (const k of shownKids(n)) measure(k, d + 1);
    };
    for (const b of branches) measure(b, 1);
    const edge: number[] = []; // right side: left edge of each column; left side: right edge
    for (let d = 1; d < widths.length; d++) edge[d] = d === 1 ? (side === "right" ? rootW + gapX : -gapX) : side === "right" ? edge[d - 1] + widths[d - 1] + gapX : edge[d - 1] - widths[d - 1] - gapX;

    const placed: { id: string; y: number; depth: number; x: number }[] = [];
    let next = 0;
    const place = (n: MapNode, d: number): number => {
      const k = shownKids(n);
      let y: number;
      if (!k.length) {
        y = next;
        next += NODE_HEIGHT + gapY;
      } else {
        const ys = k.map((c) => place(c, d + 1));
        y = (ys[0] + ys[ys.length - 1]) / 2;
      }
      placed.push({ id: n.id, y, depth: d, x: side === "right" ? edge[d] : edge[d] - nodeWidth(n.text) });
      return y;
    };
    const ys = branches.map((b) => place(b, 1));
    // Centre this side's branches on the central idea.
    const shift = -(ys[0] + ys[ys.length - 1]) / 2;
    for (const p of placed) pos.set(p.id, { x: p.x, y: p.y + shift, depth: p.depth, side });
  };
  placeSide(right, "right");
  placeSide(left, "left");
  return pos;
}

/**
 * Where the arrow keys go, following the picture: towards the centre is the
 * parent, away from it the first child, up and down between siblings.
 */
export function neighbour(nodes: MapNode[], id: string, key: "ArrowLeft" | "ArrowRight" | "ArrowUp" | "ArrowDown", placed?: Map<string, Placed>): string | null {
  const node = nodes.find((n) => n.id === id);
  if (!node) return null;
  const kids = node.collapsed ? [] : childrenOf(nodes, id);
  if (node.parent === null) {
    if (key !== "ArrowLeft" && key !== "ArrowRight") return null;
    const want: Side = key === "ArrowRight" ? "right" : "left";
    return kids.find((k) => (placed?.get(k.id)?.side ?? "right") === want)?.id ?? null;
  }
  const side = placed?.get(id)?.side ?? "right";
  const outward = side === "right" ? "ArrowRight" : "ArrowLeft";
  const inward = side === "right" ? "ArrowLeft" : "ArrowRight";
  if (key === inward) return node.parent;
  if (key === outward) return kids[0]?.id ?? null;
  const sibs = childrenOf(nodes, node.parent).filter((s) => !placed || placed.get(s.id)?.side === side);
  const i = sibs.findIndex((s) => s.id === id) + (key === "ArrowUp" ? -1 : 1);
  return sibs[i]?.id ?? null;
}

/** The map as a Markdown outline, for turning a branch into a note. */
export function outline(nodes: MapNode[], from = rootOf(nodes).id): string {
  const lines: string[] = [];
  const walk = (id: string, d: number) => {
    for (const c of childrenOf(nodes, id)) {
      lines.push(`${"  ".repeat(d)}- ${c.text || "…"}`);
      walk(c.id, d + 1);
    }
  };
  walk(from, 0);
  return lines.join("\n");
}

/**
 * Which of a board's stored pictures the drawing still uses. `keep` is the
 * board's new picture list, `gone` the Drive files no longer on the canvas, and
 * `missing` the pictures on the canvas that aren't stored yet.
 */
export function boardFiles(elements: readonly { type?: string; isDeleted?: boolean; fileId?: string | null }[], stored: Board["files"]) {
  const used = new Set(elements.flatMap((e) => (e.type === "image" && !e.isDeleted && e.fileId ? [e.fileId] : [])));
  const keep: Board["files"] = {};
  const gone: string[] = [];
  for (const [fileId, f] of Object.entries(stored)) {
    if (used.has(fileId)) keep[fileId] = f;
    else gone.push(f.drive_id);
  }
  // Two entries can share a Drive file (a copied board): never delete one still kept.
  const kept = new Set(Object.values(keep).map((f) => f.drive_id));
  return { keep, gone: [...new Set(gone)].filter((id) => !kept.has(id)), missing: [...used].filter((id) => !stored[id]) };
}

/** What a board stores of Excalidraw's state: the drawing and a few view settings, never the selection or the UI. */
export function sceneToSave(elements: readonly { isDeleted?: boolean }[], appState: Record<string, unknown>) {
  const keep = ["viewBackgroundColor", "gridSize", "gridModeEnabled", "currentItemFontFamily", "currentItemStrokeColor", "currentItemBackgroundColor"];
  return { elements: elements.filter((e) => !e.isDeleted), appState: Object.fromEntries(keep.filter((k) => k in appState).map((k) => [k, appState[k]])) };
}
