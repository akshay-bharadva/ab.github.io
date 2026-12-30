"use client";

import { ArrowRightLeft, Box, Camera, ChevronRight, FileText, Minus, Package, Plus, Search, ShieldAlert, ShoppingCart, Trash2, Undo2 } from "lucide-react";
import { Fragment, useEffect, useMemo, useState } from "react";
import { deleteRow, insertRow, listAll, listRows, OsSetupError, updateRow, type Project } from "@/lib/os/db";
import { addTask } from "@/lib/os/task-automation";
import { useRuleNotice } from "./rule-notice";
import { fileUrl, fileUrls, prepare, topFolder, upload } from "@/lib/os/drive-store";
import { amount, isLow, lentOut, MAX_DEPTH, matches, moveTargets, placePath, placeTree, shoppingList, valueByCurrency, warranties, warrantyLabel, type Item, type Place } from "@/lib/os/inventory";
import { formatDay } from "@/lib/os/memories";
import { dayKey } from "@/lib/os/mind";
import type { Person } from "@/lib/os/people";
import { Shell } from "../admin-shell";
import { Badge, Button, Card, cx, Drawer, DrawerHead, EmptyState, Field, focusField, IconButton, Input, PageHead, Select, Skeleton, Textarea, useSaveStatus } from "../admin-ui";
import { GateNotice } from "../screens";
import { useAdminGate } from "../use-admin-gate";
import { OsProblem } from "./shared";

const NO_PLACE = "none";
const money = (n: number, currency: string) => {
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency }).format(n);
  } catch {
    return `${n.toFixed(2)} ${currency}`;
  }
};
/** People are optional here: without that module, "lent to" is simply hidden. */
const optional = <T,>(p: Promise<T[]>) => p.catch((e) => (e instanceof OsSetupError ? [] : Promise.reject(e)));

export function InventoryScreen() {
  const { screen, error: gateError } = useAdminGate(["ready"]);
  const notice = useRuleNotice();
  const [places, setPlaces] = useState<Place[]>([]);
  const [items, setItems] = useState<Item[] | null>(null);
  const [people, setPeople] = useState<Person[]>([]);
  const [error, setError] = useState<unknown>(null);
  const [today] = useState(() => dayKey(new Date()));
  const [query, setQuery] = useState("");
  const [where, setWhere] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const saving = useSaveStatus(openId ?? undefined);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});

  useEffect(() => {
    if (screen !== "ready") return;
    let live = true;
    Promise.all([listRows("places"), listAll("items"), optional(listAll("people"))]).then(
      ([p, i, ppl]) => {
        if (!live) return;
        setPlaces(p);
        setItems(i);
        setPeople(ppl);
      },
      (e) => live && setError(e),
    );
    return () => {
      live = false;
    };
  }, [screen]);

  // Photo thumbnails, fetched for photos not seen yet.
  const photoKey = (items ?? []).map((i) => i.photo_id).filter((x): x is string => !!x && !thumbs[x]).join(",");
  useEffect(() => {
    if (!photoKey) return;
    let live = true;
    fileUrls(photoKey.split(",")).then((u) => live && setThumbs((t) => ({ ...t, ...u })), () => {});
    return () => {
      live = false;
    };
  }, [photoKey]);

  const tree = useMemo(() => placeTree(places), [places]);
  const paths = useMemo(() => new Map(places.map((p) => [p.id, placePath(places, p.id)])), [places]);
  const shopping = useMemo(() => shoppingList(items ?? []), [items]);
  const soon = useMemo(() => warranties(items ?? [], today), [items, today]);
  const lent = useMemo(() => lentOut(items ?? [], today), [items, today]);
  const value = useMemo(() => valueByCurrency(items ?? []), [items]);
  const personName = (id: string | null) => people.find((p) => p.id === id)?.name ?? "someone";

  const shown = useMemo(() => {
    const inPlace = (i: Item) => {
      if (!where) return true;
      if (where === NO_PLACE) return !i.place_id;
      // A place shows what's in the places inside it too.
      return !!i.place_id && (i.place_id === where || (paths.get(i.place_id) ?? "").startsWith(`${paths.get(where)} › `));
    };
    return (items ?? []).filter((i) => inPlace(i) && matches(i, query, i.place_id ? (paths.get(i.place_id) ?? "") : ""));
  }, [items, where, query, paths]);

  // Grouped by place, in the order places are listed; "No place" last.
  const groups = useMemo(() => {
    const order = new Map(tree.map((t, n) => [t.place.id, n]));
    const by = new Map<string, Item[]>();
    for (const i of shown) {
      const k = i.place_id && order.has(i.place_id) ? i.place_id : NO_PLACE;
      by.set(k, [...(by.get(k) ?? []), i]);
    }
    return [...by]
      .sort(([a], [b]) => (order.get(a) ?? 1e9) - (order.get(b) ?? 1e9))
      .map(([k, list]) => ({ key: k, label: k === NO_PLACE ? "No place" : (paths.get(k) ?? ""), list: list.sort((a, b) => a.name.localeCompare(b.name)) }));
  }, [shown, tree, paths]);

  if (screen !== "ready") return <GateNotice screen={screen} error={gateError} />;

  const patch = async (id: string, change: Partial<Item>) => {
    const before = items?.find((i) => i.id === id);
    setItems((xs) => xs?.map((i) => (i.id === id ? { ...i, ...change } : i)) ?? null);
    try {
      const row = (await updateRow("items", id, change)) as Item;
      setItems((xs) => xs?.map((i) => (i.id === id ? row : i)) ?? null);
      return true;
    } catch (e) {
      if (before) setItems((xs) => xs?.map((i) => (i.id === id ? before : i)) ?? null);
      setError(e);
      return false;
    }
  };

  // One bar finds and adds: typing filters the list; Enter adds what was typed,
  // into the place being shown (if it's a place), and opens it.
  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = query.trim();
    if (!name) return;
    try {
      const row = (await insertRow("items", { name: name.slice(0, 200), place_id: where && where !== NO_PLACE ? where : null })) as Item;
      setItems((xs) => [...(xs ?? []), row]);
      setQuery("");
      setOpenId(row.id);
    } catch (err) {
      setError(err);
    }
  };

  /** Puts "Buy …" in the Shopping project in Tasks (made on first use). */
  const toTasks = async (list: Item[]) => {
    try {
      const projects = (await listAll("projects")) as Project[];
      const shop = projects.find((p) => p.name.toLowerCase() === "shopping") ?? ((await insertRow("projects", { name: "Shopping", color: "green" })) as Project);
      for (const i of list) {
        if (i.buy_task_id) continue;
        const need = i.min_quantity !== null ? Math.max(1, Number(i.min_quantity) - Number(i.quantity) + 1) : 1;
        const { task, ran } = await addTask({ title: `Buy ${i.name}${need > 1 || i.unit ? ` (${amount({ quantity: need, unit: i.unit })})` : ""}`.slice(0, 300), project_id: shop.id, tags: ["shopping"] });
        notice(ran);
        await patch(i.id, { buy_task_id: task.id });
      }
    } catch (e) {
      setError(e);
    }
  };

  const loaded = items !== null;
  return (
    <Shell title="Inventory" crumbs={[{ label: "Life" }]}>
      <PageHead title="Inventory" lede="What you own and where it is. Set a minimum to get a shopping list, keep receipts and warranty dates, and remember what you lent and to whom." />
      <OsProblem error={error} />

      {!loaded ? (
        !error && <Skeleton className="h-60" />
      ) : (
        <>
          {(shopping.length > 0 || soon.length > 0 || lent.length > 0) && (
            <div className="mb-5 grid gap-3 lg:grid-cols-3">
              {shopping.length > 0 && (
                <Card
                  title={
                    <span id="shopping" className="flex items-center gap-1.5">
                      <ShoppingCart className="size-3.5" /> Low on stock
                    </span>
                  }
                  actions={
                    shopping.some((i) => !i.buy_task_id) && (
                      <Button size="sm" variant="secondary" onClick={() => toTasks(shopping)}>
                        Add all to Tasks
                      </Button>
                    )
                  }
                >
                  <ul className="space-y-1.5 text-[13px]" data-testid="shopping">
                    {shopping.map((i) => (
                      <li key={i.id} className="flex items-center gap-2">
                        <button type="button" className="min-w-0 flex-1 truncate text-left hover:text-a-accent" onClick={() => setOpenId(i.id)}>
                          {i.name}
                        </button>
                        <span className="text-[12px] text-a-muted tabular-nums">
                          {amount(i)} of {amount({ quantity: i.min_quantity!, unit: i.unit })}
                        </span>
                        {i.buy_task_id ? (
                          <Badge tone="ok">In Tasks</Badge>
                        ) : (
                          <Button size="sm" variant="ghost" onClick={() => toTasks([i])}>
                            To Tasks
                          </Button>
                        )}
                      </li>
                    ))}
                  </ul>
                </Card>
              )}
              {soon.length > 0 && (
                <Card
                  title={
                    <span id="soon" className="flex items-center gap-1.5">
                      <ShieldAlert className="size-3.5" /> Warranties
                    </span>
                  }
                >
                  <ul className="space-y-1.5 text-[13px]" data-testid="warranties">
                    {soon.map((w) => (
                      <li key={w.item.id} className="flex items-center gap-2">
                        <button type="button" className="min-w-0 flex-1 truncate text-left hover:text-a-accent" onClick={() => setOpenId(w.item.id)}>
                          {w.item.name}
                        </button>
                        <Badge tone={w.days < 0 ? "neutral" : w.days <= 14 ? "warn" : "accent"}>{warrantyLabel(w.days)}</Badge>
                      </li>
                    ))}
                  </ul>
                </Card>
              )}
              {lent.length > 0 && (
                <Card
                  title={
                    <span className="flex items-center gap-1.5">
                      <ArrowRightLeft className="size-3.5" /> Lent out
                    </span>
                  }
                >
                  <ul className="space-y-1.5 text-[13px]" data-testid="lent">
                    {lent.map(({ item, days }) => (
                      <li key={item.id} className="flex items-center gap-2">
                        <button type="button" className="min-w-0 flex-1 truncate text-left hover:text-a-accent" onClick={() => setOpenId(item.id)}>
                          {item.name}
                        </button>
                        <span className="text-[12px] text-a-muted">
                          {personName(item.lent_to)}
                          {days !== null && ` · ${days === 0 ? "today" : `${days} day${days === 1 ? "" : "s"}`}`}
                        </span>
                      </li>
                    ))}
                  </ul>
                </Card>
              )}
            </div>
          )}

          <div className="grid gap-5 lg:grid-cols-[1fr_18rem]">
            <div className="min-w-0">
              <form onSubmit={add} aria-label="Find or add an item" className="mb-3 flex flex-wrap items-center gap-2">
                <div className="relative min-w-48 max-w-sm flex-1">
                  <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-a-faint" />
                  <Input aria-label="Find or add an item" placeholder="Find or add, e.g. Drill" value={query} maxLength={200} onChange={(e) => setQuery(e.target.value)} className="pl-8" />
                </div>
                <Select aria-label="Place" title="Shows what's in this place; new things go here too" value={where} onChange={(e) => setWhere(e.target.value)} className="max-w-[14rem]">
                  <option value="">Everywhere</option>
                  {tree.map(({ place, depth }) => (
                    <option key={place.id} value={place.id}>
                      {"  ".repeat(depth)}
                      {place.name}
                    </option>
                  ))}
                  <option value={NO_PLACE}>No place</option>
                </Select>
                <Button type="submit" variant="secondary" icon={<Plus className="size-3.5" />} disabled={!query.trim()} reason="Type what the thing is first">
                  {query.trim() ? `Add “${query.trim().length > 24 ? query.trim().slice(0, 24) + "…" : query.trim()}”` : "Add"}
                </Button>
                <span className="ml-auto text-[12px] text-a-muted tabular-nums" data-testid="inventory-total">
                  {items.length} item{items.length === 1 ? "" : "s"}
                  {value.length > 0 && ` · paid ${value.map((v) => money(v.total, v.currency)).join(" + ")}`}
                </span>
              </form>

              {items.length === 0 && !query.trim() ? (
                <EmptyState icon={<Package className="size-5" />} title="Nothing here yet" action={<Button size="sm" variant="secondary" onClick={() => focusField('input[aria-label="Find or add an item"]')}>Add the first thing</Button>}>
                  Start with things you look for, lend, or run out of: tools, chargers, spare bulbs, coffee.
                </EmptyState>
              ) : shown.length === 0 ? (
                <p className="py-8 text-center text-[13px] text-a-muted" data-testid="no-match">
                  {query.trim() ? <>Nothing called “{query.trim()}” yet. Press Enter to add it, or </> : <>Nothing here. </>}
                  <button type="button" className="font-medium text-a-text underline underline-offset-2" onClick={() => { setQuery(""); setWhere(""); }}>
                    show everything
                  </button>
                  .
                </p>
              ) : (
                <div className="space-y-4" data-testid="items">
                  {groups.map((g) => (
                    <section key={g.key}>
                      {/* A place's own name, so not set in small caps. */}
                      <h2 className="mb-1.5 flex items-center gap-1.5 text-[13px] font-semibold text-a-muted">
                        <Box className="size-3.5" /> {g.label}
                      </h2>
                      <ul className="divide-y divide-a-line a-card">
                        {g.list.map((i) => (
                          <Fragment key={i.id}>
                            <li className="flex items-center gap-3 px-3 py-2" data-item={i.name}>
                              <button type="button" onClick={() => setOpenId(openId === i.id ? null : i.id)} className="flex min-w-0 flex-1 items-center gap-3 text-left" aria-expanded={openId === i.id}>
                                {i.photo_id && thumbs[i.photo_id] ? (
                                  // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL from private storage
                                  <img src={thumbs[i.photo_id]} alt="" className="size-9 shrink-0 rounded-md object-cover" />
                                ) : (
                                  <span className="grid size-9 shrink-0 place-items-center rounded-md bg-a-sunken text-a-faint">
                                    <Package className="size-4" />
                                  </span>
                                )}
                                <span className="min-w-0 flex-1">
                                  <span className="block truncate text-[13.5px] font-medium">{i.name}</span>
                                  <span className="flex flex-wrap gap-1.5 text-[12px] text-a-muted">
                                    {i.category && <span>{i.category}</span>}
                                    {isLow(i) && <Badge tone="warn">Low</Badge>}
                                    {i.lent_to && <Badge tone="accent">Lent to {personName(i.lent_to)}</Badge>}
                                  </span>
                                </span>
                                <ChevronRight className="size-4 shrink-0 text-a-faint" />
                              </button>
                              <div className="flex shrink-0 items-center gap-0.5">
                                <IconButton label={`One fewer ${i.name}`} onClick={() => patch(i.id, { quantity: Math.max(0, Number(i.quantity) - 1) })} disabled={Number(i.quantity) <= 0}>
                                  <Minus className="size-3.5" />
                                </IconButton>
                                <span className="min-w-12 text-center text-[13px] tabular-nums" data-testid="qty">
                                  {amount(i)}
                                </span>
                                <IconButton label={`One more ${i.name}`} onClick={() => patch(i.id, { quantity: Number(i.quantity) + 1 })}>
                                  <Plus className="size-3.5" />
                                </IconButton>
                              </div>
                            </li>
                            {openId === i.id && (
                              <li className="contents">
                                <Drawer label={`${i.name} details`} onClose={() => setOpenId(null)} status={saving.status} onRetry={saving.retry}>
                                <DrawerHead title={i.name} onClose={() => setOpenId(null)} />
                                <div className="p-4">
                                <ItemEditor
                                  key={i.id}
                                  item={i}
                                  places={places}
                                  people={people}
                                  today={today}
                                  thumb={i.photo_id ? thumbs[i.photo_id] : undefined}
                                  onPatch={(c) => saving.track(() => patch(i.id, c))}
                                  onError={setError}
                                  onDelete={async () => {
                                    try {
                                      await deleteRow("items", i.id);
                                      setItems((xs) => xs?.filter((x) => x.id !== i.id) ?? null);
                                      setOpenId(null);
                                    } catch (e) {
                                      setError(e);
                                    }
                                  }}
                                />
                                </div>
                                </Drawer>
                              </li>
                            )}
                          </Fragment>
                        ))}
                      </ul>
                    </section>
                  ))}
                </div>
              )}
            </div>

            <Places places={places} items={items} onChange={setPlaces} onItems={setItems} onError={setError} />
          </div>
        </>
      )}
    </Shell>
  );
}

function ItemEditor({ item, places, people, today, thumb, onPatch, onError, onDelete }: { item: Item; places: Place[]; people: Person[]; today: string; thumb?: string; onPatch: (c: Partial<Item>) => void; onError: (e: unknown) => void; onDelete: () => void }) {
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState<"photo" | "receipt" | null>(null);
  const id = (k: string) => `item-${item.id}-${k}`;
  const text = (k: "name" | "category" | "unit" | "notes", max: number) => ({
    id: id(k),
    defaultValue: item[k],
    maxLength: max,
    onBlur: (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      const v = e.currentTarget.value.trim();
      if (v !== item[k] && (k !== "name" || v)) onPatch({ [k]: v });
    },
  });
  const num = (k: "quantity" | "min_quantity" | "price") => ({
    id: id(k),
    type: "number",
    inputMode: "decimal" as const,
    min: 0,
    step: "any",
    defaultValue: item[k] ?? "",
    onBlur: (e: React.FocusEvent<HTMLInputElement>) => {
      const raw = e.currentTarget.value.trim();
      const v = raw === "" ? null : Math.max(0, Math.round(Number(raw) * 100) / 100);
      if (v !== null && Number.isNaN(v)) return;
      if (k === "quantity" && v === null) return;
      if (v !== (item[k] === null ? null : Number(item[k]))) onPatch({ [k]: v });
    },
  });

  const attach = async (kind: "photo" | "receipt", file: File | undefined) => {
    if (!file) return;
    setBusy(kind);
    try {
      const image = file.type.startsWith("image/");
      const stored = await upload(await prepare(file, image), await topFolder("Inventory"), `${item.name.slice(0, 60)} ${kind}${file.name.match(/\.[^.]+$/)?.[0] ?? ""}`.replace(/[/\\]/g, "-"));
      onPatch(kind === "photo" ? { photo_id: stored.id } : { receipt_id: stored.id });
    } catch (e) {
      onError(e);
    } finally {
      setBusy(null);
    }
  };
  const openReceipt = async () => {
    try {
      window.open(await fileUrl({ id: item.receipt_id!, name: "receipt" }), "_blank", "noopener,noreferrer");
    } catch (e) {
      onError(e);
    }
  };

  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" data-testid="item-editor">
      <Field id={id("name")} label="Name">
        <Input {...text("name", 200)} />
      </Field>
      <Field id={id("place")} label="Where">
        <Select id={id("place")} value={item.place_id ?? ""} onChange={(e) => onPatch({ place_id: e.target.value || null })}>
          <option value="">No place</option>
          {placeTree(places).map(({ place, depth }) => (
            <option key={place.id} value={place.id}>
              {"  ".repeat(depth)}
              {place.name}
            </option>
          ))}
        </Select>
      </Field>
      <Field id={id("category")} label="Category" hint="Tools, Kitchen, Electronics…">
        <Input {...text("category", 60)} />
      </Field>
      <div className="grid grid-cols-2 gap-2">
        <Field id={id("quantity")} label="How many">
          <Input {...num("quantity")} />
        </Field>
        <Field id={id("unit")} label="Unit">
          <Input {...text("unit", 20)} placeholder="packs, kg" />
        </Field>
      </div>
      <Field id={id("min_quantity")} label="Low at" hint="On the shopping list at or below this. Empty: not tracked.">
        <Input {...num("min_quantity")} />
      </Field>
      <div className="grid grid-cols-[1fr_5.5rem] gap-2">
        <Field id={id("price")} label="Price paid">
          <Input {...num("price")} />
        </Field>
        <Field id={id("currency")} label="Currency">
          <Input
            id={id("currency")}
            defaultValue={item.currency ?? ""}
            maxLength={3}
            placeholder="EUR"
            className="uppercase"
            onBlur={(e) => {
              const v = e.currentTarget.value.trim().toUpperCase();
              if (v === (item.currency ?? "")) return;
              if (v && !/^[A-Z]{3}$/.test(v)) return onError(new Error("Use a three-letter currency code, like EUR or USD."));
              onPatch({ currency: v || null });
            }}
          />
        </Field>
      </div>
      <Field id={id("bought_on")} label="Bought on">
        <Input id={id("bought_on")} type="date" max={today} defaultValue={item.bought_on ?? ""} onBlur={(e) => e.currentTarget.value !== (item.bought_on ?? "") && onPatch({ bought_on: e.currentTarget.value || null })} />
      </Field>
      <Field id={id("warranty_until")} label="Warranty until" hint={item.warranty_until ? warrantyLabel(Math.round((Date.parse(item.warranty_until) - Date.parse(today)) / 864e5)) : undefined}>
        <Input
          id={id("warranty_until")}
          type="date"
          min={item.bought_on ?? undefined}
          defaultValue={item.warranty_until ?? ""}
          onBlur={(e) => {
            const v = e.currentTarget.value;
            if (v === (item.warranty_until ?? "")) return;
            if (v && item.bought_on && v < item.bought_on) return onError(new Error("The warranty can’t end before you bought it."));
            onPatch({ warranty_until: v || null });
          }}
        />
      </Field>
      {people.length > 0 && (
        <Field id={id("lent")} label="Lent to" hint={item.lent_to && item.lent_on ? `Since ${formatDay(item.lent_on, today)}` : undefined}>
          <div className="flex gap-2">
            <Select id={id("lent")} value={item.lent_to ?? ""} onChange={(e) => onPatch(e.target.value ? { lent_to: e.target.value, lent_on: item.lent_on ?? today } : { lent_to: null, lent_on: null })}>
              <option value="">Not lent</option>
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
            {item.lent_to && (
              <Button size="sm" variant="secondary" icon={<Undo2 className="size-3.5" />} onClick={() => onPatch({ lent_to: null, lent_on: null })}>
                Returned
              </Button>
            )}
          </div>
        </Field>
      )}
      <Field id={id("notes")} label="Notes">
        <Textarea {...text("notes", 5000)} rows={2} />
      </Field>
      <div className="flex flex-wrap items-end gap-2 sm:col-span-2 lg:col-span-3">
        {thumb && (
          // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL from private storage
          <img src={thumb} alt={`Photo of ${item.name}`} className="h-20 w-20 rounded-lg object-cover" />
        )}
        <label className={cx("inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-a-line px-3 text-[12.5px] hover:bg-a-hover pointer-coarse:h-10", busy && "pointer-events-none opacity-60")}>
          <Camera className="size-3.5" />
          {busy === "photo" ? "Uploading…" : item.photo_id ? "Change photo" : "Add photo"}
          <input type="file" accept="image/*" className="sr-only" aria-label="Photo" onChange={(e) => attach("photo", e.target.files?.[0])} />
        </label>
        <label className={cx("inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-a-line px-3 text-[12.5px] hover:bg-a-hover pointer-coarse:h-10", busy && "pointer-events-none opacity-60")}>
          <FileText className="size-3.5" />
          {busy === "receipt" ? "Uploading…" : item.receipt_id ? "Replace receipt" : "Add receipt"}
          <input type="file" accept="image/*,application/pdf" className="sr-only" aria-label="Receipt" onChange={(e) => attach("receipt", e.target.files?.[0])} />
        </label>
        {item.receipt_id && (
          <Button size="sm" variant="ghost" onClick={openReceipt}>
            Open receipt
          </Button>
        )}
        <span className="ml-auto" />
        {confirm ? (
          <span className="flex flex-wrap items-center gap-2 text-[12px]">
            Delete {item.name}? Its photo and receipt stay in Drive.
            <Button size="sm" variant="danger" onClick={onDelete}>
              Delete
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setConfirm(false)}>
              Keep
            </Button>
          </span>
        ) : (
          <Button size="sm" variant="ghost" icon={<Trash2 className="size-3.5" />} onClick={() => setConfirm(true)}>
            Delete
          </Button>
        )}
      </div>
    </div>
  );
}

function Places({ places, items, onChange, onItems, onError }: { places: Place[]; items: Item[]; onChange: (p: Place[]) => void; onItems: (f: (xs: Item[] | null) => Item[] | null) => void; onError: (e: unknown) => void }) {
  const [name, setName] = useState("");
  const [inside, setInside] = useState<string | null>(null);
  const [childName, setChildName] = useState("");
  const [confirm, setConfirm] = useState<string | null>(null);
  const tree = placeTree(places);
  const count = (id: string) => items.filter((i) => i.place_id === id).length;

  const create = async (n: string, parent: string | null) => {
    if (!n.trim()) return;
    try {
      const row = (await insertRow("places", { name: n.trim().slice(0, 80), parent_id: parent })) as Place;
      onChange([...places, row]);
    } catch (e) {
      onError(e);
    }
  };
  const rename = async (p: Place, n: string) => {
    if (!n || n === p.name) return;
    try {
      const row = (await updateRow("places", p.id, { name: n.slice(0, 80) })) as Place;
      onChange(places.map((x) => (x.id === p.id ? row : x)));
    } catch (e) {
      onError(e);
    }
  };
  const move = async (p: Place, parent: string | null) => {
    try {
      const row = (await updateRow("places", p.id, { parent_id: parent })) as Place;
      onChange(places.map((x) => (x.id === p.id ? row : x)));
    } catch (e) {
      onError(e);
    }
  };
  const remove = async (p: Place) => {
    try {
      await deleteRow("places", p.id);
      // As in the database: the places inside go too; their items stay, with no place.
      const gone = new Set([p.id]);
      for (let grew = true; grew; ) {
        grew = false;
        for (const x of places)
          if (x.parent_id && gone.has(x.parent_id) && !gone.has(x.id)) {
            gone.add(x.id);
            grew = true;
          }
      }
      onChange(places.filter((x) => !gone.has(x.id)));
      onItems((xs) => xs?.map((i) => (i.place_id && gone.has(i.place_id) ? { ...i, place_id: null } : i)) ?? null);
      setConfirm(null);
    } catch (e) {
      onError(e);
    }
  };

  return (
    <Card title="Places" description="Rooms, and what's inside them: cupboards, shelves, boxes." className="self-start">
      <ul className="space-y-1" data-testid="places">
        {tree.map(({ place, depth }) => (
          <li key={place.id} style={{ paddingLeft: depth * 14 }} data-place={place.name}>
            <div className="group flex items-center gap-1">
              <input
                aria-label={`Name of ${place.name}`}
                defaultValue={place.name}
                maxLength={80}
                onBlur={(e) => rename(place, e.currentTarget.value.trim())}
                className="h-7 min-w-0 flex-1 rounded-md bg-transparent px-1.5 text-[13px] outline-none hover:bg-a-hover focus:bg-a-sunken"
              />
              <span className="text-[11.5px] text-a-faint tabular-nums">{count(place.id) || ""}</span>
              {depth < MAX_DEPTH - 1 && (
                <IconButton label={`Add a place inside ${place.name}`} onClick={() => setInside(inside === place.id ? null : place.id)} className="opacity-0 group-hover:opacity-100 focus:opacity-100 pointer-coarse:opacity-100">
                  <Plus className="size-3.5" />
                </IconButton>
              )}
              <Select
                aria-label={`Move ${place.name}`}
                value=""
                onChange={(e) => e.target.value && move(place, e.target.value === "top" ? null : e.target.value)}
                className="h-7 w-7 px-0 opacity-0 group-hover:opacity-100 focus:opacity-100 pointer-coarse:opacity-100"
                title="Move"
              >
                <option value="">↕</option>
                {place.parent_id && <option value="top">To the top</option>}
                {moveTargets(places, place.id)
                  .filter((t) => t.id !== place.parent_id)
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      Into {placePath(places, t.id)}
                    </option>
                  ))}
              </Select>
              <IconButton label={`Delete ${place.name}`} onClick={() => setConfirm(place.id)} className="opacity-0 group-hover:opacity-100 focus:opacity-100 pointer-coarse:opacity-100">
                <Trash2 className="size-3.5" />
              </IconButton>
            </div>
            {confirm === place.id && (
              <div className="my-1 flex flex-wrap items-center gap-2 rounded-md bg-a-sunken px-2 py-1.5 text-[12px]">
                Delete {place.name} and the places inside it? The things there stay, with no place.
                <Button size="sm" variant="danger" onClick={() => remove(place)}>
                  Delete
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setConfirm(null)}>
                  Keep
                </Button>
              </div>
            )}
            {inside === place.id && (
              <form
                className="my-1 flex gap-1.5"
                style={{ paddingLeft: 14 }}
                onSubmit={(e) => {
                  e.preventDefault();
                  void create(childName, place.id);
                  setChildName("");
                  setInside(null);
                }}
              >
                <Input autoFocus aria-label={`New place inside ${place.name}`} placeholder="Shelf, box…" value={childName} maxLength={80} onChange={(e) => setChildName(e.target.value)} />
                <Button size="sm" type="submit" disabled={!childName.trim()} reason="Type a name for the new place first">
                  Add
                </Button>
              </form>
            )}
          </li>
        ))}
      </ul>
      <form
        className={cx("flex gap-1.5", tree.length > 0 && "mt-3")}
        onSubmit={(e) => {
          e.preventDefault();
          void create(name, null);
          setName("");
        }}
      >
        <Input aria-label="New room" placeholder="Add a room, e.g. Kitchen" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
        <Button size="sm" type="submit" variant="secondary" disabled={!name.trim()} reason="Type a name for the place first">
          Add
        </Button>
      </form>
    </Card>
  );
}
