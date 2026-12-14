// Inventory: what you own, where it is, what's running low, whose it is
// for now (lent), and when warranties end. Pure functions; the screen is
// os/inventory.tsx.
import { daysBetween } from "./memories";

export type Place = { id: string; name: string; parent_id: string | null; sort_order: number; created_at: string; updated_at: string };
export type Item = {
  id: string;
  name: string;
  place_id: string | null;
  category: string;
  quantity: number;
  unit: string;
  min_quantity: number | null;
  photo_id: string | null;
  receipt_id: string | null;
  price: number | null;
  currency: string | null;
  bought_on: string | null;
  warranty_until: string | null;
  lent_to: string | null;
  lent_on: string | null;
  buy_task_id: string | null;
  notes: string;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
};

export const MAX_DEPTH = 4;

/** Places in tree order with their depth (0 = a room), for lists and pickers. */
export function placeTree(places: Place[]): { place: Place; depth: number }[] {
  const kids = new Map<string | null, Place[]>();
  const ids = new Set(places.map((p) => p.id));
  for (const p of places) {
    const parent = p.parent_id && ids.has(p.parent_id) ? p.parent_id : null;
    kids.set(parent, [...(kids.get(parent) ?? []), p]);
  }
  const sort = (xs: Place[]) => [...xs].sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name));
  const out: { place: Place; depth: number }[] = [];
  const seen = new Set<string>();
  const walk = (parent: string | null, depth: number) => {
    for (const p of sort(kids.get(parent) ?? [])) {
      if (seen.has(p.id)) continue; // a loop can't happen in the database, but never hang on one
      seen.add(p.id);
      out.push({ place: p, depth });
      walk(p.id, depth + 1);
    }
  };
  walk(null, 0);
  return out;
}

/** "Kitchen › Cupboard › Box". */
export function placePath(places: Place[], id: string | null, sep = " › "): string {
  if (!id) return "";
  const byId = new Map(places.map((p) => [p.id, p]));
  const names: string[] = [];
  const seen = new Set<string>();
  for (let cur = byId.get(id); cur && !seen.has(cur.id); cur = cur.parent_id ? byId.get(cur.parent_id) : undefined) {
    seen.add(cur.id);
    names.unshift(cur.name);
  }
  return names.join(sep);
}

/** A place and every place inside it. */
export function within(places: Place[], id: string): Set<string> {
  const out = new Set([id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const p of places) if (p.parent_id && out.has(p.parent_id) && !out.has(p.id)) {
      out.add(p.id);
      grew = true;
    }
  }
  return out;
}

/** How deep a place is (a room is 1). */
export function depthOf(places: Place[], id: string): number {
  return placePath(places, id, "\u0000").split("\u0000").length;
}

/** Places a place could move into: not itself, nothing inside it, and not so deep the result passes four levels. */
export function moveTargets(places: Place[], id: string): Place[] {
  const inside = within(places, id);
  const height = Math.max(...[...inside].map((x) => depthOf(places, x))) - depthOf(places, id) + 1;
  return placeTree(places)
    .map((x) => x.place)
    .filter((p) => !inside.has(p.id) && depthOf(places, p.id) + height <= MAX_DEPTH);
}

export const isLow = (i: Pick<Item, "quantity" | "min_quantity">) => i.min_quantity !== null && Number(i.quantity) <= Number(i.min_quantity);

/** What to buy: low items, most urgent first (out of stock, then furthest under the minimum). */
export function shoppingList<T extends Pick<Item, "quantity" | "min_quantity" | "name">>(items: T[]): T[] {
  return items.filter(isLow).sort((a, b) => Number(a.quantity) - Number(a.min_quantity) - (Number(b.quantity) - Number(b.min_quantity)) || a.name.localeCompare(b.name));
}

export type Warranty = { item: Item; days: number };
/** Warranties ending within `days` (and those ended in the last 30, so they don't vanish unseen). */
export function warranties(items: Item[], today: string, days = 60): Warranty[] {
  return items
    .filter((i) => i.warranty_until)
    .map((i) => ({ item: i, days: daysBetween(today, i.warranty_until!) }))
    .filter((w) => w.days <= days && w.days >= -30)
    .sort((a, b) => a.days - b.days);
}

export function warrantyLabel(days: number): string {
  if (days < 0) return days === -1 ? "Warranty ended yesterday" : `Warranty ended ${-days} days ago`;
  if (days === 0) return "Warranty ends today";
  if (days === 1) return "Warranty ends tomorrow";
  return `Warranty ends in ${days} days`;
}

/** Things lent out, longest away first. */
export function lentOut(items: Item[], today: string): { item: Item; days: number | null }[] {
  return items
    .filter((i) => i.lent_to)
    .map((i) => ({ item: i, days: i.lent_on ? daysBetween(i.lent_on, today) : null }))
    .sort((a, b) => (b.days ?? -1) - (a.days ?? -1));
}

/** What it all cost, per currency, added in whole cents. */
export function valueByCurrency(items: Pick<Item, "price" | "currency">[], fallback = "EUR"): { currency: string; total: number }[] {
  const cents = new Map<string, number>();
  for (const i of items) {
    if (i.price === null || i.price === undefined) continue;
    const c = i.currency ?? fallback;
    cents.set(c, (cents.get(c) ?? 0) + Math.round(Number(i.price) * 100));
  }
  return [...cents].map(([currency, c]) => ({ currency, total: c / 100 })).sort((a, b) => b.total - a.total);
}

/** Search across name, category, notes and where it is. */
export function matches(item: Item, query: string, path: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = `${item.name} ${item.category} ${item.notes} ${path}`.toLowerCase();
  return words.every((w) => hay.includes(w));
}

/** "2", "1.5 kg", "3 packs". */
export function amount(i: Pick<Item, "quantity" | "unit">): string {
  const q = Number(i.quantity);
  const n = Number.isInteger(q) ? String(q) : q.toFixed(2).replace(/0$/, "");
  return i.unit ? `${n} ${i.unit}` : n;
}
