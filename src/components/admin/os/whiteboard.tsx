"use client";

import "@excalidraw/excalidraw/index.css";
import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import type { AppState, BinaryFileData, BinaryFiles, ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { ArrowLeft, Maximize2, Minimize2, PenTool, Plus, Trash2 } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ConflictError } from "@/lib/admin/content";
import { dropKept, keepUnsaved, peekKept } from "@/lib/admin/kept";
import { deleteRow, getRow, insertRow, listTitles, updateRow } from "@/lib/os/db";
import { fileUrls, removeFile, topFolder, upload } from "@/lib/os/drive-store";
import { formatDay } from "@/lib/os/memories";
import { dayKey } from "@/lib/os/mind";
import { boardFiles, sceneToSave, type Board } from "@/lib/os/mindmap";
import { Shell } from "../admin-shell";
import { Button, cx, EmptyState, Input, Notice, PageHead, Skeleton, useUnsavedGuard } from "../admin-ui";
import { GateNotice } from "../screens";
import { useAdminGate } from "../use-admin-gate";
import { OsProblem } from "./shared";

declare global {
  interface Window {
    EXCALIDRAW_ASSET_PATH?: string | string[];
  }
}

// Excalidraw is large and browser-only: load it on this page alone, with its
// fonts served from this site (scripts/copy-excalidraw-assets.mjs), not a CDN.
const Excalidraw = dynamic(
  async () => {
    window.EXCALIDRAW_ASSET_PATH = "/admin/excalidraw/";
    return (await import("@excalidraw/excalidraw")).Excalidraw;
  },
  { ssr: false, loading: () => <Skeleton className="h-full" /> },
);

/** Whether the admin is showing dark mode right now. */
const darkMode = {
  subscribe(cb: () => void) {
    const mq = matchMedia("(prefers-color-scheme: dark)");
    window.addEventListener("admin-mode-change", cb);
    mq.addEventListener("change", cb);
    return () => {
      window.removeEventListener("admin-mode-change", cb);
      mq.removeEventListener("change", cb);
    };
  },
  get: () => document.querySelector<HTMLElement>(".admin-app")?.dataset.mode === "dark",
};

export function WhiteboardScreen() {
  return (
    <Suspense fallback={<Skeleton className="h-60" />}>
      <Whiteboard />
    </Suspense>
  );
}

function Whiteboard() {
  const { screen, error } = useAdminGate(["ready"]);
  const id = useSearchParams().get("id");
  if (screen !== "ready") return <GateNotice screen={screen} error={error} />;
  return id ? <Editor key={id} id={id} /> : <Boards />;
}

function Boards() {
  const router = useRouter();
  const [boards, setBoards] = useState<Awaited<ReturnType<typeof listTitles>> | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [today] = useState(() => dayKey(new Date()));

  useEffect(() => {
    let live = true;
    listTitles("boards").then((b) => live && setBoards(b), (e) => live && setError(e));
    return () => {
      live = false;
    };
  }, []);

  const create = async () => {
    try {
      const b = (await insertRow("boards", { title: "Untitled board" })) as Board;
      router.push(`/admin/whiteboard/?id=${b.id}`);
    } catch (e) {
      setError(e);
    }
  };

  return (
    <Shell title="Whiteboard" crumbs={[{ label: "Grow" }]}>
      <PageHead
        title="Whiteboard"
        lede="Sketch, plan and think on an endless canvas, with mouse, touch or Apple Pencil. Boards save as you draw; pictures go to Drive."
        actions={
          <Button icon={<Plus className="size-3.5" />} onClick={create}>
            New board
          </Button>
        }
      />
      <OsProblem error={error} />
      {boards === null ? (
        !error && <Skeleton className="h-40" />
      ) : boards.length === 0 ? (
        <EmptyState icon={<PenTool className="size-5" />} title="No boards yet" action={<Button size="sm" variant="secondary" icon={<Plus className="size-3.5" />} onClick={create}>New board</Button>}>
          Start one for a plan, a diagram, or just to think with a pen.
        </EmptyState>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" data-testid="boards">
          {[...boards]
            .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
            .map((b) => (
              <li key={b.id} data-board={b.title} className="group relative a-card hover:border-a-line-strong">
                <Link href={`/admin/whiteboard/?id=${b.id}`} className="block px-4 py-3.5">
                  <span className="block truncate text-[14px] font-medium">{b.title}</span>
                  <span className="block text-[12px] text-a-muted">Edited {formatDay(dayKey(new Date(b.updated_at)), today)}</span>
                </Link>
                {confirm === b.id ? (
                  <div className="flex flex-wrap items-center gap-2 border-t border-a-line px-4 py-2 text-[12px]">
                    <span>Delete this board and the pictures on it?</span>
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={async () => {
                        try {
                          const full = (await getRow("boards", b.id)) as Board | null;
                          await deleteRow("boards", b.id);
                          // Its pictures were only ever this board's copies.
                          const ids = new Set(Object.values(full?.files ?? {}).map((f) => f.drive_id));
                          await Promise.all([...ids].map((id) => removeFile(id).catch(() => {})));
                          setBoards((xs) => xs?.filter((x) => x.id !== b.id) ?? null);
                        } catch (e) {
                          setError(e);
                        }
                      }}
                    >
                      Delete
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setConfirm(null)}>
                      Keep
                    </Button>
                  </div>
                ) : (
                  <button
                    type="button"
                    aria-label={`Delete ${b.title}`}
                    onClick={() => setConfirm(b.id)}
                    className="absolute top-2.5 right-2.5 grid size-7 place-items-center rounded-md text-a-faint opacity-0 group-hover:opacity-100 hover:bg-a-hover focus:opacity-100 pointer-coarse:opacity-100"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                )}
              </li>
            ))}
        </ul>
      )}
    </Shell>
  );
}

type Status = "saved" | "saving" | "unsaved" | "failed" | "conflict";

/** A board left while its changes wouldn't save, held for this tab (see kept.ts). */
type KeptBoard = { elements: readonly ExcalidrawElement[]; appState: Record<string, unknown>; files: BinaryFiles; title: string };

const toDataURL = (blob: Blob) =>
  new Promise<string>((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = () => rej(r.error);
    r.readAsDataURL(blob);
  });

// Defined once: Excalidraw re-renders its whole canvas when its props change
// identity, so nothing passed to it may be rebuilt while you draw.
const UI_OPTIONS = { canvasActions: { loadScene: false, saveToActiveFile: false } } as const;
const versionOf = (elements: readonly { version: number }[]) => elements.reduce((n, e) => n + e.version, 0);

function Editor({ id }: { id: string }) {
  const [board, setBoard] = useState<Board | null>(null);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    let live = true;
    getRow("boards", id).then((b) => {
      if (!live) return;
      if (!b) return setError(new Error("That board isn’t there any more."));
      setBoard(b);
    }, (e) => live && setError(e));
    return () => {
      live = false;
    };
  }, [id]);

  if (error && !board) return <OsProblem error={error} />;
  if (!board) return <Skeleton className="h-[70vh]" />;
  return <Canvas board={board} />;
}

function Canvas({ board }: { board: Board }) {
  const dark = useSyncExternalStore(darkMode.subscribe, darkMode.get, () => false);
  const [error, setError] = useState<unknown>(null);
  const keepKey = `board:${board.id}`;
  // Changes that couldn't be saved when this board was last left come back.
  const [kept] = useState(() => peekKept<KeptBoard>(keepKey));
  const [status, setStatus] = useState<Status>("saved");
  const [title, setTitle] = useState(kept?.title ?? board.title);
  const [focus, setFocus] = useState(false);
  // Captured once: later renders must not hand Excalidraw a "new" scene.
  const [initialData] = useState(() => {
    const scene = kept ?? board.scene;
    return { elements: scene.elements as never, appState: { ...scene.appState, theme: dark ? "dark" : "light" } as never, ...(kept ? { files: kept.files } : {}), scrollToContent: true };
  });
  const api = useRef<ExcalidrawImperativeAPI | null>(null);
  // version -1: the first onChange is the board as loaded; -2: a held board, unsaved from the start.
  const saved = useRef<{ updatedAt: string; version: number; files: Board["files"] }>({ updatedAt: board.updated_at, version: kept ? -2 : -1, files: board.files });
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);
  const uploading = useRef(new Set<string>());
  const statusRef = useRef<Status>("saved");
  const titleRef = useRef(kept?.title ?? board.title);
  useEffect(() => dropKept(keepKey), [keepKey]); // this canvas has it now
  // The scene as Excalidraw last reported it. Saving reads this rather than
  // the API handle: in development React mounts twice and the first handle
  // goes stale, which made saves read an empty, abandoned canvas.
  const latest = useRef<{ elements: readonly ExcalidrawElement[]; appState: AppState; files: BinaryFiles } | null>(null);
  const inFlight = useRef(false);
  const again = useRef<Partial<Board> | null>(null);

  /** Changes React state only when the status really changes, never per stroke. */
  const mark = useCallback((s: Status) => {
    if (statusRef.current === s || statusRef.current === "conflict") return;
    statusRef.current = s;
    setStatus(s);
  }, []);

  // One save at a time: each needs the updated_at the previous one returned,
  // or the database takes it for a change from another device.
  const save = useCallback(
    async (first: Partial<Board> = {}): Promise<void> => {
      if (pending.current) clearTimeout(pending.current);
      pending.current = null;
      if (inFlight.current) {
        again.current = { ...again.current, ...first };
        return;
      }
      let patch: Partial<Board> | null = first;
      inFlight.current = true;
      try {
          while (patch) {
            const now = latest.current;
            const status = statusRef.current as Status;
            if (status === "conflict" || (!now && !Object.keys(patch).length)) break;
            mark("saving");
            try {
              // New pictures go to Drive first; the board keeps only their Drive ids,
              // and only for pictures still on it (Excalidraw keeps removed ones in
              // memory, so an undo just uploads the picture again).
              const { keep, gone, missing } = now ? boardFiles(now.elements as never, saved.current.files) : { keep: saved.current.files, gone: [], missing: [] };
              const files: Board["files"] = { ...keep };
              for (const fileId of missing) {
                const f = now?.files[fileId];
                if (!f || uploading.current.has(fileId)) continue; // not loaded: nothing to upload
                uploading.current.add(fileId);
                try {
                  const blob = await (await fetch(f.dataURL)).blob();
                  const ext = f.mimeType.split("/")[1]?.replace("svg+xml", "svg") ?? "bin";
                  const stored = await upload({ blob, name: `${titleRef.current || "Board"} picture.${ext}`, type: f.mimeType, width: null, height: null, shrunk: false }, await topFolder("Whiteboards"));
                  files[fileId] = { drive_id: stored.id, mime: f.mimeType };
                } finally {
                  uploading.current.delete(fileId);
                }
              }
              const scene = now ? { scene: sceneToSave(now.elements, now.appState as unknown as Record<string, unknown>) as Board["scene"] } : {};
              const row = (await updateRow("boards", board.id, { ...scene, files, ...patch }, saved.current.updatedAt)) as Board;
              saved.current = { updatedAt: row.updated_at, version: now ? versionOf(now.elements) : saved.current.version, files };
              setError(null);
              // Only once the board no longer points at them. A failure leaves a stray picture in Drive, nothing worse.
              for (const driveId of gone) void removeFile(driveId).catch(() => {});
            } catch (e) {
              if (e instanceof ConflictError) mark("conflict");
              else {
                mark("failed"); // Try again, the next change, coming back online or leaving tries again
                setError(e);
              }
              break;
            }
            // Anything that changed while that save was on its way goes next.
            const queued: Partial<Board> | null = again.current;
            again.current = null;
            const changed = !!latest.current && versionOf(latest.current.elements) !== saved.current.version;
            patch = queued ?? (changed ? {} : null);
            if (!patch && !pending.current) mark("saved");
          }
      } finally {
        inFlight.current = false;
      }
    },
    [board.id, mark],
  );

  // Called by Excalidraw on every pointer move: keep it cheap and stable.
  const onChange = useCallback(
    (elements: readonly ExcalidrawElement[], appState: AppState, files: BinaryFiles) => {
      latest.current = { elements, appState, files };
      const version = versionOf(elements);
      if (saved.current.version === -1) saved.current.version = version; // first render: nothing drawn yet
      if (version === saved.current.version || statusRef.current === "conflict") return;
      mark("unsaved");
      if (pending.current) clearTimeout(pending.current);
      pending.current = setTimeout(() => void save(), 1500);
    },
    [mark, save],
  );

  // Pictures on the board come back from Drive once the canvas is ready.
  const onApi = useCallback(
    (a: ExcalidrawImperativeAPI) => {
      const first = !api.current;
      api.current = a; // always the live handle (see `latest`)
      if (!first) return;
      const entries = Object.entries(board.files);
      if (!entries.length) return;
      void (async () => {
        try {
          const urls = await fileUrls(entries.map(([, f]) => f.drive_id));
          const loaded = await Promise.all(
            entries
              .filter(([, f]) => urls[f.drive_id])
              .map(async ([fileId, f]) => ({ id: fileId, dataURL: await toDataURL(await (await fetch(urls[f.drive_id])).blob()), mimeType: f.mime, created: Date.now() }) as unknown as BinaryFileData),
          );
          a.addFiles(loaded);
        } catch (e) {
          setError(e);
        }
      })();
    },
    [board.files],
  );

  // A retry sends the title too, in case it was the title that didn't save.
  const retry = useCallback(() => void save({ title: titleRef.current }), [save]);
  useUnsavedGuard(status === "unsaved" || status === "saving" || status === "failed", retry);

  // Save once drawing pauses, and before the page goes away. Leaving the
  // board with changes that still won't save holds them for this tab.
  useEffect(() => {
    const flush = () => {
      if (pending.current) void save();
    };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", flush);
      const s = statusRef.current as Status;
      if (!pending.current && s !== "unsaved" && s !== "failed") return;
      const held = async () => {
        await save({ title: titleRef.current });
        return (statusRef.current as Status) === "saved";
      };
      void held().then((ok) => {
        const now = latest.current;
        if (ok || !now || (statusRef.current as Status) === "conflict") return;
        const kept: KeptBoard = { elements: now.elements.filter((e) => !e.isDeleted), appState: sceneToSave([], now.appState as unknown as Record<string, unknown>).appState, files: now.files, title: titleRef.current };
        keepUnsaved(keepKey, kept, held);
      });
    };
  }, [save, keepKey]);

  useEffect(() => {
    if (!focus) return;
    // Capture phase, so it sees Escape before Excalidraw. Leave focus mode
    // unless Excalidraw is busy with it (a text edit, a shape being drawn, a menu).
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const st = api.current?.getAppState();
      const idle = !st || (!st.editingTextElement && !st.newElement && !st.openDialog && !st.openMenu && !st.openPopup);
      if (idle && !document.querySelector(".excalidraw .Modal")) setFocus(false);
    };
    // Focus the canvas so drawing shortcuts work straight away.
    document.querySelector<HTMLElement>("[data-testid=canvas] .excalidraw")?.focus();
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [focus]);

  const statusText = status === "saved" ? "Saved" : status === "saving" ? "Saving…" : status === "unsaved" ? "Not saved yet" : status === "failed" ? "Not saved" : "";

  return (
    <Shell title={title || "Whiteboard"} crumbs={[{ label: "Grow" }, { label: "Whiteboard", href: "/admin/whiteboard/" }]} wide>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Link href="/admin/whiteboard/" className="grid size-8 place-items-center rounded-lg text-a-muted hover:bg-a-hover hover:text-a-text" aria-label="All boards">
          <ArrowLeft className="size-4" />
        </Link>
        <Input
          aria-label="Board title"
          value={title}
          maxLength={120}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={(e) => {
            const t = e.currentTarget.value.trim() || "Untitled board";
            setTitle(t);
            if (t !== titleRef.current) {
              titleRef.current = t;
              void save({ title: t });
            }
          }}
          className="max-w-sm font-medium"
        />
        <Button size="sm" variant="secondary" icon={<Maximize2 className="size-3.5" />} onClick={() => setFocus(true)}>
          Focus mode
        </Button>
        <span className={cx("ml-auto text-[12px]", status === "failed" ? "font-medium text-a-bad" : "text-a-muted")} aria-live="polite" data-testid="board-status" data-status={status}>
          {statusText}
        </span>
        {status === "failed" && (
          <Button size="sm" variant="secondary" onClick={retry}>
            Try again
          </Button>
        )}
      </div>
      {status === "conflict" && (
        <div className="mb-3">
          <Notice tone="warn">This board was changed in another tab or device, so saving here stopped. Reload the page to get the latest version.</Notice>
        </div>
      )}
      <OsProblem error={error} />
      <div
        className={cx(focus ? "fixed inset-0 z-50 bg-a-bg" : "h-[calc(100dvh-11rem)] min-h-[420px] overflow-hidden rounded-xl border border-a-line")}
        data-testid="canvas"
        data-focus={focus || undefined}
      >
        {focus && (
          <div className="pointer-events-none absolute top-3 right-3 z-10 flex items-center gap-2">
            <span className="rounded-md bg-a-panel/90 px-2 py-1 text-[12px] text-a-muted shadow-sm">{statusText}</span>
            <Button size="sm" variant="secondary" className="pointer-events-auto" icon={<Minimize2 className="size-3.5" />} onClick={() => setFocus(false)}>
              Exit focus
            </Button>
          </div>
        )}
        <Excalidraw excalidrawAPI={onApi} initialData={initialData} theme={dark ? "dark" : "light"} onChange={onChange} UIOptions={UI_OPTIONS} name={title} />
      </div>
    </Shell>
  );
}
