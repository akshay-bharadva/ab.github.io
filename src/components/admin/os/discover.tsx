"use client";

import Link from "next/link";
import { BookPlus, Check, CheckCheck, Dices, ExternalLink, Images, MapPin, Plus, Rss, Star, Trash2, Undo2 } from "lucide-react";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { deleteRow, insertRow, listRows, updateRow } from "@/lib/os/db";
import { ago, byNewest, pick, TRY_KINDS, type Feed, type FeedItem, type TryItem, type TryKind } from "@/lib/os/feeds";
import { formatDay } from "@/lib/os/memories";
import { dayKey } from "@/lib/os/mind";
import { Shell } from "../admin-shell";
import { Badge, Button, Card, cx, Drawer, DrawerHead, EmptyState, Field, focusField, IconButton, Input, PageHead, Select, Skeleton, Textarea, useSaveStatus } from "../admin-ui";
import { GateNotice } from "../screens";
import { useAdminGate } from "../use-admin-gate";
import { OsProblem } from "./shared";

type Tab = "feeds" | "try";
const hash = {
  subscribe(cb: () => void) {
    window.addEventListener("hashchange", cb);
    return () => window.removeEventListener("hashchange", cb);
  },
  get: (): Tab => (location.hash === "#try" ? "try" : "feeds"),
};

export function DiscoverScreen() {
  const { screen, error } = useAdminGate(["ready"]);
  const tab = useSyncExternalStore(hash.subscribe, hash.get, () => "feeds" as Tab);
  if (screen !== "ready") return <GateNotice screen={screen} error={error} />;
  return (
    <Shell title="Discover" crumbs={[{ label: "Grow" }]}>
      <PageHead title="Discover" lede="What you follow, and what you’d like to try. Read without an algorithm or ads; keep what’s worth keeping." />
      <nav className="mb-6 flex w-fit gap-1 rounded-full border border-a-line bg-a-panel p-1" aria-label="Discover sections">
        {(
          [
            ["feeds", "Feeds", Rss],
            ["try", "Things to try", MapPin],
          ] as const
        ).map(([id, label, Icon]) => (
          <a key={id} href={`#${id}`} aria-current={tab === id ? "page" : undefined} className={cx("flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] font-medium", tab === id ? "bg-a-sunken text-a-text" : "text-a-muted hover:text-a-text")}>
            <Icon className="size-3.5" /> {label}
          </a>
        ))}
      </nav>
      {tab === "feeds" ? <Feeds /> : <TryList />}
    </Shell>
  );
}

// ── Feeds ────────────────────────────────────────────────────────────────

type View = { kind: "all" } | { kind: "saved" } | { kind: "feed"; id: string };

function Feeds() {
  const [feeds, setFeeds] = useState<Feed[] | null>(null);
  const [items, setItems] = useState<FeedItem[]>([]);
  const [error, setError] = useState<unknown>(null);
  const [view, setView] = useState<View>({ kind: "all" });
  const [unreadOnly, setUnreadOnly] = useState(true);
  const [url, setUrl] = useState("");
  const [now] = useState(() => Date.now());
  const [manage, setManage] = useState(false);

  useEffect(() => {
    let live = true;
    Promise.all([listRows("feeds"), listRows("feed_items")]).then(
      ([f, i]) => {
        if (!live) return;
        setFeeds(f);
        setItems(i);
      },
      (e) => live && setError(e),
    );
    return () => {
      live = false;
    };
  }, []);

  const byFeed = useMemo(() => new Map((feeds ?? []).map((f) => [f.id, f])), [feeds]);
  const unread = useMemo(() => {
    const m = new Map<string, number>();
    for (const i of items) if (!i.read_at) m.set(i.feed_id, (m.get(i.feed_id) ?? 0) + 1);
    return m;
  }, [items]);
  const shown = useMemo(
    () =>
      items
        .filter((i) => (view.kind === "saved" ? !!i.saved_at : view.kind === "feed" ? i.feed_id === view.id : true))
        .filter((i) => view.kind === "saved" || !unreadOnly || !i.read_at)
        .sort(byNewest)
        .slice(0, 300),
    [items, view, unreadOnly],
  );

  const patch = async (id: string, change: Partial<FeedItem>) => {
    setItems((xs) => xs.map((i) => (i.id === id ? { ...i, ...change } : i)));
    try {
      await updateRow("feed_items", id, change);
    } catch (e) {
      setError(e);
    }
  };
  const markAll = async () => {
    const at = new Date().toISOString();
    const ids = shown.filter((i) => !i.read_at).map((i) => i.id);
    setItems((xs) => xs.map((i) => (ids.includes(i.id) ? { ...i, read_at: at } : i)));
    try {
      for (const id of ids) await updateRow("feed_items", id, { read_at: at });
    } catch (e) {
      setError(e);
    }
  };
  const toLibrary = async (i: FeedItem) => {
    try {
      const src = (await insertRow("sources", { kind: "article", title: (i.title || "Untitled").slice(0, 300), author: (i.author || byFeed.get(i.feed_id)?.title || "").slice(0, 200), url: i.url, status: "want" })) as { id: string };
      await patch(i.id, { source_id: src.id, read_at: i.read_at ?? new Date().toISOString() });
    } catch (e) {
      setError(e);
    }
  };
  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    const u = url.trim();
    if (!/^https?:\/\/\S+$/.test(u)) return setError(new Error("Paste a web address starting with https://"));
    if (feeds?.some((f) => f.url === u)) return setError(new Error("You already follow that feed."));
    try {
      const f = (await insertRow("feeds", { url: u })) as Feed;
      setFeeds((xs) => [...(xs ?? []), f]);
      setUrl("");
      setError(null);
    } catch (err) {
      setError(err);
    }
  };

  if (!feeds) return error ? <OsProblem error={error} /> : <Skeleton className="h-60" />;
  const lastRun = feeds.map((f) => f.last_fetched_at).filter(Boolean).sort().at(-1) ?? null;
  const title = view.kind === "saved" ? "Saved" : view.kind === "feed" ? byFeed.get(view.id)?.title || byFeed.get(view.id)?.url : "All feeds";

  return (
    <>
      <OsProblem error={error} />
      <div className="grid gap-5 lg:grid-cols-[16rem_1fr]">
        <aside className="space-y-3">
          <form onSubmit={add} className="flex gap-1.5" aria-label="Follow a feed">
            <Input aria-label="Feed or website address" placeholder="Feed or blog address" value={url} onChange={(e) => setUrl(e.target.value)} inputMode="url" />
            <IconButton label="Follow" type="submit" disabled={!url.trim()} reason="Paste a feed or site address first">
              <Plus className="size-4" />
            </IconButton>
          </form>
          <p className="text-[12px] text-a-muted" data-testid="feeds-fetched">
            Fetched every 3 hours by a GitHub Action{lastRun ? `; last ${ago(lastRun, now)} ago` : ""}. New feeds show up after the next run. A blog’s own address works: its feed is found for you.
          </p>
          <ul className="space-y-0.5 text-[13px]" data-testid="feeds">
            {[
              { v: { kind: "all" } as View, label: "All feeds", n: items.filter((i) => !i.read_at).length },
              { v: { kind: "saved" } as View, label: "Saved", n: items.filter((i) => i.saved_at).length },
            ].map(({ v, label, n }) => (
              <li key={label}>
                <button type="button" data-view={v.kind} onClick={() => setView(v)} className={cx("flex w-full items-center rounded-md px-2 py-1.5 text-left hover:bg-a-hover", view.kind === v.kind && "bg-a-hover font-medium")}>
                  <span className="flex-1">{label}</span>
                  {n > 0 && <span className="text-[12px] text-a-muted tabular-nums">{n}</span>}
                </button>
              </li>
            ))}
            <li className="pt-2 pb-1 text-[11.5px] font-medium tracking-wide text-a-faint uppercase">Following</li>
            {feeds.length === 0 && <li className="px-2 text-[12.5px] text-a-muted">Nothing yet.</li>}
            {[...feeds]
              .sort((a, b) => (a.title || a.url).localeCompare(b.title || b.url))
              .map((f) => (
                <li key={f.id} data-feed={f.title || f.url}>
                  {manage ? (
                    <FeedRow
                      feed={f}
                      onRename={async (t) => {
                        try {
                          const row = (await updateRow("feeds", f.id, { title: t })) as Feed;
                          setFeeds((xs) => xs?.map((x) => (x.id === f.id ? row : x)) ?? null);
                        } catch (e) {
                          setError(e);
                        }
                      }}
                      onDelete={async () => {
                        try {
                          await deleteRow("feeds", f.id);
                          setFeeds((xs) => xs?.filter((x) => x.id !== f.id) ?? null);
                          setItems((xs) => xs.filter((i) => i.feed_id !== f.id));
                          if (view.kind === "feed" && view.id === f.id) setView({ kind: "all" });
                        } catch (e) {
                          setError(e);
                        }
                      }}
                    />
                  ) : (
                    <button type="button" onClick={() => setView({ kind: "feed", id: f.id })} className={cx("flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-a-hover", view.kind === "feed" && view.id === f.id && "bg-a-hover font-medium")}>
                      <span className="min-w-0 flex-1 truncate">{f.title || new URL(f.url).host}</span>
                      {f.error ? (
                        <span title={f.error}>
                          <Badge tone="warn">Problem</Badge>
                        </span>
                      ) : !f.last_ok_at ? (
                        <Badge>Waiting</Badge>
                      ) : (
                        !!unread.get(f.id) && <span className="text-[12px] text-a-muted tabular-nums">{unread.get(f.id)}</span>
                      )}
                    </button>
                  )}
                </li>
              ))}
          </ul>
          {feeds.length > 0 && (
            <Button size="sm" variant="ghost" onClick={() => setManage((m) => !m)}>
              {manage ? "Done" : "Rename or unfollow"}
            </Button>
          )}
        </aside>

        <section className="min-w-0">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <h2 className="mr-auto truncate a-h2">{title}</h2>
            {view.kind !== "saved" && (
              <>
                <Select aria-label="Show" value={unreadOnly ? "unread" : "all"} onChange={(e) => setUnreadOnly(e.target.value === "unread")} className="w-auto">
                  <option value="unread">Unread</option>
                  <option value="all">Everything</option>
                </Select>
                <Button size="sm" variant="secondary" icon={<CheckCheck className="size-3.5" />} onClick={markAll} disabled={!shown.some((i) => !i.read_at)} reason="Everything here is already read">
                  Mark all read
                </Button>
              </>
            )}
          </div>
          {view.kind === "feed" && byFeed.get(view.id)?.error && (
            <p className="mb-3 text-[12.5px] text-a-warn">Last fetch: {byFeed.get(view.id)!.error}</p>
          )}
          {shown.length === 0 ? (
            <EmptyState icon={<Rss className="size-5" />} title={feeds.length === 0 ? "Follow something you enjoy" : view.kind === "saved" ? "Nothing saved" : "All caught up"} action={feeds.length === 0 ? <Button size="sm" variant="secondary" onClick={() => focusField('[aria-label="Feed or website address"]')}>Paste an address</Button> : view.kind !== "saved" && unreadOnly ? <Button size="sm" variant="secondary" onClick={() => setUnreadOnly(false)}>Show read items too</Button> : undefined}>
              {feeds.length === 0 ? "Paste a blog's address or its feed. Newsletters often have a feed too (look for RSS)." : view.kind === "saved" ? "Star an item to keep it here; saved items are never cleared out." : "Nothing new since you last looked."}
            </EmptyState>
          ) : (
            <ul className="divide-y divide-a-line a-card" data-testid="feed-items">
              {shown.map((i) => (
                <li key={i.id} className="flex gap-3 px-4 py-3" data-entry={i.title}>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline gap-2 text-[12px] text-a-muted">
                      <span className="truncate">{byFeed.get(i.feed_id)?.title || "Feed"}</span>
                      {i.author && <span className="truncate">· {i.author}</span>}
                      <span className="ml-auto shrink-0 tabular-nums">{ago(i.published_at ?? i.created_at, now)}</span>
                    </div>
                    {i.url ? (
                      <a href={i.url} target="_blank" rel="noopener noreferrer" onClick={() => !i.read_at && patch(i.id, { read_at: new Date().toISOString() })} className={cx("mt-0.5 block text-[14px] leading-snug hover:text-a-accent", i.read_at ? "text-a-muted" : "font-medium")}>
                        {i.title}
                        <ExternalLink className="ml-1 inline size-3 opacity-50" aria-hidden />
                      </a>
                    ) : (
                      <p className={cx("mt-0.5 text-[14px] leading-snug", i.read_at ? "text-a-muted" : "font-medium")}>{i.title}</p>
                    )}
                    {i.summary && <p className="mt-1 line-clamp-2 text-[12.5px] text-a-muted">{i.summary}</p>}
                  </div>
                  <div className="flex shrink-0 flex-col items-center gap-0.5">
                    <IconButton label={i.saved_at ? "Unsave" : "Save"} aria-pressed={!!i.saved_at} onClick={() => patch(i.id, { saved_at: i.saved_at ? null : new Date().toISOString() })}>
                      <Star className={cx("size-4", i.saved_at && "fill-current text-a-warn")} />
                    </IconButton>
                    {i.source_id ? (
                      <span title="In Library" className="grid size-8 place-items-center text-a-ok">
                        <Check className="size-4" aria-label="In Library" />
                      </span>
                    ) : (
                      <IconButton label="Save to Library" onClick={() => toLibrary(i)}>
                        <BookPlus className="size-4" />
                      </IconButton>
                    )}
                    <IconButton label={i.read_at ? "Mark unread" : "Mark read"} onClick={() => patch(i.id, { read_at: i.read_at ? null : new Date().toISOString() })}>
                      {i.read_at ? <Undo2 className="size-4" /> : <Check className="size-4" />}
                    </IconButton>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}

function FeedRow({ feed, onRename, onDelete }: { feed: Feed; onRename: (t: string) => void; onDelete: () => void }) {
  const [confirm, setConfirm] = useState(false);
  return (
    <div className="rounded-md px-1 py-1">
      <div className="flex items-center gap-1">
        <input
          aria-label={`Name of ${feed.title || feed.url}`}
          defaultValue={feed.title}
          placeholder={new URL(feed.url).host}
          maxLength={300}
          onBlur={(e) => e.currentTarget.value.trim() !== feed.title && onRename(e.currentTarget.value.trim())}
          className="h-7 min-w-0 flex-1 rounded-md bg-transparent px-1.5 text-[13px] outline-none hover:bg-a-hover focus:bg-a-sunken"
        />
        <IconButton label={`Unfollow ${feed.title || feed.url}`} onClick={() => setConfirm(true)}>
          <Trash2 className="size-3.5" />
        </IconButton>
      </div>
      {confirm && (
        <div className="mt-1 space-y-1.5 rounded-md bg-a-sunken p-2 text-[12px]">
          <p>Unfollow? Its items go too, starred ones included. Anything saved to Library stays there.</p>
          <div className="flex gap-1.5">
            <Button size="sm" variant="danger" onClick={onDelete}>
              Unfollow
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setConfirm(false)}>
              Keep
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Things to try ────────────────────────────────────────────────────────

function TryList() {
  const [list, setList] = useState<TryItem[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [today] = useState(() => dayKey(new Date()));
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<TryKind>("place");
  const [where, setWhere] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const [only, setOnly] = useState<TryKind | "">("");
  const [openId, setOpenId] = useState<string | null>(null);
  const saving = useSaveStatus(openId ?? undefined);

  useEffect(() => {
    let live = true;
    listRows("try_list").then((l) => live && setList(l), (e) => live && setError(e));
    return () => {
      live = false;
    };
  }, []);

  if (!list) return error ? <OsProblem error={error} /> : <Skeleton className="h-60" />;
  const want = list.filter((t) => t.status === "want" && (!only || t.kind === only)).sort((a, b) => b.created_at.localeCompare(a.created_at));
  const done = list.filter((t) => t.status === "done").sort((a, b) => (b.done_on ?? "").localeCompare(a.done_on ?? ""));

  const patch = async (id: string, change: Partial<TryItem>) => {
    try {
      const row = (await updateRow("try_list", id, change)) as TryItem;
      setList((xs) => xs?.map((t) => (t.id === id ? row : t)) ?? null);
      return true;
    } catch (e) {
      setError(e);
      return false;
    }
  };
  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    try {
      const row = (await insertRow("try_list", { title: title.trim().slice(0, 200), kind, where_text: where.trim().slice(0, 200) })) as TryItem;
      setList((xs) => [...(xs ?? []), row]);
      setTitle("");
      setWhere("");
    } catch (err) {
      setError(err);
    }
  };
  const remember = async (t: TryItem) => {
    try {
      const m = (await insertRow("memories", { day: t.done_on ?? today, title: t.title.slice(0, 200), body: [t.where_text && `At ${t.where_text}.`, t.notes].filter(Boolean).join("\n\n") })) as { id: string };
      await patch(t.id, { memory_id: m.id });
    } catch (e) {
      setError(e);
    }
  };

  const kindLabel = (k: TryKind) => TRY_KINDS.find((x) => x.value === k)?.label ?? k;
  const surprise = list.find((t) => t.id === picked && t.status === "want");

  return (
    <>
      <OsProblem error={error} />
      <form onSubmit={add} className="mb-4 flex flex-wrap gap-2" aria-label="Add something to try">
        <Input aria-label="Something to try" placeholder="A place, dish, hobby or experience" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} className="max-w-xs" />
        <Select aria-label="Kind" value={kind} onChange={(e) => setKind(e.target.value as TryKind)} className="w-auto">
          {TRY_KINDS.map((k) => (
            <option key={k.value} value={k.value}>
              {k.label}
            </option>
          ))}
        </Select>
        <Input aria-label="Where" placeholder="Where (optional)" value={where} maxLength={200} onChange={(e) => setWhere(e.target.value)} className="max-w-[12rem]" />
        <Button type="submit" icon={<Plus className="size-3.5" />} disabled={!title.trim()} reason="Type what you want to try first">
          Add
        </Button>
      </form>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Select aria-label="Show kind" value={only} onChange={(e) => setOnly(e.target.value as TryKind | "")} className="w-auto">
          <option value="">Every kind</option>
          {TRY_KINDS.map((k) => (
            <option key={k.value} value={k.value}>
              {k.label}
            </option>
          ))}
        </Select>
        <Button size="sm" variant="secondary" icon={<Dices className="size-3.5" />} disabled={!want.length} reason="Nothing left to pick from" onClick={() => setPicked(pick(list, only || undefined)?.id ?? null)}>
          Pick one for me
        </Button>
      </div>

      {surprise && (
        <Card className="mb-4 border-a-accent/40" title="How about this?">
          <div className="flex flex-wrap items-center gap-3" data-testid="picked">
            <div className="min-w-0 flex-1">
              <p className="text-[15px] font-medium">{surprise.title}</p>
              <p className="text-[12.5px] text-a-muted">
                {kindLabel(surprise.kind)}
                {surprise.where_text && ` · ${surprise.where_text}`}
              </p>
            </div>
            <Button size="sm" onClick={() => patch(surprise.id, { status: "done", done_on: today }).then(() => setPicked(null))}>
              Did it
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setPicked(pick(list.filter((t) => t.id !== surprise.id), only || undefined)?.id ?? null)}>
              Another
            </Button>
          </div>
        </Card>
      )}

      {want.length === 0 && done.length === 0 ? (
        <EmptyState icon={<MapPin className="size-5" />} title="Nothing on the list yet" action={<Button size="sm" variant="secondary" onClick={() => focusField('[aria-label="Something to try"]')}>Add the first one</Button>}>
          The café you keep walking past, a dish you’ve never cooked, a hobby you’re curious about. Write it down here.
        </EmptyState>
      ) : (
        <div className="space-y-5">
          <ul className="divide-y divide-a-line a-card" data-testid="try-want">
            {want.length === 0 && <li className="px-4 py-3 text-[13px] text-a-muted">Nothing left of this kind. Time to add more?</li>}
            {want.map((t) => (
              <li key={t.id} className="px-4 py-2.5" data-try={t.title}>
                <div className="flex items-center gap-3">
                  <button type="button" onClick={() => setOpenId(openId === t.id ? null : t.id)} className="min-w-0 flex-1 text-left" aria-expanded={openId === t.id}>
                    <span className="block truncate text-[13.5px] font-medium">{t.title}</span>
                    <span className="text-[12px] text-a-muted">
                      {kindLabel(t.kind)}
                      {t.where_text && ` · ${t.where_text}`}
                    </span>
                  </button>
                  <Button size="sm" variant="secondary" icon={<Check className="size-3.5" />} onClick={() => patch(t.id, { status: "done", done_on: today })}>
                    Done
                  </Button>
                </div>
                {openId === t.id && (
                  <Drawer label={`${t.title} details`} onClose={() => setOpenId(null)} status={saving.status} onRetry={saving.retry}>
                    <DrawerHead title={t.title} onClose={() => setOpenId(null)} />
                    <div className="p-4">
                      <TryEditor t={t} onPatch={(c) => saving.track(() => patch(t.id, c))} onDelete={async () => {
                        try {
                          await deleteRow("try_list", t.id);
                          setList((xs) => xs?.filter((x) => x.id !== t.id) ?? null);
                          setOpenId(null);
                        } catch (e) {
                          setError(e);
                        }
                      }} />
                    </div>
                  </Drawer>
                )}
              </li>
            ))}
          </ul>

          {done.length > 0 && (
            <section>
              <h2 className="mb-1.5 a-label">Tried ({done.length})</h2>
              <ul className="divide-y divide-a-line a-card" data-testid="try-done">
                {done.map((t) => (
                  <li key={t.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5" data-try={t.title}>
                    <div className="min-w-0 flex-1">
                      <span className="block truncate text-[13.5px]">{t.title}</span>
                      <span className="text-[12px] text-a-muted">
                        {kindLabel(t.kind)} · {formatDay(t.done_on!, today)}
                      </span>
                    </div>
                    {t.memory_id ? (
                      <Link href="/admin/mind/memories/" className="flex items-center gap-1 text-[12px] text-a-ok hover:underline">
                        <Images className="size-3.5" /> In Memories
                      </Link>
                    ) : (
                      <Button size="sm" variant="secondary" icon={<Images className="size-3.5" />} onClick={() => remember(t)}>
                        Save as a memory
                      </Button>
                    )}
                    <IconButton label={`Not done yet: ${t.title}`} onClick={() => patch(t.id, { status: "want", done_on: null })}>
                      <Undo2 className="size-3.5" />
                    </IconButton>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </>
  );
}

function TryEditor({ t, onPatch, onDelete }: { t: TryItem; onPatch: (c: Partial<TryItem>) => void; onDelete: () => void }) {
  const [confirm, setConfirm] = useState(false);
  const id = (k: string) => `try-${t.id}-${k}`;
  return (
    <div className="grid gap-3" data-testid="try-editor">
      <Field id={id("where")} label="Where">
        <Input id={id("where")} defaultValue={t.where_text} maxLength={200} onBlur={(e) => e.currentTarget.value.trim() !== t.where_text && onPatch({ where_text: e.currentTarget.value.trim() })} />
      </Field>
      <Field id={id("url")} label="Link" hint="A menu, a map, a booking page">
        <Input
          id={id("url")}
          type="url"
          defaultValue={t.url ?? ""}
          maxLength={2000}
          onBlur={(e) => {
            const v = e.currentTarget.value.trim();
            if (v === (t.url ?? "")) return;
            if (v && !/^https?:\/\/\S+$/.test(v)) return;
            onPatch({ url: v || null });
          }}
        />
      </Field>
      <Field id={id("notes")} label="Notes">
        <Textarea id={id("notes")} defaultValue={t.notes} rows={2} maxLength={5000} onBlur={(e) => e.currentTarget.value !== t.notes && onPatch({ notes: e.currentTarget.value })} />
      </Field>
      <div className="flex flex-wrap items-end gap-2">
        {t.url && (
          <a href={t.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-[12.5px] text-a-accent hover:underline">
            Open link <ExternalLink className="size-3" />
          </a>
        )}
        <span className="ml-auto" />
        {confirm ? (
          <>
            <Button size="sm" variant="danger" onClick={onDelete}>
              Delete
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setConfirm(false)}>
              Keep
            </Button>
          </>
        ) : (
          <Button size="sm" variant="ghost" icon={<Trash2 className="size-3.5" />} onClick={() => setConfirm(true)}>
            Delete
          </Button>
        )}
      </div>
    </div>
  );
}
