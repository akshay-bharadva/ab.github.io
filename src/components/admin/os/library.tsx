"use client";

import { BookOpen, ExternalLink, GraduationCap, Headphones, Newspaper, Plus, Quote, Search, Star, Trash2, Video } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { deleteRow, insertRow, listAll, listRows, updateRow } from "@/lib/os/db";
import { todayIso } from "@/lib/os/dates";
import { finishCheer, goalPace, hostOf, KINDS, matches, parseTags, safeUrl, shelf, STATUSES, YEAR_GOALS, yearStats, type Highlight, type Source, type SourceKind, type SourceStatus } from "@/lib/os/library";
import { Shell } from "../admin-shell";
import { Button, CloseButton, cx, Drawer, DrawerActions, EmptyState, ErrorText, Field, focusField, Input, PageHead, Select, Skeleton, Tabs, Textarea } from "../admin-ui";
import { GateNotice } from "../screens";
import { useToast } from "../toast";
import { useAdminGate } from "../use-admin-gate";
import { Burst, ProgressRing } from "./cheer";
import { OsProblem } from "./shared";

type Tab = SourceStatus | "highlights";
const KIND_ICON: Record<SourceKind, typeof BookOpen> = { book: BookOpen, article: Newspaper, video: Video, course: GraduationCap, podcast: Headphones };
const fmtDay = (d: string) => new Date(`${d}T00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

function Stars({ value, onChange, size = "sm" }: { value: number | null; onChange?: (v: number | null) => void; size?: "sm" | "md" }) {
  const cls = size === "md" ? "size-5" : "size-3.5";
  if (!onChange)
    return value ? (
      <span className="inline-flex" aria-label={`${value} out of 5`}>
        {Array.from({ length: 5 }, (_, i) => (
          <Star key={i} className={cx(cls, i < value ? "fill-amber-400 text-amber-400" : "text-a-line-strong")} />
        ))}
      </span>
    ) : null;
  return (
    <div role="radiogroup" aria-label="Rating" className="inline-flex">
      {Array.from({ length: 5 }, (_, i) => (
        <button key={i} type="button" role="radio" aria-checked={value === i + 1} aria-label={`${i + 1} star${i ? "s" : ""}`} onClick={() => onChange(value === i + 1 ? null : i + 1)} className="p-0.5">
          <Star className={cx(cls, value && i < value ? "fill-amber-400 text-amber-400" : "text-a-line-strong hover:text-amber-400")} />
        </button>
      ))}
    </div>
  );
}

export function LibraryScreen() {
  const { screen, error: gateError } = useAdminGate(["ready"]);
  const { toast } = useToast();
  const [sources, setSources] = useState<Source[] | null>(null);
  const [highlights, setHighlights] = useState<Highlight[]>([]);
  const [error, setError] = useState<unknown>(null);
  const [tab, setTab] = useState<Tab>("reading");
  const [query, setQuery] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  // The yearly goal lives on this device; 0 means no goal.
  const [goal, setGoalState] = useState(() => {
    if (typeof localStorage === "undefined") return 12;
    const v = localStorage.getItem("library-goal");
    return v === null ? 12 : Number(v) || 0;
  });
  const setGoal = (n: number) => {
    setGoalState(n);
    localStorage.setItem("library-goal", String(n));
  };
  const [celebrate, setCelebrate] = useState(0);

  useEffect(() => {
    if (screen !== "ready") return;
    Promise.all([listAll("sources"), listRows("highlights")]).then(([s, h]) => {
      setSources(s);
      setHighlights(h.sort((a, b) => b.created_at.localeCompare(a.created_at)));
      // Open on the shelf that has something in it.
      if (!s.some((x) => x.status === "reading") && s.some((x) => x.status === "want")) setTab("want");
    }, setError);
  }, [screen]);

  const visible = useMemo(() => (sources ?? []).filter((s) => matches(s, query, highlights)), [sources, query, highlights]);
  const today = todayIso();
  const year = Number(today.slice(0, 4));
  const stats = yearStats(sources ?? [], year);
  const open = sources?.find((s) => s.id === openId) ?? null;

  if (screen !== "ready") return <GateNotice screen={screen} error={gateError} />;

  const save = async (s: Source, patch: Partial<Source>, guard = false) => {
    try {
      const saved = (await updateRow("sources", s.id, patch, guard ? s.updated_at : undefined)) as Source;
      setSources((xs) => xs?.map((x) => (x.id === saved.id ? saved : x)) ?? null);
      return saved;
    } catch (e) {
      setError(e);
      return null;
    }
  };

  const feed = highlights.filter((h) => {
    const s = sources?.find((x) => x.id === h.source_id);
    return s && (!query.trim() || matches(s, query, [h]));
  });

  return (
    <Shell title="Library" crumbs={[{ label: "Grow" }]} wide>
      <div className={"grid items-start gap-6"}>
        <div className="min-w-0 space-y-4">
          <PageHead
            className="mb-2"
            title="Library"
            lede="Books, articles, courses and talks: what you’re on, what’s next, and the lines worth keeping."
            actions={
              <div className="relative w-64 max-w-full">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-a-faint" />
                <Input id="library-search" aria-label="Search the library" placeholder="Search titles, authors, highlights" value={query} onChange={(e) => setQuery(e.target.value)} className="pl-8" />
              </div>
            }
          >
            <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-3 border-y border-a-line py-3">
              {goal > 0 && (
                <span className="relative">
                  <ProgressRing done={stats.total} total={goal} size={40} label={`${stats.total} of ${goal} finished this year`} text={String(stats.total)} />
                  {celebrate > 0 && <Burst key={celebrate} className="text-a-ok" dots={10} />}
                </span>
              )}
              <p className="text-[13px]" data-testid="year-stats">
                Finished in {year}: {stats.total}
                {stats.byKind.length > 0 && ` (${stats.byKind.map((k) => `${k.count} ${KINDS.find((x) => x.value === k.kind)!.label.toLowerCase()}${k.count === 1 ? "" : "s"}`).join(", ")})`}
              </p>
              {goal > 0 && sources && (
                <span className="text-[12.5px] text-a-muted sm:border-l sm:border-a-line sm:pl-5" data-testid="library-pace" data-tone={goalPace(stats.total, goal, today).tone}>
                  {goalPace(stats.total, goal, today).line}
                </span>
              )}
              <label className="ml-auto inline-flex items-center gap-1.5 text-[12.5px] text-a-muted">
                Yearly goal
                <select id="library-goal" aria-label="Yearly goal" className="rounded-md border border-a-line bg-transparent px-1.5 py-0.5 text-[12.5px] text-a-text" value={goal} onChange={(e) => setGoal(Number(e.target.value))}>
                  <option value={0}>None</option>
                  {YEAR_GOALS.map((g) => (
                    <option key={g} value={g}>
                      {g} a year
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </PageHead>
          <OsProblem error={error} />

          <AddSource
            onAdd={async (row) => {
              try {
                const created = (await insertRow("sources", row)) as Source;
                setSources((xs) => [created, ...(xs ?? [])]);
                setTab(created.status);
                return true;
              } catch (e) {
                setError(e);
                return false;
              }
            }}
          />

          <Tabs
            label="Shelves"
            value={tab}
            onChange={setTab}
            items={[...STATUSES.map((st) => ({ id: st.value as Tab, label: st.label, count: visible.filter((x) => x.status === st.value).length })), { id: "highlights" as Tab, label: "Highlights", count: feed.length }]}
          />

          {!sources ? (
            <div className="space-y-2">
              <Skeleton className="h-16 rounded-xl" />
              <Skeleton className="h-16 rounded-xl" />
            </div>
          ) : tab === "highlights" ? (
            feed.length === 0 ? (
              <EmptyState icon={<Quote className="size-5" />} title={query ? "No highlights match" : "No highlights yet"}>
                Open something you’re reading and keep the lines worth remembering.
              </EmptyState>
            ) : (
              <ul className="space-y-3" data-testid="feed">
                {feed.map((h) => {
                  const s = sources.find((x) => x.id === h.source_id)!;
                  return (
                    <li key={h.id} className="a-card p-4 shadow-a">
                      <blockquote className="border-l-2 border-a-accent pl-3 text-[14px] leading-relaxed">{h.quote}</blockquote>
                      {h.note && <p className="mt-2 text-[13px] text-a-muted">{h.note}</p>}
                      <button type="button" className="mt-2 text-[12px] text-a-muted hover:text-a-text" onClick={() => setOpenId(s.id)}>
                        {s.title}
                        {s.author && ` · ${s.author}`}
                        {h.location && ` · ${h.location}`}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )
          ) : (
            (() => {
              const list = shelf(visible, tab);
              if (!list.length)
                return (
                  <EmptyState
                    icon={<BookOpen className="size-5" />}
                    title={query ? "Nothing matches" : tab === "reading" ? "Nothing in progress" : tab === "want" ? "Nothing up next" : tab === "done" ? "Nothing finished yet" : "Nothing dropped"}
                    action={
                      query ? (
                        <Button size="sm" variant="secondary" onClick={() => setQuery("")}>
                          Clear the search
                        </Button>
                      ) : tab === "want" ? (
                        <Button size="sm" variant="secondary" onClick={() => focusField("#source-title")}>
                          Add something
                        </Button>
                      ) : tab === "reading" ? (
                        <Button size="sm" variant="secondary" onClick={() => setTab("want")}>
                          See Up next
                        </Button>
                      ) : undefined
                    }
                  >
                    {!query && (tab === "want" ? "Add a book, article, video, course or podcast above." : tab === "reading" ? "Pick something from Up next and mark it as started." : null)}
                  </EmptyState>
                );
              return (
                <ul className="divide-y divide-a-line overflow-hidden a-card shadow-a">
                  {list.map((s) => {
                    const Icon = KIND_ICON[s.kind];
                    const count = highlights.filter((h) => h.source_id === s.id).length;
                    return (
                      <li key={s.id} className={cx("flex items-center gap-3 px-4 py-3", s.id === openId && "bg-a-sunken")} data-source={s.title}>
                        <Icon className="size-4 shrink-0 text-a-faint" aria-label={KINDS.find((k) => k.value === s.kind)!.label} />
                        <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setOpenId(s.id === openId ? null : s.id)} aria-expanded={s.id === openId}>
                          <span className="block truncate text-[14px] font-medium">{s.title}</span>
                          <span className="flex flex-wrap items-center gap-x-2 text-[12px] text-a-muted">
                            {s.author && <span>{s.author}</span>}
                            {s.url && <span className="text-a-faint">{hostOf(s.url)}</span>}
                            {s.status === "reading" && s.started_on && <span>since {fmtDay(s.started_on)}</span>}
                            {s.status === "done" && s.finished_on && <span>finished {fmtDay(s.finished_on)}</span>}
                            {count > 0 && (
                              <span className="inline-flex items-center gap-0.5">
                                <Quote className="size-3" />
                                {count}
                              </span>
                            )}
                            {s.tags.map((t) => (
                              <span key={t} className="text-a-faint">
                                #{t}
                              </span>
                            ))}
                          </span>
                        </button>
                        <Stars value={s.rating} />
                        {s.status === "want" && (
                          <Button variant="secondary" size="sm" onClick={() => save(s, { status: "reading" }).then((x) => x && toast({ tone: "ok", title: `Started “${s.title}”` }))}>
                            Start
                          </Button>
                        )}
                        {s.status === "reading" && (
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={async () => {
                              const saved = await save(s, { status: "done" });
                              if (!saved) return;
                              const after = (sources ?? []).map((x) => (x.id === saved.id ? saved : x));
                              const c = finishCheer(after, saved, goal || null, today);
                              toast({ tone: "ok", title: c.title, body: c.body });
                              setCelebrate((n) => n + 1);
                              setOpenId(s.id);
                            }}
                          >
                            Finish
                          </Button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              );
            })()
          )}
        </div>

        {open && (
          <SourcePanel
            key={open.id + open.updated_at}
            source={open}
            highlights={highlights.filter((h) => h.source_id === open.id)}
            onClose={() => setOpenId(null)}
            onSave={(patch) => save(open, patch, true)}
            onDelete={async () => {
              try {
                await deleteRow("sources", open.id);
                setSources((xs) => xs?.filter((x) => x.id !== open.id) ?? null);
                setHighlights((hs) => hs.filter((h) => h.source_id !== open.id));
                setOpenId(null);
                toast({ tone: "ok", title: "Deleted, with its highlights" });
              } catch (e) {
                setError(e);
              }
            }}
            onAddHighlight={async (row) => {
              try {
                const created = (await insertRow("highlights", { ...row, source_id: open.id })) as Highlight;
                setHighlights((hs) => [created, ...hs]);
                return true;
              } catch (e) {
                setError(e);
                return false;
              }
            }}
            onDeleteHighlight={async (id) => {
              try {
                await deleteRow("highlights", id);
                setHighlights((hs) => hs.filter((h) => h.id !== id));
              } catch (e) {
                setError(e);
              }
            }}
          />
        )}
      </div>
    </Shell>
  );
}

function AddSource({ onAdd }: { onAdd: (row: Partial<Source>) => Promise<boolean> }) {
  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");
  const [kind, setKind] = useState<SourceKind>("book");
  const [url, setUrl] = useState("");
  const [status, setStatus] = useState<SourceStatus>("want");
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form
      aria-label="Add to the library"
      className="a-card flex flex-wrap items-center gap-2 p-2 shadow-a [&>div]:contents"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!title.trim()) return setProblem("Add a title.");
        const link = url.trim() ? safeUrl(url) : null;
        if (url.trim() && !link) return setProblem("That link isn’t a web address (http or https).");
        // Clear at once so the next entry can be typed while this one saves; put it back if saving fails.
        const typed = { title, author, url };
        setTitle("");
        setAuthor("");
        setUrl("");
        setProblem(null);
        setBusy(true);
        const ok = await onAdd({ title: typed.title.trim(), author: typed.author.trim(), kind, url: link, status });
        setBusy(false);
        if (!ok) {
          setTitle(typed.title);
          setAuthor(typed.author);
          setUrl(typed.url);
        }
      }}
    >
      <div className="flex flex-wrap gap-2">
        <Input id="source-title" aria-label="Title" placeholder="Title" className="min-w-48 flex-[2]" value={title} maxLength={300} onChange={(e) => setTitle(e.target.value)} />
        <Input id="source-author" aria-label="Author or creator" placeholder="Author or creator" className="min-w-36 flex-1" value={author} maxLength={200} onChange={(e) => setAuthor(e.target.value)} />
        <Input id="source-url" aria-label="Link" placeholder="Link (optional)" className="min-w-36 flex-1" value={url} onChange={(e) => setUrl(e.target.value)} />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Select id="source-kind" aria-label="Kind" className="w-auto" value={kind} onChange={(e) => setKind(e.target.value as SourceKind)}>
          {KINDS.map((k) => (
            <option key={k.value} value={k.value}>
              {k.label}
            </option>
          ))}
        </Select>
        <Select id="source-status" aria-label="Shelf" className="w-auto" value={status} onChange={(e) => setStatus(e.target.value as SourceStatus)}>
          {STATUSES.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </Select>
        {problem && <ErrorText>{problem}</ErrorText>}
        <Button type="submit" className="ml-auto" busy={busy} icon={<Plus className="size-3.5" />}>
          Add
        </Button>
      </div>
    </form>
  );
}

function SourcePanel({
  source,
  highlights,
  onClose,
  onSave,
  onDelete,
  onAddHighlight,
  onDeleteHighlight,
}: {
  source: Source;
  highlights: Highlight[];
  onClose: () => void;
  onSave: (patch: Partial<Source>) => Promise<Source | null>;
  onDelete: () => void;
  onAddHighlight: (row: Partial<Highlight>) => Promise<boolean>;
  onDeleteHighlight: (id: string) => void;
}) {
  const [d, setD] = useState({
    title: source.title,
    author: source.author,
    kind: source.kind,
    url: source.url ?? "",
    status: source.status,
    rating: source.rating,
    started_on: source.started_on ?? "",
    finished_on: source.finished_on ?? "",
    tags: source.tags.map((t) => `#${t}`).join(" "),
    notes_md: source.notes_md,
  });
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [quote, setQuote] = useState("");
  const [location, setLocation] = useState("");
  const [note, setNote] = useState("");
  const set = (p: Partial<typeof d>) => {
    setProblem(null);
    setD((x) => ({ ...x, ...p }));
  };
  // Compared as they would be saved, so a save that tidies the text (trimmed, tags lower-cased) leaves nothing unsaved.
  const dirty =
    !busy &&
    (d.title.trim() !== source.title ||
      d.author.trim() !== source.author ||
      d.kind !== source.kind ||
      (safeUrl(d.url) ?? d.url.trim()) !== (source.url ?? "") ||
      d.status !== source.status ||
      d.rating !== source.rating ||
      d.started_on !== (source.started_on ?? "") ||
      d.finished_on !== (source.finished_on ?? "") ||
      parseTags(d.tags).join(" ") !== source.tags.join(" ") ||
      d.notes_md !== source.notes_md);

  return (
    <Drawer label={`${source.title} details`} onClose={onClose} dirty={dirty}>
      <div className="flex items-center justify-between gap-2 border-b border-a-line px-4 py-2">
        <p className="truncate text-[14px] font-semibold">{source.title}</p>
        <div className="flex items-center">
          {source.url && (
            <a href={source.url} target="_blank" rel="noopener noreferrer" className="inline-flex size-8 items-center justify-center rounded-md text-a-muted hover:bg-a-hover" aria-label={`Open ${hostOf(source.url)}`} title={source.url}>
              <ExternalLink className="size-4" />
            </a>
          )}
          <CloseButton label="Close details" onClose={onClose} />
        </div>
      </div>

      <form
        className="space-y-3 p-4"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!d.title.trim()) return setProblem("The title can’t be empty.");
          const link = d.url.trim() ? safeUrl(d.url) : null;
          if (d.url.trim() && !link) return setProblem("That link isn’t a web address (http or https).");
          if (d.started_on && d.finished_on && d.finished_on < d.started_on) return setProblem("It can’t be finished before it was started.");
          setBusy(true);
          await onSave({
            title: d.title.trim(),
            author: d.author.trim(),
            kind: d.kind,
            url: link,
            status: d.status,
            rating: d.rating,
            started_on: d.started_on || null,
            finished_on: d.finished_on || null,
            tags: parseTags(d.tags),
            notes_md: d.notes_md,
          });
          setBusy(false);
        }}
      >
        <Field id="lib-title" label="Title">
          <Input id="lib-title" value={d.title} maxLength={300} onChange={(e) => set({ title: e.target.value })} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field id="lib-author" label="Author">
            <Input id="lib-author" value={d.author} maxLength={200} onChange={(e) => set({ author: e.target.value })} />
          </Field>
          <Field id="lib-kind" label="Kind">
            <Select id="lib-kind" value={d.kind} onChange={(e) => set({ kind: e.target.value as SourceKind })}>
              {KINDS.map((k) => (
                <option key={k.value} value={k.value}>
                  {k.label}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Field id="lib-url" label="Link" aside="Optional">
          <Input id="lib-url" value={d.url} onChange={(e) => set({ url: e.target.value })} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field id="lib-status" label="Shelf">
            <Select id="lib-status" value={d.status} onChange={(e) => set({ status: e.target.value as SourceStatus })}>
              {STATUSES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </Select>
          </Field>
          <div className="space-y-1.5">
            <p className="text-[12.5px] font-medium">Rating</p>
            <Stars value={d.rating} size="md" onChange={(rating) => set({ rating })} />
          </div>
          <Field id="lib-started" label="Started">
            <Input id="lib-started" type="date" value={d.started_on} onChange={(e) => set({ started_on: e.target.value })} />
          </Field>
          <Field id="lib-finished" label="Finished">
            <Input id="lib-finished" type="date" value={d.finished_on} onChange={(e) => set({ finished_on: e.target.value })} />
          </Field>
        </div>
        <Field id="lib-tags" label="Tags" hint="Like #systems #design">
          <Input id="lib-tags" value={d.tags} onChange={(e) => set({ tags: e.target.value })} />
        </Field>
        <Field id="lib-notes" label="Notes" aside="Markdown">
          <Textarea id="lib-notes" rows={4} value={d.notes_md} onChange={(e) => set({ notes_md: e.target.value })} />
        </Field>
        {problem && <ErrorText>{problem}</ErrorText>}
        <DrawerActions dirty={dirty}>
          <Button type="submit" busy={busy}>
            Save
          </Button>
          {confirm ? (
            <>
              <Button type="button" variant="danger" onClick={onDelete}>
                Delete{highlights.length ? ` with ${highlights.length} highlight${highlights.length === 1 ? "" : "s"}` : ""}
              </Button>
              <Button type="button" variant="ghost" onClick={() => setConfirm(false)}>
                Keep
              </Button>
            </>
          ) : (
            <Button type="button" variant="ghost" icon={<Trash2 className="size-3.5" />} onClick={() => setConfirm(true)}>
              Delete…
            </Button>
          )}
        </DrawerActions>
      </form>

      <section aria-label="Highlights" className="space-y-3 border-t border-a-line p-4">
        <h3 className="flex items-center gap-1.5 text-[13.5px] font-semibold">
          <Quote className="size-3.5" /> Highlights
        </h3>
        <form
          className="space-y-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!quote.trim()) return;
            if (await onAddHighlight({ quote: quote.trim(), location: location.trim(), note: note.trim() })) {
              setQuote("");
              setLocation("");
              setNote("");
            }
          }}
        >
          <Textarea id="hl-quote" aria-label="Highlight" rows={3} placeholder="A line worth keeping" value={quote} maxLength={5000} onChange={(e) => setQuote(e.target.value)} />
          <div className="flex gap-2">
            <Input id="hl-location" aria-label="Where" placeholder="p. 42, 12:30…" className="w-28" value={location} maxLength={60} onChange={(e) => setLocation(e.target.value)} />
            <Input id="hl-note" aria-label="Your note" placeholder="Your thought (optional)" className="min-w-0 flex-1" value={note} maxLength={5000} onChange={(e) => setNote(e.target.value)} />
            <Button type="submit" variant="secondary" disabled={!quote.trim()} reason="Paste or type the quote first">
              Keep
            </Button>
          </div>
        </form>
        {highlights.length === 0 ? (
          <p className="text-[12.5px] text-a-muted">None yet.</p>
        ) : (
          <ul className="space-y-2">
            {highlights.map((h) => (
              <li key={h.id} className="group rounded-lg bg-a-sunken px-3 py-2" data-highlight>
                <p className="text-[13px] leading-relaxed whitespace-pre-wrap">{h.quote}</p>
                <p className="mt-1 flex items-center gap-2 text-[11.5px] text-a-muted">
                  {h.location && <span>{h.location}</span>}
                  {h.note && <span className="min-w-0 flex-1 truncate">{h.note}</span>}
                  <button type="button" aria-label="Delete highlight" className="ml-auto text-a-faint opacity-0 group-hover:opacity-100 focus-visible:opacity-100 hover:text-a-bad pointer-coarse:opacity-100" onClick={() => onDeleteHighlight(h.id)}>
                    <Trash2 className="size-3.5" />
                  </button>
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </Drawer>
  );
}
