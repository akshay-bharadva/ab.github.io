"use client";

import { ChevronRight, Columns3, Download, ExternalLink, File, FileText, Film, Folder as FolderIcon, FolderPlus, Image as ImageIcon, LayoutGrid, Loader2, Music, Search, Trash2, Upload, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { deleteRow, insertRow, listRows, updateRow } from "@/lib/os/db";
import { FREE_STORAGE, folderPath, formatBytes, kindOf, matchesFile, MAX_FILE, uniqueName, usage, type DriveFile, type FileKind, type Folder } from "@/lib/os/drive";
import { fileUrl, fileUrls, prepare, removeFile, upload } from "@/lib/os/drive-store";
import { Shell } from "../admin-shell";
import { Button, cx, Drawer, DrawerHead, EmptyState, IconButton, Input, PageHead, Select, Skeleton, Textarea, Toggle, useSaveStatus } from "../admin-ui";
import { GateNotice } from "../screens";
import { useToast } from "../toast";
import { useAdminGate } from "../use-admin-gate";
import { DriveColumns } from "./drive-columns";
import { OsProblem } from "./shared";

const ICON: Record<FileKind, typeof File> = { image: ImageIcon, pdf: FileText, video: Film, audio: Music, text: FileText, other: File };
const fmtDate = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const SHRINK_KEY = "drive-shrink-photos";
const VIEW_KEY = "drive-view";
type View = "columns" | "icons";

type Job = { key: string; name: string; state: "waiting" | "uploading" | "failed"; error?: string };

export function DriveScreen() {
  const { screen, error: gateError } = useAdminGate(["ready"]);
  const { toast } = useToast();
  const [files, setFiles] = useState<DriveFile[] | null>(null);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [error, setError] = useState<unknown>(null);
  const [here, setHere] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [shrink, setShrink] = useState(() => (typeof localStorage === "undefined" ? true : localStorage.getItem(SHRINK_KEY) !== "0"));
  const [view, setView] = useState<View>(() => (typeof localStorage !== "undefined" && localStorage.getItem(VIEW_KEY) === "icons" ? "icons" : "columns"));
  const [dragging, setDragging] = useState(false);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [renaming, setRenaming] = useState<string | null>(null);
  const picker = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (screen !== "ready") return;
    let live = true;
    Promise.all([listRows("files"), listRows("folders")]).then(([f, d]) => {
      if (!live) return;
      setFiles(f);
      setFolders(d);
    }, (e) => live && setError(e));
    return () => {
      live = false;
    };
  }, [screen]);

  const searching = query.trim() !== "";
  const visibleFolders = searching ? [] : folders.filter((f) => f.parent_id === here).sort((a, b) => a.name.localeCompare(b.name));
  const visibleFiles = useMemo(
    () => (files ?? []).filter((f) => (searching ? matchesFile(f, query) : f.folder_id === here)).sort((a, b) => b.created_at.localeCompare(a.created_at)),
    [files, here, query, searching],
  );
  const { used, share } = usage(files ?? []);
  const open = files?.find((f) => f.id === openId) ?? null;

  // Thumbnails for the images on screen: one request for all their links.
  const imageIds = visibleFiles.filter((f) => f.status === "ready" && kindOf(f) === "image" && !thumbs[f.id]).map((f) => f.id).slice(0, 60).join(",");
  useEffect(() => {
    if (!imageIds) return;
    let live = true;
    fileUrls(imageIds.split(","))
      .then((urls) => live && setThumbs((t) => ({ ...t, ...urls })))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [imageIds]);

  if (screen !== "ready") return <GateNotice screen={screen} error={gateError} />;

  const send = async (list: File[]) => {
    const tooBig = list.filter((f) => f.size > MAX_FILE);
    if (tooBig.length) toast({ tone: "bad", title: `${tooBig.length === 1 ? tooBig[0].name + " is" : `${tooBig.length} files are`} over 50 MB`, body: "The free storage plan takes files up to 50 MB each." });
    const queue = list.filter((f) => f.size <= MAX_FILE).map((file, i) => ({ file, key: `${Date.now()}-${i}-${file.name}` }));
    setJobs((j) => [...j, ...queue.map((q) => ({ key: q.key, name: q.file.name, state: "waiting" as const }))]);
    const folder = here;
    const taken = new Set((files ?? []).filter((f) => f.folder_id === folder).map((f) => f.name));
    for (const q of queue) {
      setJobs((j) => j.map((x) => (x.key === q.key ? { ...x, state: "uploading" } : x)));
      try {
        const p = await prepare(q.file, shrink);
        const name = uniqueName(p.name, taken);
        taken.add(name);
        const saved = await upload(p, folder, name);
        setFiles((xs) => [saved, ...(xs ?? [])]);
        setJobs((j) => j.filter((x) => x.key !== q.key));
      } catch (e) {
        setJobs((j) => j.map((x) => (x.key === q.key ? { ...x, state: "failed", error: e instanceof Error ? e.message : String(e) } : x)));
      }
    }
  };

  const newFolder = async () => {
    const name = uniqueName("New folder", folders.filter((f) => f.parent_id === here).map((f) => f.name));
    try {
      const f = (await insertRow("folders", { name, parent_id: here })) as Folder;
      setFolders((xs) => [...xs, f]);
      setRenaming(f.id);
    } catch (e) {
      setError(e);
    }
  };
  return (
    <Shell title="Drive" crumbs={[{ label: "Life" }]} wide>
      <div
        className={"relative grid items-start gap-6"}
        onDragOver={(e) => {
          if (![...e.dataTransfer.types].includes("Files")) return;
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={(e) => e.currentTarget === e.target && setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          if (e.dataTransfer.files.length) send([...e.dataTransfer.files]);
        }}
      >
        {dragging && (
          <div className="pointer-events-none absolute inset-0 z-10 grid place-items-center rounded-xl border-2 border-dashed border-a-accent bg-a-accent-soft/60 text-[14px] font-medium text-a-accent">
            Drop to upload here
          </div>
        )}
        <div className="min-w-0 space-y-4">
          <PageHead
            className="mb-2"
            title="Drive"
            lede="Files and photos, private to you. Drag them onto the page to upload."
            actions={
              <div className="relative w-64 max-w-full">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-a-faint" />
                <Input aria-label="Search files" placeholder="Search all files" value={query} onChange={(e) => setQuery(e.target.value)} className="pl-8" />
              </div>
            }
          >
            <div className="mt-6 flex flex-wrap items-center gap-3 border-y border-a-line py-3 text-[12.5px] text-a-muted" data-testid="usage">
              <span className="a-serif text-[30px] leading-none text-a-text tabular-nums">{formatBytes(used)}</span>
              <span>of {formatBytes(FREE_STORAGE)} used</span>
              <span className="h-1.5 w-40 overflow-hidden rounded-full bg-a-sunken" aria-hidden>
                <span className={cx("block h-full rounded-full", share > 0.9 ? "bg-a-bad" : share > 0.75 ? "bg-a-warn" : "bg-a-text")} style={{ width: `${Math.min(100, Math.max(share * 100, used ? 1 : 0))}%` }} />
              </span>
              <div className="ml-auto w-72 max-w-full">
                <Toggle
                  id="drive-shrink"
                  checked={shrink}
                  onChange={(v) => {
                    setShrink(v);
                    localStorage.setItem(SHRINK_KEY, v ? "1" : "0");
                  }}
                  label="Shrink big photos"
                  hint="Longest side 2000 px, as WebP, without hidden data such as location."
                />
              </div>
            </div>
          </PageHead>
          <OsProblem error={error} />
          {share > 0.9 && <p className="text-[12.5px] text-a-bad">Storage is nearly full. Delete files you don’t need, or keep big videos elsewhere.</p>}

          <div className="flex flex-wrap items-center gap-2">
            <nav aria-label="Folder" className="mr-auto flex min-w-0 flex-wrap items-center gap-0.5 text-[13px]" data-testid="crumbs">
              {searching ? (
                <span className="text-a-muted">Results for “{query.trim()}”</span>
              ) : (
                [{ id: null as string | null, name: "Drive" }, ...folderPath(folders, here)].map((f, i, all) => (
                  <span key={f.id ?? "root"} className="flex items-center gap-0.5">
                    {i > 0 && <ChevronRight className="size-3.5 text-a-faint" aria-hidden />}
                    {i === all.length - 1 ? (
                      <span className="px-1 font-medium">{f.name}</span>
                    ) : (
                      <button type="button" className="rounded px-1 text-a-muted hover:bg-a-hover hover:text-a-text" onClick={() => setHere(f.id)}>
                        {f.name}
                      </button>
                    )}
                  </span>
                ))
              )}
            </nav>
            {!searching && (
              <div role="radiogroup" aria-label="View" className="flex rounded-full border border-a-line bg-a-sunken p-0.5">
                {([
                  ["columns", "Columns", Columns3],
                  ["icons", "Icons", LayoutGrid],
                ] as const).map(([v, label, Icon]) => (
                  <button
                    key={v}
                    type="button"
                    role="radio"
                    aria-checked={view === v}
                    title={label}
                    onClick={() => {
                      setView(v);
                      localStorage.setItem(VIEW_KEY, v);
                    }}
                    className="flex h-6 w-8 items-center justify-center rounded-full text-a-faint hover:text-a-text aria-checked:bg-a-panel aria-checked:text-a-text aria-checked:shadow-sm pointer-coarse:h-8 pointer-coarse:w-10"
                  >
                    <Icon className="size-3.5" aria-hidden />
                    <span className="sr-only">{label}</span>
                  </button>
                ))}
              </div>
            )}
            {!searching && (
              <Button variant="secondary" size="sm" icon={<FolderPlus className="size-3.5" />} onClick={newFolder}>
                New folder
              </Button>
            )}
            <Button size="sm" icon={<Upload className="size-3.5" />} onClick={() => picker.current?.click()} disabled={searching} reason="Clear the search to upload into this folder">
              Upload
            </Button>
            <input
              ref={picker}
              type="file"
              multiple
              hidden
              data-testid="picker"
              onChange={(e) => {
                const list = [...(e.target.files ?? [])];
                e.target.value = "";
                if (list.length) send(list);
              }}
            />
          </div>

          {jobs.length > 0 && (
            <ul className="space-y-1 a-card p-2 text-[12.5px]" data-testid="jobs" aria-live="polite">
              {jobs.map((j) => (
                <li key={j.key} className="flex items-center gap-2 px-1">
                  {j.state === "failed" ? <X className="size-3.5 text-a-bad" /> : <Loader2 className={cx("size-3.5 text-a-muted", j.state === "uploading" && "animate-spin")} />}
                  <span className="min-w-0 flex-1 truncate">{j.name}</span>
                  <span className={cx(j.state === "failed" ? "text-a-bad" : "text-a-muted")}>{j.state === "failed" ? j.error : j.state === "uploading" ? "Uploading…" : "Waiting"}</span>
                  {j.state === "failed" && (
                    <IconButton label={`Dismiss ${j.name}`} onClick={() => setJobs((x) => x.filter((y) => y.key !== j.key))}>
                      <X className="size-3.5" />
                    </IconButton>
                  )}
                </li>
              ))}
            </ul>
          )}

          {files === null ? (
            <Skeleton className="h-48" />
          ) : view === "columns" && !searching && (folders.length > 0 || files.length > 0) ? (
            <DriveColumns
              folders={folders}
              files={files}
              here={here}
              openId={openId}
              onFolder={(id) => {
                setHere(id);
                // A file stays open only while its folder is still on screen.
                if (open && open.folder_id !== id && !folderPath(folders, id).some((f) => f.id === open.folder_id) && open.folder_id !== null) setOpenId(null);
              }}
              onFile={(id, folder) => {
                setHere(folder);
                setOpenId(id);
              }}
            />
          ) : visibleFolders.length + visibleFiles.length === 0 ? (
            <EmptyState icon={<Upload className="size-5" />} title={searching ? "No files match" : here ? "This folder is empty" : "Nothing here yet"} action={searching ? <Button size="sm" variant="secondary" onClick={() => setQuery("")}>Clear the search</Button> : <Button size="sm" variant="secondary" icon={<Upload className="size-3.5" />} onClick={() => picker.current?.click()}>Upload files</Button>}>
              {!searching && "Upload files, or drag them onto this page. Up to 50 MB each."}
            </EmptyState>
          ) : (
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-3" data-testid="drive-items">
              {visibleFolders.map((f) => (
                <li key={f.id} data-folder={f.name} className="group relative a-card hover:border-a-line-strong">
                  <button type="button" onClick={() => setHere(f.id)} className="flex w-full flex-col items-center gap-2 p-4 text-center" aria-label={`Open folder ${f.name}`}>
                    <FolderIcon className="size-10 text-a-accent" aria-hidden />
                    {renaming !== f.id && <span className="w-full truncate text-[12.5px] font-medium">{f.name}</span>}
                  </button>
                  {renaming === f.id && (
                    <RenameField
                      initial={f.name}
                      onDone={async (name) => {
                        setRenaming(null);
                        if (!name || name === f.name) return;
                        try {
                          const saved = (await updateRow("folders", f.id, { name })) as Folder;
                          setFolders((xs) => xs.map((x) => (x.id === saved.id ? saved : x)));
                        } catch (e) {
                          setError(e);
                        }
                      }}
                    />
                  )}
                  <FolderMenu
                    folder={f}
                    empty={!folders.some((x) => x.parent_id === f.id) && !(files ?? []).some((x) => x.folder_id === f.id)}
                    onRename={() => setRenaming(f.id)}
                    onDelete={async () => {
                      try {
                        await deleteRow("folders", f.id);
                        setFolders((xs) => xs.filter((x) => x.id !== f.id));
                      } catch (e) {
                        setError(e);
                      }
                    }}
                  />
                </li>
              ))}
              {visibleFiles.map((f) => {
                const kind = kindOf(f);
                const Icon = ICON[kind];
                return (
                  <li key={f.id} data-file={f.name}>
                    <button
                      type="button"
                      onClick={() => setOpenId(f.id)}
                      aria-pressed={openId === f.id}
                      className="flex w-full flex-col overflow-hidden a-card text-left hover:border-a-line-strong aria-pressed:border-a-accent"
                    >
                      <span className="grid aspect-[4/3] w-full place-items-center bg-a-sunken">
                        {f.status !== "ready" ? (
                          <span className="px-2 text-center text-[11.5px] text-a-bad">Upload didn’t finish</span>
                        ) : thumbs[f.id] ? (
                          // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL; next/image can't optimise in a static export
                          <img src={thumbs[f.id]} alt="" loading="lazy" className="size-full object-cover" />
                        ) : (
                          <Icon className="size-8 text-a-faint" aria-hidden />
                        )}
                      </span>
                      <span className="block w-full px-2.5 py-2">
                        <span className="block truncate text-[12.5px] font-medium">{f.name}</span>
                        <span className="block text-[11.5px] text-a-muted">
                          {formatBytes(f.size)}
                          {searching && f.folder_id && ` · ${folderPath(folders, f.folder_id).map((x) => x.name).join(" / ")}`}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {open && (
          <Preview
            key={open.id}
            file={open}
            folders={folders}
            onClose={() => setOpenId(null)}
            onSaved={(f) => setFiles((xs) => xs?.map((x) => (x.id === f.id ? f : x)) ?? null)}
            onRemoved={(id) => {
              setOpenId(null);
              setFiles((xs) => xs?.filter((x) => x.id !== id) ?? null);
            }}
            onError={setError}
          />
        )}
      </div>
    </Shell>
  );
}

function RenameField({ initial, onDone }: { initial: string; onDone: (name: string) => void }) {
  const [v, setV] = useState(initial);
  return (
    <form
      className="px-2 pb-2"
      onSubmit={(e) => {
        e.preventDefault();
        onDone(v.trim());
      }}
    >
      <Input aria-label="Folder name" value={v} maxLength={80} autoFocus onFocus={(e) => e.currentTarget.select()} onChange={(e) => setV(e.target.value.replace(/[/\\]/g, "-"))} onBlur={() => onDone(v.trim())} />
    </form>
  );
}

function FolderMenu({ folder, empty, onRename, onDelete }: { folder: Folder; empty: boolean; onRename: () => void; onDelete: () => void }) {
  return (
    <div className="absolute top-1 right-1 flex opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100">
      <button type="button" onClick={onRename} className="rounded px-1.5 py-0.5 text-[11px] text-a-muted hover:bg-a-hover" aria-label={`Rename ${folder.name}`}>
        Rename
      </button>
      <button
        type="button"
        onClick={onDelete}
        disabled={!empty}
        title={empty ? undefined : "Empty the folder first"}
        className="rounded p-1 text-a-muted hover:bg-a-hover disabled:opacity-40"
        aria-label={`Delete ${folder.name}`}
      >
        <Trash2 className="size-3.5" />
      </button>
    </div>
  );
}

function Preview({ file, folders, onClose, onSaved, onRemoved, onError }: { file: DriveFile; folders: Folder[]; onClose: () => void; onSaved: (f: DriveFile) => void; onRemoved: (id: string) => void; onError: (e: unknown) => void }) {
  const kind = kindOf(file);
  const [url, setUrl] = useState<string | null>(null);
  const [text, setText] = useState<string | null>(null);
  const [name, setName] = useState(file.name);
  const [note, setNote] = useState(file.note);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const ready = file.status === "ready";

  useEffect(() => {
    if (!ready) return;
    let live = true;
    fileUrl(file).then(async (u) => {
      if (!live) return;
      setUrl(u);
      if (kind === "text") {
        const res = await fetch(u, { headers: { Range: "bytes=0-200000" } });
        const t = await res.text();
        if (live) setText(t.slice(0, 200_000));
      }
    }, (e) => live && onError(e));
    return () => {
      live = false;
    };
  }, [file, kind, ready, onError]);

  const { status, track, retry } = useSaveStatus(file.id);
  const save = (patch: Partial<DriveFile>) =>
    track(async () => {
      try {
        onSaved((await updateRow("files", file.id, patch)) as DriveFile);
        return true;
      } catch (e) {
        onError(e);
        return false;
      }
    });

  const moveTargets = folders.filter((f) => f.id !== file.folder_id).map((f) => ({ id: f.id, label: folderPath(folders, f.id).map((x) => x.name).join(" / ") })).sort((a, b) => a.label.localeCompare(b.label));

  return (
    <Drawer label={`${file.name} details`} onClose={onClose} testId="preview" status={status} onRetry={retry}>
      <DrawerHead title={file.name} closeLabel="Close preview" onClose={onClose} />
      <div className="space-y-4 p-4">
        <div className="grid min-h-32 place-items-center overflow-hidden rounded-lg bg-a-sunken" data-kind={kind}>
          {!ready ? (
            <p className="p-4 text-center text-[12.5px] text-a-muted">This upload didn’t finish. Remove it and upload the file again.</p>
          ) : !url ? (
            <Loader2 className="size-5 animate-spin text-a-faint" />
          ) : kind === "image" ? (
            // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL
            <img src={url} alt={file.name} className="max-h-[60vh] w-full object-contain" />
          ) : kind === "pdf" ? (
            <iframe src={url} title={file.name} className="h-[60vh] w-full bg-white" />
          ) : kind === "video" ? (
            <video src={url} controls className="max-h-[60vh] w-full" />
          ) : kind === "audio" ? (
            <audio src={url} controls className="w-full p-4" />
          ) : kind === "text" ? (
            <pre className="max-h-[60vh] w-full overflow-auto p-3 text-[12px] whitespace-pre-wrap" data-testid="text-preview">
              {text ?? "Loading…"}
            </pre>
          ) : (
            <p className="p-4 text-center text-[12.5px] text-a-muted">No preview for this kind of file. Download it to open.</p>
          )}
        </div>

        {ready && (
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              icon={<Download className="size-3.5" />}
              onClick={async () => {
                try {
                  window.location.assign(await fileUrl(file, true));
                } catch (e) {
                  onError(e);
                }
              }}
            >
              Download
            </Button>
            {url && kind !== "other" && (
              <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-a-line px-3 text-[12.5px] font-medium hover:bg-a-hover pointer-coarse:h-10">
                <ExternalLink className="size-3.5" /> Open
              </a>
            )}
          </div>
        )}

        <dl className="grid grid-cols-[6rem_1fr] gap-y-1 text-[12.5px]">
          <dt className="text-a-muted">Size</dt>
          <dd>{formatBytes(file.size)}</dd>
          {file.width && file.height && (
            <>
              <dt className="text-a-muted">Dimensions</dt>
              <dd>
                {file.width} × {file.height}
              </dd>
            </>
          )}
          <dt className="text-a-muted">Type</dt>
          <dd className="truncate">{file.mime}</dd>
          <dt className="text-a-muted">Added</dt>
          <dd>{fmtDate(file.created_at)}</dd>
        </dl>

        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const n = name.trim().replace(/[/\\]/g, "-");
            if (n && n !== file.name) save({ name: n });
          }}
        >
          <Input aria-label="File name" value={name} maxLength={255} onChange={(e) => setName(e.target.value)} />
          <Button type="submit" variant="secondary" size="sm" disabled={!name.trim() || name.trim() === file.name} reason="Type a different name first">
            Rename
          </Button>
        </form>
        <Select aria-label="Move to folder" value="" onChange={(e) => e.target.value && save({ folder_id: e.target.value === "root" ? null : e.target.value })}>
          <option value="">Move to…</option>
          {file.folder_id && <option value="root">Drive (top level)</option>}
          {moveTargets.map((t) => (
            <option key={t.id} value={t.id}>
              {t.label}
            </option>
          ))}
        </Select>
        <Textarea aria-label="Note" rows={2} maxLength={2000} placeholder="A note about this file" value={note} onChange={(e) => setNote(e.target.value)} onBlur={() => note !== file.note && save({ note })} />

        <div className="border-t border-a-line pt-3">
          {confirm ? (
            <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
              <span>Delete for good? This can’t be undone.</span>
              <Button
                size="sm"
                variant="danger"
                busy={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await removeFile(file.id);
                    onRemoved(file.id);
                  } catch (e) {
                    onError(e);
                    setBusy(false);
                  }
                }}
              >
                Delete
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setConfirm(false)}>
                Keep
              </Button>
            </div>
          ) : (
            <Button size="sm" variant="ghost" icon={<Trash2 className="size-3.5" />} onClick={() => setConfirm(true)}>
              {ready ? "Delete file" : "Remove"}
            </Button>
          )}
        </div>
      </div>
    </Drawer>
  );
}

