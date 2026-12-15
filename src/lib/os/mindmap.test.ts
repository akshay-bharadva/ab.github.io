import { describe, expect, it } from "vitest";
import { addChild, addSibling, boardFiles, childrenOf, descendantCounts, layout, neighbour, outline, remove, reparent, repair, sceneToSave, shift, update, visible, type MapNode } from "./mindmap";

const root: MapNode = { id: "r", text: "Trip", parent: null, order: 0 };
const base = () => {
  let n = [root];
  n = addChild(n, "r", "a", "Where");
  n = addChild(n, "r", "b", "When");
  n = addChild(n, "a", "a1", "Lisbon");
  n = addChild(n, "a", "a2", "Porto");
  return n;
};

describe("editing", () => {
  it("adds children in order and siblings right after", () => {
    const n = addSibling(base(), "a1", "x", "Coimbra");
    expect(childrenOf(n, "a").map((c) => c.text)).toEqual(["Lisbon", "Coimbra", "Porto"]);
    expect(addSibling(n, "r", "y").find((c) => c.id === "y")?.parent).toBe("r");
  });
  it("removes a whole branch but never the root", () => {
    expect(remove(base(), "a").map((x) => x.id)).toEqual(["r", "b"]);
    expect(remove(base(), "r")).toHaveLength(5);
  });
  it("moves a branch, refusing to put it inside itself", () => {
    const moved = reparent(base(), "a", "b")!;
    expect(moved.find((x) => x.id === "a")?.parent).toBe("b");
    expect(reparent(base(), "a", "a1")).toBeNull();
    expect(reparent(base(), "r", "a")).toBeNull();
  });
  it("reorders among siblings", () => {
    expect(childrenOf(shift(base(), "a2", -1), "a").map((c) => c.id)).toEqual(["a2", "a1"]);
    expect(shift(base(), "a1", -1)).toEqual(base());
  });
  it("hides collapsed branches", () => {
    const n = update(base(), "a", { collapsed: true });
    expect(visible(n).map((x) => x.id)).toEqual(["r", "a", "b"]);
    expect(addChild(n, "a", "a3").find((x) => x.id === "a")?.collapsed).toBe(false);
  });
});

describe("repair", () => {
  it("keeps one root and re-attaches orphans and cycles", () => {
    const broken: MapNode[] = [
      { id: "r", text: "R", parent: null, order: 0 },
      { id: "r2", text: "Second root", parent: null, order: 1 },
      { id: "o", text: "Orphan", parent: "missing", order: 0 },
      { id: "c1", text: "C1", parent: "c2", order: 0 },
      { id: "c2", text: "C2", parent: "c1", order: 0 },
      { id: "o", text: "Duplicate", parent: "r", order: 0 },
    ];
    const fixed = repair(broken);
    expect(fixed.filter((n) => n.parent === null).map((n) => n.id)).toEqual(["r"]);
    expect(fixed.find((n) => n.id === "o")?.parent).toBe("r");
    expect(fixed).toHaveLength(5);
    // Every node reaches the root.
    for (const n of fixed) {
      let cur: MapNode | undefined = n;
      for (let i = 0; cur && cur.parent !== null && i < 10; i++) cur = fixed.find((x) => x.id === cur!.parent);
      expect(cur?.id).toBe("r");
    }
  });
  it("makes a root when there is none", () => {
    expect(repair([], "Ideas")).toEqual([{ id: "root", text: "Ideas", parent: null, order: 0 }]);
  });
});

describe("layout", () => {
  it("balances branches on both sides of the central idea", () => {
    const p = layout(base());
    expect(p.get("r")).toMatchObject({ x: 0, y: 0, depth: 0 });
    // "Where" (two leaves) goes right; "When" goes left.
    expect(p.get("a")).toMatchObject({ side: "right", depth: 1 });
    expect(p.get("a")!.x).toBeGreaterThan(0);
    expect(p.get("a1")!.x).toBeGreaterThan(p.get("a")!.x);
    expect(p.get("b")).toMatchObject({ side: "left", depth: 1 });
    expect(p.get("b")!.x + 90).toBeLessThan(0);
    expect(p.get("a")!.y).toBe((p.get("a1")!.y + p.get("a2")!.y) / 2);
    // Each side is centred on the central idea.
    expect(p.get("a")!.y).toBe(0);
    expect(p.get("b")!.y).toBe(0);
  });
  it("keeps a single branch on the right and stacks siblings without overlap", () => {
    const p = layout(addChild(addChild([root], "r", "x", "Only"), "x", "y", "Child"));
    expect([p.get("x")!.side, p.get("y")!.side]).toEqual(["right", "right"]);
    const ys = [...layout(base()).values()].filter((v) => v.depth === 2).map((v) => v.y);
    expect(new Set(ys).size).toBe(ys.length);
  });
  it("leaves collapsed branches out", () => {
    expect(layout(update(base(), "a", { collapsed: true })).has("a1")).toBe(false);
  });
  it("stays fast for a full map", () => {
    let n: MapNode[] = [root];
    for (let i = 0; i < 1999; i++) n = [...n, { id: `n${i}`, text: `Idea ${i}`, parent: i < 8 ? "r" : `n${Math.floor(i / 4) - 2}`, order: i }];
    // Best of several runs, so other work on the machine doesn't make it flaky.
    // The helpers are linear: a quadratic slip would blow well past this.
    let best = Infinity;
    for (let k = 0; k < 8; k++) {
      const t = performance.now();
      layout(n);
      visible(n);
      descendantCounts(n);
      best = Math.min(best, performance.now() - t);
    }
    expect(best).toBeLessThan(40);
    expect(layout(n).size).toBe(2000);
  });
});

describe("navigation and export", () => {
  it("moves with the arrow keys", () => {
    const n = base();
    const p = layout(n);
    expect([neighbour(n, "a1", "ArrowLeft", p), neighbour(n, "a", "ArrowRight", p), neighbour(n, "a1", "ArrowDown", p), neighbour(n, "a1", "ArrowUp", p), neighbour(n, "r", "ArrowDown", p)]).toEqual(["a", "a1", "a2", null, null]);
    // The left side mirrors: right goes back to the centre, left goes outward.
    expect([neighbour(n, "r", "ArrowLeft", p), neighbour(n, "r", "ArrowRight", p), neighbour(n, "b", "ArrowRight", p)]).toEqual(["b", "a", "r"]);
  });
  it("writes an outline", () => {
    expect(outline(base())).toBe("- Where\n  - Lisbon\n  - Porto\n- When");
    expect(outline(base(), "a")).toBe("- Lisbon\n- Porto");
  });
  it("saves the drawing, not the selection", () => {
    const s = sceneToSave([{ isDeleted: false }, { isDeleted: true }], { viewBackgroundColor: "#fff", selectedElementIds: { x: true }, zoom: 2 });
    expect(s).toEqual({ elements: [{ isDeleted: false }], appState: { viewBackgroundColor: "#fff" } });
  });
  it("keeps only the pictures still on the board", () => {
    const stored = { a: { drive_id: "d1", mime: "image/png" }, b: { drive_id: "d2", mime: "image/png" }, c: { drive_id: "d3", mime: "image/png" } };
    const els = [
      { type: "image", fileId: "a" },
      { type: "image", fileId: "a" }, // a copy of the same picture
      { type: "image", fileId: "b", isDeleted: true },
      { type: "image", fileId: "new" },
      { type: "rectangle" },
    ];
    expect(boardFiles(els, stored)).toEqual({ keep: { a: stored.a }, gone: ["d2", "d3"], missing: ["new"] });
  });
  it("never deletes a Drive file another kept picture uses", () => {
    const stored = { a: { drive_id: "d1", mime: "image/png" }, b: { drive_id: "d1", mime: "image/png" } };
    expect(boardFiles([{ type: "image", fileId: "a" }], stored).gone).toEqual([]);
    expect(boardFiles([], stored).gone).toEqual(["d1"]);
  });
});
