"use client";

import { ChevronRight, File, FileText, Film, Folder as FolderIcon, Image as ImageIcon, Music } from "lucide-react";
import { useEffect, useRef } from "react";
import { columnsFor, formatBytes, kindOf, type DriveFile, type FileKind, type Folder } from "@/lib/os/drive";
import { cx } from "../admin-ui";

const ICON: Record<FileKind, typeof File> = { image: ImageIcon, pdf: FileText, video: Film, audio: Music, text: FileText, other: File };
const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);
const colKey = (id: string | null) => id ?? "root";

/**
 * Drive as columns, like Finder: each folder opened adds a column to the
 * right, the ones before fold to strips (click one to go back), and a file
 * opens in the record column beside the page. Arrow keys move through it:
 * up and down in a column, right into a folder, left back out.
 * On a phone only the last column shows; the path above goes back.
 */
export function DriveColumns({
  folders,
  files,
  here,
  openId,
  onFolder,
  onFile,
}: {
  folders: Folder[];
  files: DriveFile[];
  here: string | null;
  openId: string | null;
  onFolder: (id: string | null) => void;
  onFile: (id: string, folder: string | null) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const cols = columnsFor(folders, here);
  // The newest column comes into view.
  useEffect(() => {
    const el = box.current;
    if (el) el.scrollTo({ left: el.scrollWidth, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [here]);

  // Where focus goes once the columns have re-rendered after an arrow key.
  const pendingFocus = useRef<string | null>(null);
  useEffect(() => {
    if (!pendingFocus.current) return;
    box.current?.querySelector<HTMLElement>(pendingFocus.current)?.focus();
    pendingFocus.current = null;
  }, [here]);
  const focusLater = (selector: string) => {
    pendingFocus.current = selector;
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-item]");
    if (!b) return;
    const list = [...(b.closest("ul")?.querySelectorAll<HTMLButtonElement>("button[data-item]") ?? [])];
    const i = list.indexOf(b);
    const col = b.closest<HTMLElement>("[data-col]")?.dataset.col ?? "root";
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      list[Math.max(0, Math.min(list.length - 1, i + (e.key === "ArrowDown" ? 1 : -1)))]?.focus();
    } else if (e.key === "ArrowRight" && b.dataset.folderId) {
      e.preventDefault();
      onFolder(b.dataset.folderId);
      focusLater(`[data-col="${b.dataset.folderId}"] button[data-item]`);
    } else if (e.key === "ArrowLeft" && col !== "root") {
      e.preventDefault();
      const parent = folders.find((f) => f.id === col)?.parent_id ?? null;
      onFolder(parent);
      focusLater(`[data-col="${colKey(parent)}"] button[data-folder-id="${col}"]`);
    }
  };

  return (
    <div ref={box} onKeyDown={onKeyDown} data-testid="drive-columns" className="flex h-[min(68dvh,620px)] overflow-x-auto overscroll-x-contain a-card">
      {cols.map((c, i) => {
        const last = i === cols.length - 1;
        if (c.rail)
          return (
            <button
              key={colKey(c.id)}
              type="button"
              onClick={() => onFolder(c.id)}
              title={`Back to ${c.name}`}
              aria-label={`Back to ${c.name}`}
              data-rail={colKey(c.id)}
              className="flex w-11 shrink-0 flex-col items-center gap-2 border-r border-a-line bg-a-sunken/40 py-3 text-a-muted transition-colors hover:bg-a-hover hover:text-a-text max-sm:hidden"
            >
              <FolderIcon className="size-4 shrink-0" aria-hidden />
              <span className="min-h-0 truncate text-[12px] [writing-mode:vertical-rl]">{c.name}</span>
            </button>
          );
        const subfolders = folders.filter((f) => f.parent_id === c.id).sort(byName);
        const inside = files.filter((f) => f.folder_id === c.id).sort(byName);
        return (
          <section
            key={colKey(c.id)}
            aria-label={c.name}
            data-col={colKey(c.id)}
            className={cx("flex shrink-0 flex-col border-r border-a-line", last ? "w-64 max-sm:w-full max-sm:border-r-0" : "w-60 max-sm:hidden")}
          >
            <p className="truncate border-b border-a-line px-3 py-2 text-[11px] font-semibold tracking-[0.08em] text-a-faint uppercase">{c.name}</p>
            {subfolders.length + inside.length === 0 ? (
              <p className="px-3 py-4 text-[12.5px] text-a-muted">Empty folder</p>
            ) : (
              <ul className="min-h-0 flex-1 space-y-px overflow-y-auto p-1.5">
                {subfolders.map((f) => (
                  <li key={f.id}>
                    <button
                      type="button"
                      data-item
                      data-folder-id={f.id}
                      aria-current={c.selected === f.id ? "true" : undefined}
                      onClick={() => onFolder(f.id)}
                      className="flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-[13px] hover:bg-a-hover aria-[current=true]:bg-a-accent-soft aria-[current=true]:text-a-accent pointer-coarse:h-10"
                    >
                      <FolderIcon className="size-4 shrink-0 text-a-accent" aria-hidden />
                      <span className="min-w-0 flex-1 truncate">{f.name}</span>
                      <ChevronRight className="size-3.5 shrink-0 text-a-faint" aria-hidden />
                    </button>
                  </li>
                ))}
                {inside.map((f) => {
                  const Icon = ICON[kindOf(f)];
                  return (
                    <li key={f.id}>
                      <button
                        type="button"
                        data-item
                        data-file-id={f.id}
                        aria-pressed={openId === f.id}
                        onClick={() => onFile(f.id, c.id)}
                        className="flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-[13px] hover:bg-a-hover aria-pressed:bg-a-accent-soft aria-pressed:text-a-accent pointer-coarse:h-10"
                      >
                        <Icon className="size-4 shrink-0 text-a-faint" aria-hidden />
                        <span className="min-w-0 flex-1 truncate">{f.name}</span>
                        <span className="shrink-0 text-[11.5px] text-a-faint tabular-nums">{f.status === "ready" ? formatBytes(f.size) : "Didn’t finish"}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        );
      })}
      <FolderSummary name={cols[cols.length - 1].name} folders={folders.filter((f) => f.parent_id === here).length} files={files.filter((f) => f.folder_id === here)} />
    </div>
  );
}

/** The room right of the columns: what's in the folder you're in, and what to do next. */
function FolderSummary({ name, folders, files }: { name: string; folders: number; files: DriveFile[] }) {
  const size = files.reduce((t, f) => t + f.size, 0);
  const parts = [folders && `${folders} ${folders === 1 ? "folder" : "folders"}`, files.length && `${files.length} ${files.length === 1 ? "file" : "files"}`].filter(Boolean);
  return (
    <div className="hidden min-w-56 flex-1 flex-col items-center justify-center gap-1 p-6 text-center sm:flex">
      <FolderIcon className="size-8 text-a-faint" aria-hidden />
      <p className="mt-1 text-[14px] font-medium">{name}</p>
      <p className="text-[12.5px] text-a-muted">{parts.length ? `${parts.join(" · ")}${size ? ` · ${formatBytes(size)}` : ""}` : "Nothing in here yet"}</p>
      <p className="text-[12.5px] text-a-faint">{files.length ? "Pick a file to open it beside the page." : "Upload into it, or drop files on the page."}</p>
    </div>
  );
}
