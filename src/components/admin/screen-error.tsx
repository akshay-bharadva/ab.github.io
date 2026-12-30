"use client";

import { catchError, type ErrorInfo } from "next/error";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Button, buttonClass } from "./admin-ui";

/** What a bug report needs: the message, where, when, which browser, and the stack. */
export function crashDetails(error: unknown, where: string, agent: string, at = new Date()): string {
  const e = error instanceof Error ? error : null;
  const message = e ? `${e.name}: ${e.message}` : String(error);
  return [message, "", `Page: ${where}`, `Time: ${at.toISOString()}`, `Browser: ${agent}`, ...(e?.stack ? ["", e.stack] : [])].join("\n");
}

/**
 * Said in place of a screen (or the whole admin) when a bug stops it from
 * drawing: what happened, that saved work is safe, and three ways on — try
 * again, reload, or copy the details for a bug report.
 */
export function CrashNotice({ error, retry, home = false }: { error: unknown; retry: () => void; home?: boolean }) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [copied, setCopied] = useState<"no" | "yes" | "failed">("no");
  useEffect(() => {
    console.error(error); // for the browser's console and any reporting hooked to it
    heading.current?.focus({ preventScroll: true });
  }, [error]);
  const message = error instanceof Error ? error.message : String(error);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(crashDetails(error, location.pathname + location.search, navigator.userAgent));
      setCopied("yes");
    } catch {
      setCopied("failed");
    }
  };
  return (
    <section className="mx-auto max-w-xl py-10" data-crash aria-labelledby="crash-title">
      <p className="text-[12px] font-medium tracking-wide text-a-bad uppercase">Something broke</p>
      <h1 id="crash-title" ref={heading} tabIndex={-1} className="a-serif mt-2 text-[26px] leading-tight outline-none">
        This screen hit a problem
      </h1>
      <p className="mt-3 text-[14px] text-a-muted">
        It’s a bug in the app, not something you did. What’s already saved is safe; a change made in the last moment may need doing again. Try again first; if it keeps happening, reload the page.
      </p>
      <div className="mt-5 flex flex-wrap items-center gap-2">
        <Button onClick={retry}>Try again</Button>
        <Button variant="secondary" onClick={() => location.reload()}>
          Reload the page
        </Button>
        {home && (
          <Link href="/admin/" className={buttonClass("ghost")}>
            Go to Today
          </Link>
        )}
      </div>
      <details className="mt-6 rounded-lg border border-a-line bg-a-sunken px-3 py-2 text-[13px]">
        <summary className="cursor-pointer font-medium">What went wrong</summary>
        <p className="mt-2 font-mono text-[12px] break-words text-a-muted">{message || "No message was given."}</p>
        <div className="mt-3 flex items-center gap-2">
          <Button size="sm" variant="secondary" onClick={copy}>
            Copy details for a bug report
          </Button>
          <span role="status" className="text-[12px] text-a-muted">
            {copied === "yes" ? "Copied." : copied === "failed" ? "Couldn’t copy: select the text above instead." : ""}
          </span>
        </div>
      </details>
    </section>
  );
}

/** Wraps a screen inside the shell: a bug in it leaves the sidebar and header working. */
export const ScreenBoundary = catchError(function ScreenFallback(_props: object, { error, retry }: ErrorInfo) {
  return <CrashNotice error={error} retry={retry} />;
});
