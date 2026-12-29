"use client";

import { CalendarHeart, Check, ImagePlus, Pencil, Plus, Sparkles, Trash2, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { deleteRow, insertRow, updateRow } from "@/lib/os/db";
import { fileUrls, prepare, removeFile, topFolder, upload } from "@/lib/os/drive-store";
import { MAX_FILE } from "@/lib/os/drive";
import { byMonth, daysBetween, formatDay, fromNow, MAX_PHOTOS, onThisDay, sortAhead, yearsAgo, type LookingForward, type Memory } from "@/lib/os/memories";
import { dayKey } from "@/lib/os/mind";
import { Button, Card, cx, Field, Input, Skeleton, Textarea } from "../../admin-ui";
import { OsProblem } from "../shared";
import { MindPage, useRows } from "./shared";

export function MemoriesScreen() {
  return (
    <MindPage title="Memories" description="Moments worth keeping, so the good ones don’t fade. They come back on the same day in later years, next to the things you’re looking forward to.">
      {() => <Memories />}
    </MindPage>
  );
}


/** Signed links for the photos on screen, fetched in one request whenever the set changes. */
function usePhotoUrls(ids: string[]) {
  const key = [...new Set(ids)].sort().join(",");
  const [urls, setUrls] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!key) return;
    let live = true;
    fileUrls(key.split(",")).then((u) => live && setUrls((x) => ({ ...x, ...u })), () => {});
    return () => {
      live = false;
    };
  }, [key]);
  return urls;
}

type Draft = { day: string; title: string; body: string; aheadId?: string };

function Memories() {
  const [memories, setMemories, loadError] = useRows("memories", true);
  const [ahead, setAhead, aheadError] = useRows("looking_forward", true);
  const [error, setError] = useState<unknown>(null);
  const [today] = useState(() => dayKey(new Date()));
  const [draft, setDraft] = useState<Draft | null>(null);
  const formRef = useRef<HTMLDivElement>(null);
  const all = useMemo(() => memories ?? [], [memories]);
  const past = onThisDay(all, today);
  const photoUrls = usePhotoUrls(all.flatMap((m) => m.photo_ids.slice(0, 6)));

  if (memories === null || ahead === null) return <Skeleton className="h-60" />;

  const startFrom = (item: LookingForward) => {
    setDraft({ day: item.day && item.day <= today ? item.day : today, title: item.title, body: "", aheadId: item.id });
    requestAnimationFrame(() => formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="min-w-0 space-y-4">
        <OsProblem error={error ?? loadError ?? aheadError} />

        {past.length > 0 && (
          <Card title="On this day" description={`${past.length === 1 ? "A memory" : `${past.length} memories`} from ${formatDay(today, today, false)} in earlier years.`}>
            <ul className="space-y-3" data-testid="on-this-day">
              {past.map((m) => (
                <li key={m.id} className="a-pop rounded-lg bg-a-accent-soft/40 px-3 py-2.5">
                  <p className="text-[11.5px] font-semibold tracking-wide text-a-muted uppercase">{yearsAgo(m.yearsAgo)}</p>
                  <p className="text-[14px] font-medium">{m.title}</p>
                  {m.body && <p className="mt-0.5 line-clamp-3 text-[13px] whitespace-pre-wrap text-a-muted">{m.body}</p>}
                  <Photos ids={m.photo_ids} urls={photoUrls} small />
                </li>
              ))}
            </ul>
          </Card>
        )}

        <div ref={formRef} className="scroll-mt-20">
          <MemoryForm
            key={draft ? `${draft.aheadId ?? "new"}-${draft.title}` : "blank"}
            draft={draft ?? { day: today, title: "", body: "" }}
            today={today}
            onCancel={draft ? () => setDraft(null) : undefined}
            onSaved={async (m) => {
              setMemories((xs) => [m, ...(xs ?? [])]);
              if (draft?.aheadId) {
                try {
                  const saved = (await updateRow("looking_forward", draft.aheadId, { memory_id: m.id, done_at: new Date().toISOString() })) as LookingForward;
                  setAhead((xs) => xs?.map((x) => (x.id === saved.id ? saved : x)) ?? null);
                } catch (e) {
                  setError(e);
                }
              }
              setDraft(null);
            }}
            onError={setError}
          />
        </div>

        {all.length === 0 ? (
          <p className="rounded-xl border border-dashed border-a-line px-4 py-8 text-center text-[13px] text-a-muted">
            Your first memory could be small: a meal, a walk, a conversation you don’t want to forget.
          </p>
        ) : (
          <div className="space-y-5" data-testid="timeline">
            {byMonth(all).map(([month, list]) => (
              <section key={month} aria-label={month}>
                <h2 className="mb-2 a-label">{month}</h2>
                <ul className="space-y-3">
                  {list.map((m) => (
                    <MemoryCard
                      key={m.id}
                      memory={m}
                      today={today}
                      urls={photoUrls}
                      onSaved={(saved) => setMemories((xs) => xs?.map((x) => (x.id === saved.id ? saved : x)) ?? null)}
                      onRemoved={(id) => setMemories((xs) => xs?.filter((x) => x.id !== id) ?? null)}
                      onError={setError}
                    />
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
      </div>

      <LookingForwardCard items={ahead} memories={all} today={today} onChange={setAhead} onMakeMemory={startFrom} onError={setError} />
    </div>
  );
}

type Pending = { key: string; file: File; preview: string };

function MemoryForm({ draft, today, onSaved, onCancel, onError }: { draft: Draft; today: string; onSaved: (m: Memory) => void; onCancel?: () => void; onError: (e: unknown) => void }) {
  const [day, setDay] = useState(draft.day);
  const [title, setTitle] = useState(draft.title);
  const [body, setBody] = useState(draft.body);
  const [photos, setPhotos] = useState<Pending[]>([]);
  const [progress, setProgress] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const picker = useRef<HTMLInputElement>(null);

  // Previews are local object URLs: let them go when they leave.
  const previews = useRef(new Set<string>());
  useEffect(() => {
    const all = previews.current;
    return () => all.forEach((u) => URL.revokeObjectURL(u));
  }, []);

  const addPhotos = (list: File[]) => {
    const images = list.filter((f) => f.type.startsWith("image/"));
    const fits = images.filter((f) => f.size <= MAX_FILE).slice(0, MAX_PHOTOS - photos.length);
    setNote(images.length < list.length ? "Only photos can be added here; put other files in Drive." : fits.length < images.length ? `Up to ${MAX_PHOTOS} photos, 50 MB each.` : null);
    setPhotos((p) => [
      ...p,
      ...fits.map((file, i) => {
        const preview = URL.createObjectURL(file);
        previews.current.add(preview);
        return { key: `${Date.now()}-${i}`, file, preview };
      }),
    ]);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || progress) return;
    const ids: string[] = [];
    try {
      if (photos.length) {
        setProgress(`Uploading photo 1 of ${photos.length}…`);
        const folder = await topFolder("Memories");
        for (const [i, p] of photos.entries()) {
          setProgress(`Uploading photo ${i + 1} of ${photos.length}…`);
          ids.push((await upload(await prepare(p.file, true), folder, `${day} ${title.trim().slice(0, 60)} ${i + 1}${p.file.name.match(/\.[^.]+$/)?.[0] ?? ""}`.replace(/[/\\]/g, "-"))).id);
        }
      }
      setProgress("Saving…");
      const m = (await insertRow("memories", { day, title: title.trim(), body: body.trim(), photo_ids: ids })) as Memory;
      onSaved(m);
      setTitle("");
      setBody("");
      setPhotos([]);
    } catch (err) {
      // Don't leave photos behind for a memory that wasn't saved.
      await Promise.all(ids.map((id) => removeFile(id).catch(() => {})));
      onError(err);
    } finally {
      setProgress(null);
    }
  };

  return (
    <Card title={draft.aheadId ? "Keep it as a memory" : "Add a memory"} actions={onCancel && <Button variant="ghost" size="sm" onClick={onCancel}>Cancel</Button>}>
      <form className="space-y-3" onSubmit={save} aria-label="Add a memory">
        <div className="grid gap-3 sm:grid-cols-[10rem_1fr]">
          <Field id="m-day" label="When">
            <Input id="m-day" type="date" value={day} max={today} onChange={(e) => setDay(e.target.value || today)} />
          </Field>
          <Field id="m-title" label="What happened">
            <Input id="m-title" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} placeholder="Sunday swim in the lake" />
          </Field>
        </div>
        <Field id="m-body" label="Anything you want to remember" hint="Who was there, how it felt, a detail you’d otherwise lose.">
          <Textarea id="m-body" rows={3} maxLength={20000} value={body} onChange={(e) => setBody(e.target.value)} />
        </Field>
        {photos.length > 0 && (
          <ul className="flex flex-wrap gap-2" data-testid="pending-photos">
            {photos.map((p) => (
              <li key={p.key} className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element -- local preview */}
                <img src={p.preview} alt="" className="size-20 rounded-lg object-cover" />
                <button
                  type="button"
                  aria-label={`Remove ${p.file.name}`}
                  onClick={() => setPhotos((xs) => xs.filter((x) => x.key !== p.key))}
                  className="absolute -top-1.5 -right-1.5 grid size-5 place-items-center rounded-full bg-a-text text-a-panel pointer-coarse:size-7"
                >
                  <X className="size-3" />
                </button>
              </li>
            ))}
          </ul>
        )}
        {note && <p className="text-[12.5px] text-a-warn">{note}</p>}
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" disabled={!title.trim()} busy={Boolean(progress)} icon={<Plus className="size-3.5" />}>
            Save memory
          </Button>
          <Button type="button" variant="secondary" icon={<ImagePlus className="size-3.5" />} onClick={() => picker.current?.click()} disabled={photos.length >= MAX_PHOTOS || Boolean(progress)} reason="That’s the most photos one memory holds">
            Add photos
          </Button>
          <input
            ref={picker}
            type="file"
            accept="image/*"
            multiple
            hidden
            data-testid="memory-photos"
            onChange={(e) => {
              const list = [...(e.target.files ?? [])];
              e.target.value = "";
              addPhotos(list);
            }}
          />
          {progress && (
            <span className="text-[12.5px] text-a-muted" aria-live="polite">
              {progress}
            </span>
          )}
        </div>
        <p className="text-[12px] text-a-faint">Photos go to Drive → Memories, shrunk to save space, without location data.</p>
      </form>
    </Card>
  );
}

function Photos({ ids, urls, small }: { ids: string[]; urls: Record<string, string>; small?: boolean }) {
  const shown = ids.filter((id) => urls[id]);
  if (!shown.length) return null;
  return (
    <ul className={cx("mt-2 grid gap-1.5", small ? "grid-cols-[repeat(auto-fill,minmax(4.5rem,1fr))]" : "grid-cols-[repeat(auto-fill,minmax(7rem,1fr))]")} data-testid="photos">
      {shown.slice(0, 6).map((id) => (
        <li key={id}>
          <a href={urls[id]} target="_blank" rel="noopener noreferrer" className="block overflow-hidden rounded-lg">
            {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL */}
            <img src={urls[id]} alt="" loading="lazy" className="aspect-square w-full object-cover transition-transform hover:scale-105" />
          </a>
        </li>
      ))}
      {shown.length > 6 && <li className="grid aspect-square place-items-center rounded-lg bg-a-sunken text-[12px] text-a-muted">+{shown.length - 6}</li>}
    </ul>
  );
}

function MemoryCard({ memory: m, today, urls, onSaved, onRemoved, onError }: { memory: Memory; today: string; urls: Record<string, string>; onSaved: (m: Memory) => void; onRemoved: (id: string) => void; onError: (e: unknown) => void }) {
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [withPhotos, setWithPhotos] = useState(true);
  const [title, setTitle] = useState(m.title);
  const [body, setBody] = useState(m.body);
  const [day, setDay] = useState(m.day);

  const remove = async () => {
    try {
      if (withPhotos) for (const id of m.photo_ids) await removeFile(id).catch(() => {});
      await deleteRow("memories", m.id);
      onRemoved(m.id);
    } catch (e) {
      onError(e);
    }
  };

  return (
    <li className="a-card p-4" data-memory={m.title}>
      {editing ? (
        <form
          className="space-y-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!title.trim()) return;
            try {
              onSaved((await updateRow("memories", m.id, { title: title.trim(), body: body.trim(), day })) as Memory);
              setEditing(false);
            } catch (err) {
              onError(err);
            }
          }}
        >
          <div className="grid gap-2 sm:grid-cols-[10rem_1fr]">
            <Input type="date" aria-label="When" value={day} onChange={(e) => e.target.value && setDay(e.target.value)} />
            <Input aria-label="Title" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <Textarea aria-label="Memory" rows={3} maxLength={20000} value={body} onChange={(e) => setBody(e.target.value)} />
          <div className="flex gap-2">
            <Button type="submit" size="sm" disabled={!title.trim()} reason="Give the memory a title first">
              Save
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(false)}>
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <>
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-[12px] text-a-muted">{formatDay(m.day, today)}</p>
              <h3 className="text-[15px] font-semibold">{m.title}</h3>
            </div>
            <button type="button" aria-label={`Edit ${m.title}`} onClick={() => setEditing(true)} className="grid size-7 place-items-center rounded-md text-a-faint hover:bg-a-hover hover:text-a-text pointer-coarse:size-9">
              <Pencil className="size-3.5" />
            </button>
            <button type="button" aria-label={`Delete ${m.title}`} onClick={() => setConfirm(true)} className="grid size-7 place-items-center rounded-md text-a-faint hover:bg-a-hover hover:text-a-text pointer-coarse:size-9">
              <Trash2 className="size-3.5" />
            </button>
          </div>
          {m.body && <p className="mt-1.5 text-[13.5px] whitespace-pre-wrap">{m.body}</p>}
          <Photos ids={m.photo_ids} urls={urls} />
        </>
      )}
      {confirm && (
        <div className="a-pop mt-3 flex flex-wrap items-center gap-3 rounded-lg bg-a-sunken px-3 py-2 text-[12.5px]">
          <span>Delete this memory?</span>
          {m.photo_ids.length > 0 && (
            <label className="flex items-center gap-1.5">
              <input type="checkbox" checked={withPhotos} onChange={(e) => setWithPhotos(e.target.checked)} />
              Also delete its {m.photo_ids.length === 1 ? "photo" : `${m.photo_ids.length} photos`} from Drive
            </label>
          )}
          <Button size="sm" variant="danger" onClick={remove}>
            Delete
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setConfirm(false)}>
            Keep
          </Button>
        </div>
      )}
    </li>
  );
}

function LookingForwardCard({ items, memories, today, onChange, onMakeMemory, onError }: { items: LookingForward[]; memories: Memory[]; today: string; onChange: (f: (xs: LookingForward[] | null) => LookingForward[] | null) => void; onMakeMemory: (item: LookingForward) => void; onError: (e: unknown) => void }) {
  const [title, setTitle] = useState("");
  const [day, setDay] = useState("");
  const sorted = sortAhead(items);

  const patch = async (item: LookingForward, p: Partial<LookingForward>) => {
    try {
      const saved = (await updateRow("looking_forward", item.id, p)) as LookingForward;
      onChange((xs) => xs?.map((x) => (x.id === saved.id ? saved : x)) ?? null);
    } catch (e) {
      onError(e);
    }
  };

  return (
    <Card title="Looking forward to" description="Something ahead, however small, is good for the mood. Dates count down." className="lg:sticky lg:top-16">
      <form
        className="space-y-2"
        aria-label="Something to look forward to"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!title.trim()) return;
          try {
            const row = (await insertRow("looking_forward", { title: title.trim(), day: day || null })) as LookingForward;
            onChange((xs) => [row, ...(xs ?? [])]);
            setTitle("");
            setDay("");
          } catch (err) {
            onError(err);
          }
        }}
      >
        <Input aria-label="Looking forward to" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} placeholder="Dinner with Sam, the new album…" />
        <div className="flex gap-2">
          <Input type="date" aria-label="When (optional)" value={day} onChange={(e) => setDay(e.target.value)} className="flex-1" />
          <Button type="submit" variant="secondary" disabled={!title.trim()} reason="Give the memory a title first" icon={<Plus className="size-3.5" />}>
            Add
          </Button>
        </div>
      </form>
      <ul className="mt-3 space-y-1" data-testid="ahead">
        {sorted.map((x) => {
          const days = x.day ? daysBetween(today, x.day) : null;
          const memory = x.memory_id ? memories.find((m) => m.id === x.memory_id) : undefined;
          return (
            <li key={x.id} className={cx("group flex items-start gap-2 rounded-lg px-1.5 py-1.5", x.done_at && "opacity-60")} data-ahead={x.title}>
              <button
                type="button"
                role="checkbox"
                aria-checked={Boolean(x.done_at)}
                aria-label={`${x.title} happened`}
                onClick={() => patch(x, { done_at: x.done_at ? null : new Date().toISOString() })}
                className={cx("mt-0.5 grid size-4.5 shrink-0 place-items-center rounded-full border pointer-coarse:size-6", x.done_at ? "border-a-ok bg-a-ok text-a-panel" : "border-a-line-strong")}
              >
                {x.done_at && <Check className="size-3" />}
              </button>
              <div className="min-w-0 flex-1 text-[13px]">
                <p className={cx(x.done_at && "line-through")}>{x.title}</p>
                {days !== null && !x.done_at && (
                  <p className={cx("text-[12px]", days <= 7 && days >= 0 ? "font-medium text-a-accent" : "text-a-muted")}>
                    <CalendarHeart className="mr-1 inline size-3" aria-hidden />
                    {days < 0 ? `${formatDay(x.day!, today)} · did it happen?` : fromNow(days)}
                  </p>
                )}
                {x.done_at && !memory && (
                  <button type="button" onClick={() => onMakeMemory(x)} className="mt-0.5 flex items-center gap-1 text-[12px] text-a-accent hover:underline">
                    <Sparkles className="size-3" /> Keep it as a memory
                  </button>
                )}
                {memory && <p className="text-[12px] text-a-muted">Kept as a memory</p>}
              </div>
              <button
                type="button"
                aria-label={`Delete ${x.title}`}
                onClick={async () => {
                  onChange((xs) => xs?.filter((y) => y.id !== x.id) ?? null);
                  try {
                    await deleteRow("looking_forward", x.id);
                  } catch (e) {
                    onChange((xs) => [x, ...(xs ?? [])]);
                    onError(e);
                  }
                }}
                className="grid size-6 place-items-center rounded-md text-a-faint opacity-0 group-hover:opacity-100 hover:bg-a-hover focus:opacity-100 pointer-coarse:size-8 pointer-coarse:opacity-100"
              >
                <Trash2 className="size-3.5" />
              </button>
            </li>
          );
        })}
      </ul>
      {sorted.length === 0 && <p className="mt-3 text-[12.5px] text-a-muted">Nothing yet. A trip, a film, seeing someone, a quiet Sunday.</p>}
    </Card>
  );
}
