"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { explainOsError } from "@/lib/os/db";
import { basePath } from "@/lib/site-url";
import { Notice, Spinner, useActionSlot } from "../admin-ui";

/** A database problem on a PersonalOS screen, with the fix when we know it. */
export function OsProblem({ error }: { error: unknown }) {
  const slot = useActionSlot();
  if (!error) return null;
  const { message, fix } = explainOsError(error);
  const note = (
    <Notice tone={fix ? "warn" : "bad"} title={message}>
      {fix}
    </Notice>
  );
  // With a Save-button form open, it's said beside its Save button instead.
  return slot ? createPortal(note, slot) : note;
}

/** Markdown rendered with the site's sanitising pipeline, after a short pause in typing. */
export function useMarkdown(source: string, enabled: boolean, transform?: (s: string) => string) {
  const [html, setHtml] = useState("");
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const t = setTimeout(() => {
      import("@/lib/content/markdown").then(({ renderMarkdown }) =>
        renderMarkdown(transform ? transform(source) : source, { basePath, trusted: false }).then((r) => !cancelled && setHtml(r.html)),
      );
    }, 150);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [source, enabled, transform]);
  return html;
}

export function MarkdownView({ html, empty, onClick }: { html: string; empty: string; onClick?: (e: React.MouseEvent<HTMLDivElement>) => void }) {
  if (!html) return <Spinner label="Rendering…" />;
  return (
    <div className="prose max-w-none" data-empty={empty} onClick={onClick} dangerouslySetInnerHTML={{ __html: html }} />
  );
}

export const COLOR_CLASS: Record<string, string> = {
  gray: "bg-zinc-400",
  red: "bg-red-500",
  orange: "bg-orange-500",
  amber: "bg-amber-500",
  green: "bg-green-500",
  teal: "bg-teal-500",
  blue: "bg-blue-500",
  violet: "bg-violet-500",
  pink: "bg-pink-500",
};

export const PRIORITY: Record<number, { label: string; ring: string; text: string }> = {
  1: { label: "Priority 1", ring: "border-red-500 bg-red-500/10", text: "text-red-500" },
  2: { label: "Priority 2", ring: "border-orange-500 bg-orange-500/10", text: "text-orange-500" },
  3: { label: "Priority 3", ring: "border-blue-500 bg-blue-500/10", text: "text-blue-500" },
  4: { label: "No priority", ring: "border-a-line-strong", text: "text-a-faint" },
};
