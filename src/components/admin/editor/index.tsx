"use client";
// A page you write in: visual by default, with the Markdown it saves one
// click away (and, for site content, a preview built like the live site).
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button, cx, Notice, Spinner } from "../admin-ui";
import type { EditorKind } from "./extensions";

type Visual = typeof import("./visual");
type View = "page" | "markdown" | "preview";

export function PageEditor({
  value,
  onChange,
  kind,
  label,
  placeholder = "Start writing…",
  titles,
  onFollow,
  preview,
  autoFocus,
  toolbar,
  className,
}: {
  value: string;
  onChange: (md: string) => void;
  kind: EditorKind;
  /** The accessible name of the writing area. */
  label: string;
  placeholder?: string;
  /** Note titles, offered after typing [[. */
  titles?: string[];
  onFollow?: (title: string) => void;
  /** For site content: how the page will look when published. */
  preview?: (md: string) => ReactNode;
  autoFocus?: boolean;
  /** Extra controls at the start of the view bar. */
  toolbar?: ReactNode;
  className?: string;
}) {
  const [visual, setVisual] = useState<Visual | null>(null);
  const [view, setView] = useState<View | null>(null);
  // Set when a page holds Markdown the visual editor can't keep (raw HTML…).
  const [held, setHeld] = useState(false);
  // Remounts the visual editor after Markdown edits, so it shows them.
  const [generation, setGeneration] = useState(0);
  const latest = useRef(value);
  useEffect(() => {
    latest.current = value;
  }, [value]);

  useEffect(() => {
    let live = true;
    import("./visual").then((m) => {
      if (!live) return;
      setVisual(() => m);
      const fits = m.fitsVisual(latest.current, kind);
      setHeld(!fits);
      setView((v) => v ?? (fits ? "page" : "markdown"));
    });
    return () => {
      live = false;
    };
  }, [kind]);

  const show = (next: View) => {
    if (next === "page" && visual) {
      const fits = visual.fitsVisual(latest.current, kind);
      setHeld(!fits);
      if (!fits) return setView("markdown");
      setGeneration((g) => g + 1);
    }
    setView(next);
  };
  const words = value.trim() ? value.trim().split(/\s+/).length : 0;
  const tabs: [View, string][] = [["page", "Page"], ["markdown", "Markdown"], ...(preview ? [["preview", "Preview"] as [View, string]] : [])];

  return (
    <div className={cx("min-w-0", className)} data-editor-view={view ?? "loading"}>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        {toolbar}
        <div role="tablist" aria-label="Editor view" className="ml-auto flex rounded-md bg-a-sunken p-0.5 text-[12.5px]">
          {tabs.map(([v, name]) => (
            <button key={v} role="tab" type="button" aria-selected={view === v} disabled={!visual && v === "page"} onClick={() => show(v)} className="h-6 rounded px-2.5 text-a-muted aria-selected:bg-a-panel aria-selected:text-a-text aria-selected:shadow-sm disabled:opacity-50">
              {name}
            </button>
          ))}
        </div>
      </div>

      {held && view === "markdown" && (
        <div className="mb-3">
          <Notice
            tone="note"
            title="This page opens as Markdown"
            action={
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setHeld(false);
                  setGeneration((g) => g + 1);
                  setView("page");
                }}
              >
                Open as a page anyway
              </Button>
            }
          >
            It uses Markdown the page view can’t show exactly (HTML, footnotes or reference links), so it stays as written here.
          </Notice>
        </div>
      )}

      {view === null || (view === "page" && !visual) ? (
        <div className="min-h-[40vh]">
          <Spinner label="Loading the editor…" />
        </div>
      ) : view === "page" && visual ? (
        <visual.VisualEditor key={generation} value={value} onChange={onChange} kind={kind} label={label} placeholder={placeholder} titles={titles} onFollow={onFollow} autoFocus={autoFocus} />
      ) : view === "markdown" ? (
        <textarea
          aria-label={label}
          data-testid="markdown-source"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          spellCheck
          placeholder={kind === "note" ? "Write in Markdown. Link other notes with [[Note title]]." : "Write in Markdown: ## headings, **bold**, `code`, lists and tables."}
          className="block min-h-[50vh] w-full resize-none bg-transparent font-mono text-[13.5px] leading-[1.75] text-a-text outline-none a-bare-page placeholder:text-a-faint [field-sizing:content]"
        />
      ) : (
        preview?.(value)
      )}

      <p className="mt-4 text-[12px] text-a-faint">
        {words} {words === 1 ? "word" : "words"} · Saved as Markdown
        {view === "page" && (
          <>
            {" · "}Type <kbd className="font-mono">/</kbd> for blocks{kind === "note" && <>, <kbd className="font-mono">[[</kbd> to link a note</>}
          </>
        )}
      </p>
    </div>
  );
}
