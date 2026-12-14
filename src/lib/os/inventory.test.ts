import { describe, expect, it } from "vitest";
import { amount, isLow, lentOut, matches, moveTargets, placePath, placeTree, shoppingList, valueByCurrency, warranties, warrantyLabel, within, type Item, type Place } from "./inventory";

const place = (id: string, name: string, parent_id: string | null = null, sort_order = 0): Place => ({ id, name, parent_id, sort_order, created_at: "", updated_at: "" });
const item = (p: Partial<Item> & { name: string }): Item => ({
  id: p.name,
  place_id: null,
  category: "",
  quantity: 1,
  unit: "",
  min_quantity: null,
  photo_id: null,
  receipt_id: null,
  price: null,
  currency: null,
  bought_on: null,
  warranty_until: null,
  lent_to: null,
  lent_on: null,
  buy_task_id: null,
  notes: "",
  created_at: "",
  updated_at: "",
  archived_at: null,
  ...p,
});
const places = [place("k", "Kitchen"), place("c", "Cupboard", "k"), place("b", "Box", "c"), place("t", "Tin", "b"), place("g", "Garage", null, -1)];

describe("places", () => {
  it("lists rooms and what's inside them in order, with depth", () => {
    expect(placeTree(places).map((x) => `${x.depth}${x.place.name}`)).toEqual(["0Garage", "0Kitchen", "1Cupboard", "2Box", "3Tin"]);
  });
  it("names the full path", () => {
    expect(placePath(places, "b")).toBe("Kitchen › Cupboard › Box");
    expect(placePath(places, null)).toBe("");
  });
  it("finds everything inside a place", () => {
    expect([...within(places, "c")].sort()).toEqual(["b", "c", "t"]);
  });
  it("only offers moves that keep the tree valid", () => {
    // Cupboard holds two more levels, so it can sit only in a room or at the top.
    expect(moveTargets(places, "c").map((p) => p.id)).toEqual(["g", "k"]);
    expect(moveTargets(places, "t").map((p) => p.id)).toEqual(["g", "k", "c", "b"]);
  });
  it("survives a loop rather than hanging", () => {
    const loop = [place("a", "A", "b"), place("b", "B", "a")];
    expect(placeTree(loop)).toEqual([]);
    expect(placePath(loop, "a")).toBe("B › A");
  });
});

describe("stock, warranties, loans, value", () => {
  it("lists low items, emptiest first", () => {
    const items = [item({ name: "Tea", quantity: 1, min_quantity: 2 }), item({ name: "Rice", quantity: 0, min_quantity: 1 }), item({ name: "Salt", quantity: 3, min_quantity: 1 }), item({ name: "Soap", quantity: 2 })];
    expect(shoppingList(items).map((i) => i.name)).toEqual(["Rice", "Tea"]);
    expect(isLow({ quantity: 1, min_quantity: 1 })).toBe(true);
  });
  it("shows warranties ending soon and recently ended", () => {
    const items = [item({ name: "Laptop", warranty_until: "2026-12-20" }), item({ name: "Kettle", warranty_until: "2026-12-01" }), item({ name: "TV", warranty_until: "2027-06-01" }), item({ name: "Old", warranty_until: "2026-01-01" })];
    expect(warranties(items, "2026-12-14").map((w) => [w.item.name, w.days])).toEqual([
      ["Kettle", -13],
      ["Laptop", 6],
    ]);
    expect([warrantyLabel(-1), warrantyLabel(0), warrantyLabel(1), warrantyLabel(6)]).toEqual(["Warranty ended yesterday", "Warranty ends today", "Warranty ends tomorrow", "Warranty ends in 6 days"]);
  });
  it("lists loans, longest away first", () => {
    const items = [item({ name: "Drill", lent_to: "p", lent_on: "2026-12-10" }), item({ name: "Book", lent_to: "p", lent_on: "2026-10-01" }), item({ name: "Tent", lent_to: "p" }), item({ name: "Mine" })];
    expect(lentOut(items, "2026-12-14").map((l) => [l.item.name, l.days])).toEqual([
      ["Book", 74],
      ["Drill", 4],
      ["Tent", null],
    ]);
  });
  it("adds prices per currency in whole cents", () => {
    const v = valueByCurrency([{ price: 0.1, currency: "EUR" }, { price: 0.2, currency: null }, { price: 5, currency: "USD" }, { price: null, currency: "USD" }]);
    expect(v).toEqual([
      { currency: "USD", total: 5 },
      { currency: "EUR", total: 0.3 },
    ]);
  });
  it("searches names, notes and places", () => {
    const tea = item({ name: "Green tea", notes: "from Kyoto" });
    expect(matches(tea, "kyoto green", "Kitchen › Box")).toBe(true);
    expect(matches(tea, "box", "Kitchen › Box")).toBe(true);
    expect(matches(tea, "coffee", "Kitchen")).toBe(false);
  });
  it("writes amounts briefly", () => {
    expect([amount({ quantity: 2, unit: "" }), amount({ quantity: 1.5, unit: "kg" }), amount({ quantity: 0.25, unit: "l" })]).toEqual(["2", "1.5 kg", "0.25 l"]);
  });
});
