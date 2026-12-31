"use client";

import { ArrowLeft, BookOpen, CalendarHeart, Folder, Link2, NotebookPen, Pin, PinOff, Plus, Search, Trash2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ConflictError } from "@/lib/admin/content";
import { dropKept, keepUnsaved, peekKept } from "@/lib/admin/kept";
import { timeAgo } from "@/lib/admin/time";
import { todayIso } from "@/lib/os/dates";
import { deleteRow, insertRow, listAll, updateRow, type Note } from "@/lib/os/db";
import { dayRun } from "@/lib/os/cheer";
import { backlinks, filterNotes, findByTitle, folders, journalLookback, journalPrompt, journalTitle, snippet, type NoteFilter } from "@/lib/os/notes";
import { Shell } from "../admin-shell";
import { Button, cx, EmptyState, IconButton, Input, Kbd, Notice, Skeleton, useUnsavedGuard } from "../admin-ui";
import { GateNotice } from "../screens";
import { useToast } from "../toast";
import { useAdminGate } from "../use-admin-gate";
import { PageEditor } from "../editor";
import { OsProblem } from "./shared";

const sameFilter = (a: NoteFilter, b: NoteFilter) => a.kind === b.kind && (a.kind !== "folder" || (b.kind === "folder" && a.name === b.name));

export function NotesScreen() {
  const { screen, error: gateError } = useAdminGate(["ready"]);
  const { toast } = useToast();
  const [notes, setNotes] = useState<Note[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [filter, setFilter] = useState<NoteFilter>({ kind: "all" });
  const [query, setQuery] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);

  useEffect(() => {
    if (screen !== "ready") return;
    listAll("notes").then(setNotes, setError);
  }, [screen]);

  const create = useCallback(
    async (row: Partial<Note>) => {
      try {
        const created = await insertRow("notes", row);
        setNotes((ns) => [created, ...(ns ?? [])]);
        setOpenId(created.id);
        return created;
      } catch (e) {
        setError(e);
        return null;
      }
    },
    [],
  );

  const openJournal = useCallback(async () => {
    const day = todayIso();
    const existing = notes?.find((n) => n.journal_date === day);
    if (existing) return setOpenId(existing.id);
    await create({ title: journalTitle(day), journal_date: day });
  }, [notes, create]);

  /** Follow a [[link]]: open that note, or start it. */
  const follow = useCallback(
    async (title: string) => {
      const found = findByTitle(notes ?? [], title);
      if (found) setOpenId(found.id);
      else if (await create({ title, folder: filter.kind === "folder" ? filter.name : "" })) toast({ tone: "info", title: `Started “${title}”` });
    },
    [notes, create, filter, toast],
  );

  const onSaved = useCallback((saved: Note) => setNotes((ns) => ns?.map((n) => (n.id === saved.id ? saved : n)) ?? null), []);

  if (screen !== "ready") return <GateNotice screen={screen} error={gateError} />;

  const list = notes ? filterNotes(notes, filter, query) : null;
  const open = notes?.find((n) => n.id === openId) ?? null;
  const allFolders = notes ? folders(notes) : [];
  const nav: { filter: NoteFilter; label: string; icon: typeof Folder; count?: number }[] = [
    { filter: { kind: "all" }, label: "All notes", icon: NotebookPen, count: notes?.length },
    { filter: { kind: "pinned" }, label: "Pinned", icon: Pin, count: notes?.filter((n) => n.pinned).length },
    { filter: { kind: "journal" }, label: "Journal", icon: BookOpen, count: notes?.filter((n) => n.journal_date).length },
    ...allFolders.map((f) => ({ filter: { kind: "folder", name: f } as NoteFilter, label: f, icon: Folder, count: notes?.filter((n) => n.folder === f).length })),
  ];

  return (
    <Shell title="Notes" crumbs={[{ label: "Life" }]} wide>
      {/* The three panes leave no room for a big title; the page still has one for screen readers. */}
      <h1 className="sr-only">Notes</h1>
      <OsProblem error={error} />
      {/* With a note open, the folders step back to a strip of icons (Finder's parent column) so the note gets the room. */}
      <div
        className={cx(
          "grid min-h-[calc(100dvh-8rem)] content-start items-stretch overflow-hidden rounded-xl border border-a-line bg-a-panel shadow-a transition-[grid-template-columns] duration-200 motion-reduce:transition-none lg:content-stretch",
          open ? "lg:grid-cols-[56px_280px_minmax(0,1fr)]" : "lg:grid-cols-[190px_280px_minmax(0,1fr)]",
        )}
      >
        {/* Folders */}
        <nav aria-label="Note folders" data-folded={open ? "" : undefined} className={cx("border-a-line bg-a-sunken/50 p-2 lg:border-r", open ? "hidden lg:block" : "")}>
          <div className="mb-2 grid gap-1.5">
            <Button size="sm" icon={<Plus className="size-3.5" />} title={open ? "New note" : undefined} className={cx(open && "px-0")} onClick={() => create({ folder: filter.kind === "folder" ? filter.name : "" })}>
              <span className={cx(open && "sr-only")}>New note</span>
            </Button>
            <Button size="sm" variant="secondary" icon={<CalendarHeart className="size-3.5" />} title={open ? "Today’s journal" : undefined} className={cx(open && "px-0")} onClick={openJournal}>
              <span className={cx(open && "sr-only")}>Today’s journal</span>
            </Button>
          </div>
          <ul className="space-y-px">
            {nav.map((item) => (
              <li key={item.label + item.filter.kind}>
                <button
                  type="button"
                  aria-current={sameFilter(item.filter, filter) ? "page" : undefined}
                  onClick={() => setFilter(item.filter)}
                  title={open ? item.label : undefined}
                  className={cx(
                    "flex h-8 w-full items-center gap-2 rounded-md text-[13px] text-a-muted hover:bg-a-hover hover:text-a-text aria-[current=page]:bg-a-hover aria-[current=page]:font-medium aria-[current=page]:text-a-text",
                    open ? "justify-center" : "px-2",
                  )}
                >
                  <item.icon className="size-4 shrink-0" />
                  <span className={open ? "sr-only" : "flex-1 truncate text-left"}>{item.label}</span>
                  {item.count && !open ? <span className="text-[12px] text-a-faint tabular-nums">{item.count}</span> : null}
                </button>
              </li>
            ))}
          </ul>
        </nav>

        {/* List */}
        <div className={cx("flex min-w-0 flex-col border-a-line lg:border-r", open ? "hidden lg:flex" : "flex")}>
          <div className="relative border-b border-a-line p-2">
            <Search className="pointer-events-none absolute top-1/2 left-4.5 size-3.5 -translate-y-1/2 text-a-faint" aria-hidden />
            <Input type="search" aria-label="Search notes" placeholder="Search notes" value={query} onChange={(e) => setQuery(e.target.value)} className="pl-8" />
          </div>
          {!list ? (
            <div className="space-y-2 p-3">
              <Skeleton className="h-12" />
              <Skeleton className="h-12" />
            </div>
          ) : list.length === 0 ? (
            <EmptyState
              icon={<NotebookPen className="size-5" />}
              title={query ? "No matches" : "No notes here"}
              action={
                query ? (
                  <Button size="sm" variant="secondary" onClick={() => setQuery("")}>
                    Clear the search
                  </Button>
                ) : (
                  <Button size="sm" variant="secondary" icon={<Plus className="size-3.5" />} onClick={() => create({ folder: filter.kind === "folder" ? filter.name : "" })}>
                    New note
                  </Button>
                )
              }
            >
              {query ? "No note has that word." : "Notes you write here are yours alone."}
            </EmptyState>
          ) : (
            <ul className="flex-1 divide-y divide-a-line overflow-y-auto">
              {list.map((n) => (
                <li key={n.id}>
                  <button
                    type="button"
                    aria-current={n.id === openId ? "true" : undefined}
                    data-note={n.title}
                    onClick={() => setOpenId(n.id)}
                    className="block w-full px-3 py-2.5 text-left hover:bg-a-hover aria-[current=true]:bg-a-sunken"
                  >
                    <span className="flex items-center gap-1.5 text-[13px] font-medium">
                      {n.pinned && <Pin className="size-3 shrink-0 text-a-faint" aria-label="Pinned" />}
                      <span className="truncate">{n.title || "Untitled"}</span>
                    </span>
                    <span className="mt-0.5 block truncate text-[12px] text-a-muted">{snippet(n.body_md) || "No text yet"}</span>
                    <span className="mt-0.5 block text-[11.5px] text-a-faint">
                      {timeAgo(n.updated_at)}
                      {n.folder && ` · ${n.folder}`}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Editor */}
        <div className={cx("min-w-0", open ? "block" : "hidden lg:block")}>
          {open ? (
            <NoteEditor
              key={open.id}
              note={open}
              all={notes ?? []}
              folders={allFolders}
              onBack={() => setOpenId(null)}
              onSaved={onSaved}
              onFollow={follow}
              onOpen={setOpenId}
              onError={setError}
              onDelete={async () => {
                setOpenId(null);
                setNotes((ns) => ns?.filter((n) => n.id !== open.id) ?? null);
                try {
                  await deleteRow("notes", open.id);
                  toast({ tone: "ok", title: "Note deleted" });
                } catch (e) {
                  setNotes((ns) => [open, ...(ns ?? [])]);
                  setError(e);
                }
              }}
            />
          ) : (
            <JournalHome notes={notes} onWrite={openJournal} onOpen={setOpenId} />
          )}
        </div>
      </div>
    </Shell>
  );
}

type Draft = Pick<Note, "title" | "body_md" | "folder" | "tags" | "pinned">;
const draftOf = (n: Note): Draft => ({ title: n.title, body_md: n.body_md, folder: n.folder, tags: n.tags, pinned: n.pinned });

function NoteEditor({
  note,
  all,
  folders,
  onBack,
  onSaved,
  onFollow,
  onOpen,
  onError,
  onDelete,
}: {
  note: Note;
  all: Note[];
  folders: string[];
  onBack: () => void;
  onSaved: (n: Note) => void;
  onFollow: (title: string) => void;
  onOpen: (id: string) => void;
  onError: (e: unknown) => void;
  onDelete: () => void;
}) {
  // Edits that couldn't be saved when this note was last left come back.
  const keepKey = `note:${note.id}`;
  const [draft, setDraft] = useState<Draft>(() => peekKept<Draft>(keepKey) ?? draftOf(note));
  const [tagsText, setTagsText] = useState(() => draft.tags.join(", "));
  const [state, setState] = useState<"saved" | "dirty" | "saving" | "failed" | "conflict">(() => (peekKept(keepKey) ? "dirty" : "saved"));
  const [confirm, setConfirm] = useState(false);
  // The latest values, for saves started by timers and on leaving the note.
  const live = useRef({ draft, loadedAt: note.updated_at, saved: JSON.stringify(draftOf(note)) });
  useEffect(() => {
    live.current.draft = draft;
  }, [draft]);
  useEffect(() => dropKept(keepKey), [keepKey]); // this editor has it now

  const save = useCallback(async (): Promise<"saved" | "failed" | "conflict"> => {
    const l = live.current;
    const body = JSON.stringify(l.draft);
    if (body === l.saved) return "saved";
    setState("saving");
    try {
      const saved = await updateRow("notes", note.id, l.draft, l.loadedAt);
      l.loadedAt = saved.updated_at;
      l.saved = body;
      onSaved(saved);
      setState(JSON.stringify(live.current.draft) === body ? "saved" : "dirty");
      return "saved";
    } catch (e) {
      if (e instanceof ConflictError) {
        setState("conflict");
        return "conflict";
      }
      setState("failed");
      onError(e);
      return "failed";
    }
  }, [note.id, onSaved, onError]);
  const retry = useCallback(() => void save(), [save]);
  useUnsavedGuard(state === "dirty" || state === "saving" || state === "failed", retry);

  // Autosave 800 ms after typing stops, and when leaving the note. A save
  // that still fails on leaving is held for this tab (see kept.ts).
  useEffect(() => {
    if (JSON.stringify(draft) === live.current.saved || state === "conflict" || state === "failed") return;
    const t = setTimeout(save, 800);
    return () => clearTimeout(t);
  }, [draft, save, state]);
  useEffect(
    () => () => {
      void save().then((r) => r === "failed" && keepUnsaved(keepKey, live.current.draft, async () => (await save()) === "saved"));
    },
    [save, keepKey],
  );
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        save();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [save]);

  const edit = (patch: Partial<Draft>) => {
    setDraft((d) => ({ ...d, ...patch }));
    if (state !== "conflict") setState("dirty");
  };

  const titles = useMemo(() => all.filter((n) => n.id !== note.id && n.title).map((n) => n.title), [all, note.id]);
  const links = useMemo(() => backlinks({ ...note, title: draft.title }, all), [note, draft.title, all]);

  return (
    <article className="flex h-full flex-col">
      <header className="flex flex-wrap items-center gap-1 border-b border-a-line px-3 py-1.5">
        <IconButton label="Back to the list" className="lg:hidden" onClick={onBack}>
          <ArrowLeft className="size-4" />
        </IconButton>
        <span className={cx("ml-2 text-[12px]", state === "failed" || state === "conflict" ? "font-medium text-a-bad" : "text-a-faint")} aria-live="polite" data-save-state={state}>
          {state === "saving" ? "Saving…" : state === "dirty" ? "Unsaved" : state === "failed" || state === "conflict" ? "Not saved" : "Saved"}
        </span>
        {state === "failed" && (
          <Button size="sm" variant="secondary" className="ml-1.5" onClick={retry}>
            Try again
          </Button>
        )}
        <div className="ml-auto flex items-center gap-0.5">
          <IconButton label={draft.pinned ? "Unpin" : "Pin"} onClick={() => edit({ pinned: !draft.pinned })}>
            {draft.pinned ? <PinOff className="size-4" /> : <Pin className="size-4" />}
          </IconButton>
          {confirm ? (
            <span className="flex items-center gap-1">
              <Button variant="danger" size="sm" onClick={onDelete}>
                Delete note
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setConfirm(false)}>
                Keep
              </Button>
            </span>
          ) : (
            <IconButton label="Delete note…" onClick={() => setConfirm(true)}>
              <Trash2 className="size-4" />
            </IconButton>
          )}
        </div>
      </header>

      <div className="flex-1 overflow-y-auto px-6 py-5">
        {state === "conflict" && (
          <div className="mb-4">
            <Notice tone="warn" title="This note changed in another tab or device">
              Your edits here aren’t saved. Copy what you need, then reload the page to see the latest version.
            </Notice>
          </div>
        )}
        {note.journal_date && <p className="mb-1 text-[12px] font-medium text-a-muted">Journal</p>}
        <label htmlFor="note-title" className="sr-only">
          Title
        </label>
        <input
          id="note-title"
          value={draft.title}
          onChange={(e) => edit({ title: e.target.value })}
          placeholder="Untitled"
          autoFocus={!note.title}
          className="block w-full bg-transparent text-[24px] font-semibold tracking-[-0.02em] outline-none a-bare placeholder:text-a-faint"
        />
        <div className="mt-2 flex flex-wrap items-center gap-2 text-[12.5px]">
          <label className="flex items-center gap-1.5 text-a-muted">
            <Folder className="size-3.5" />
            <span className="sr-only">Folder</span>
            <input list="note-folders" value={draft.folder} onChange={(e) => edit({ folder: e.target.value.slice(0, 80) })} placeholder="No folder" className="w-32 bg-transparent outline-none a-bare placeholder:text-a-faint" />
          </label>
          <datalist id="note-folders">
            {folders.map((f) => (
              <option key={f} value={f} />
            ))}
          </datalist>
          <label className="flex min-w-0 flex-1 items-center gap-1.5 text-a-muted">
            <span aria-hidden>#</span>
            <span className="sr-only">Tags</span>
            <input
              value={tagsText}
              placeholder="tags, comma separated"
              onChange={(e) => {
                setTagsText(e.target.value);
                edit({ tags: [...new Set(e.target.value.split(",").map((t) => t.trim().replace(/^#/, "").toLowerCase()).filter(Boolean))] });
              }}
              className="min-w-0 flex-1 bg-transparent outline-none a-bare placeholder:text-a-faint"
            />
          </label>
        </div>

        <div className="mt-5">
          <PageEditor
            kind="note"
            label="Note"
            value={draft.body_md}
            onChange={(body_md) => edit({ body_md })}
            placeholder={note.journal_date && !draft.body_md.trim() ? journalPrompt(note.journal_date) : "Start writing, or type / for blocks"}
            titles={titles}
            onFollow={(title) => {
              save();
              onFollow(title);
            }}
            autoFocus={Boolean(note.title)}
          />
        </div>

        <section aria-label="Backlinks" className="mt-10 border-t border-a-line pt-4">
          <h2 className="mb-2 flex items-center gap-1.5 a-label">
            <Link2 className="size-3.5" /> Linked from {links.length ? `(${links.length})` : ""}
          </h2>
          {links.length === 0 ? (
            <p className="text-[12.5px] text-a-faint">
              No notes link here yet. Write <code>[[{draft.title || "This title"}]]</code> in another note.
            </p>
          ) : (
            <ul className="space-y-1">
              {links.map((n) => (
                <li key={n.id}>
                  <button type="button" onClick={() => (save(), onOpen(n.id))} className="text-left text-[13px] text-a-accent hover:underline">
                    {n.title || "Untitled"}
                  </button>
                  <span className="ml-2 text-[12px] text-a-faint">{snippet(n.body_md, 80)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
        <p className="mt-6 text-[12px] text-a-faint">
          Saves automatically · <Kbd>Ctrl</Kbd> <Kbd>S</Kbd> saves now
        </p>
      </div>
    </article>
  );
}

/** What the editor side shows with no note open: the journal, a prompt for today, and entries worth looking back on. */
function JournalHome({ notes, onWrite, onOpen }: { notes: Note[] | null; onWrite: () => void; onOpen: (id: string) => void }) {
  const today = todayIso();
  const written = (notes ?? []).filter((n) => n.journal_date && n.body_md.trim());
  const run = dayRun(
    written.map((n) => n.journal_date!),
    today,
  );
  const wroteToday = written.some((n) => n.journal_date === today);
  const back = journalLookback(notes ?? [], today);
  const rhythm = wroteToday
    ? run.current > 1
      ? `You’ve written ${run.current} days in a row.`
      : "You’ve written today."
    : run.current > 0
      ? `${run.current} ${run.current === 1 ? "day" : "days"} in a row so far. Today keeps it going.`
      : written.length
        ? "Pick it up again whenever you like. A line is enough."
        : "A few lines a day add up to something you’ll love reading later.";
  return (
    <div className="mx-auto flex h-full max-w-lg flex-col justify-center gap-6 px-6 py-10" data-testid="journal-home">
      <section className="space-y-3">
        <p className="flex items-center gap-1.5 text-[12px] font-medium text-a-muted">
          <CalendarHeart className="size-3.5" /> Journal
        </p>
        <p className="text-[20px] leading-snug font-semibold tracking-[-0.01em]" data-testid="journal-prompt">
          {journalPrompt(today)}
        </p>
        <p className="text-[13px] text-a-muted" data-testid="journal-rhythm">
          {rhythm}
        </p>
        <Button icon={<NotebookPen className="size-4" />} onClick={onWrite}>
          {wroteToday ? "Open today’s entry" : "Write today’s entry"}
        </Button>
      </section>
      {back.length > 0 && (
        <section aria-labelledby="look-back-h" className="space-y-2">
          <h2 id="look-back-h" className="a-label">
            Looking back
          </h2>
          <ul className="space-y-1.5" data-testid="journal-lookback">
            {back.map(({ label, note }) => (
              <li key={note.id}>
                <button type="button" onClick={() => onOpen(note.id)} className="block w-full rounded-lg border border-a-line bg-a-panel px-3 py-2 text-left hover:bg-a-hover">
                  <span className="block text-[12px] font-medium text-a-muted">{label}</span>
                  <span className="mt-0.5 line-clamp-2 block text-[13px] text-a-muted">{snippet(note.body_md)}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <p className="text-[12px] text-a-faint">
        Or pick a note on the left. Link notes with <code>[[Note title]]</code>.
      </p>
    </div>
  );
}
