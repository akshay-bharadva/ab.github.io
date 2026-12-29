"use client";
// "Clear your head": one line of whatever is on your mind. It shows where the
// line will go before you save it; Tab (or a tap on another kind) changes it.
import { ArrowRight, CornerDownLeft, Sparkles } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { describeDraft, parseCapture, type CaptureContext, type Draft } from "@/lib/os/capture";
import { loadCaptureContext, saveDraft } from "@/lib/os/capture-save";
import { isoDay } from "@/lib/os/quick-add";
import { buttonClass, cx, Kbd } from "../admin-ui";
import { useToast } from "../toast";
import { OsProblem } from "./shared";
import { useRuleNotice } from "./rule-notice";

const EXAMPLES = ["$6 coffee", "gym fri 5:30pm", "worried about rent", "water", "call bank tmrw 2pm", "grateful for a quiet drive", "read 20 min", "note: idea for a post"];

/** Fired on window after a capture is saved or undone, so open screens can refresh. */
export const CAPTURED = "os-captured";

/** Saves a draft and shows a toast you can undo from. Shared with the command menu. */
export function useSaveCapture(after?: () => void) {
  const { toast } = useToast();
  const notice = useRuleNotice();
  const onSaved = () => {
    after?.();
    window.dispatchEvent(new Event(CAPTURED));
  };
  return async (draft: Draft) => {
    const saved = await saveDraft(draft);
    onSaved?.();
    toast({
      tone: "ok",
      title: saved.title,
      body: (
        <span className="flex gap-3">
          <Link href={saved.href} className="underline-offset-2 hover:text-a-text hover:underline">
            Open
          </Link>
          <button
            type="button"
            className="underline-offset-2 hover:text-a-text hover:underline"
            onClick={async (e) => {
              const btn = e.currentTarget;
              btn.disabled = true;
              try {
                await saved.undo();
                onSaved?.();
                toast({ tone: "info", title: "Undone" });
              } catch {
                toast({ tone: "bad", title: "Couldn’t undo that", body: "Open it and remove it there." });
              }
            }}
          >
            Undo
          </button>
        </span>
      ),
    });
    notice(saved.ran ?? null, onSaved);
  };
}

export function CaptureBox({ autoFocus = false, onSaved, onEmptyEscape, hero = false }: { autoFocus?: boolean; onSaved?: () => void; onEmptyEscape?: () => void; hero?: boolean } = {}) {
  const [ctx, setCtx] = useState<CaptureContext | null>(null);
  const [text, setText] = useState("");
  const [pick, setPick] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [example] = useState(() => Math.floor(Math.random() * EXAMPLES.length));
  const input = useRef<HTMLInputElement>(null);
  const save = useSaveCapture(onSaved);

  useEffect(() => {
    loadCaptureContext().then(setCtx, (e) => {
      setError(e);
      setCtx({});
    });
  }, []);

  // In the phone sheet: ready to type as soon as it can save.
  useEffect(() => {
    if (autoFocus && ctx) input.current?.focus();
  }, [autoFocus, ctx]);

  // "c" anywhere on the page (outside a field) jumps here.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "c" || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      e.preventDefault();
      input.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const drafts = useMemo(() => (ctx ? parseCapture(text, new Date(), ctx) : []), [text, ctx]);
  const chosen = drafts[Math.min(pick, drafts.length - 1)] ?? null;
  const today = isoDay(new Date());
  const shown = chosen ? describeDraft(chosen, today) : null;

  const submit = async () => {
    if (!chosen || busy) return;
    setBusy(true);
    setError(null);
    try {
      await save(chosen);
      setText("");
      setPick(0);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
      input.current?.focus();
    }
  };

  return (
    <section aria-label="Clear your head" data-testid="capture" className={cx("a-card focus-within:border-a-accent focus-within:ring-3 focus-within:ring-a-accent/15", hero ? "rounded-2xl" : "mb-4")}>
      <form
        className={cx("flex items-center gap-2", hero ? "px-5" : "px-3")}
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <Sparkles className="size-4 shrink-0 text-a-accent" aria-hidden />
        <label htmlFor="capture-input" className="sr-only">
          Clear your head: type anything, it goes where it belongs
        </label>
        <input
          id="capture-input"
          ref={input}
          value={text}
          autoComplete="off"
          disabled={!ctx}
          onChange={(e) => {
            setText(e.target.value);
            setPick(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape" && text) {
              e.preventDefault();
              setText("");
              setPick(0);
            } else if (e.key === "Escape") {
              onEmptyEscape?.();
            } else if (e.key === "Tab" && text.trim() && drafts.length > 1) {
              e.preventDefault();
              setPick((p) => (Math.min(p, drafts.length - 1) + (e.shiftKey ? drafts.length - 1 : 1)) % drafts.length);
            }
          }}
          placeholder={`Clear your head… try “${EXAMPLES[example]}”`}
          aria-describedby="capture-preview"
          className={cx("min-w-0 flex-1 bg-transparent outline-none placeholder:text-a-faint", hero ? "h-14 text-[16px]" : "h-12 text-[14.5px]")}
        />
        {text.trim() ? (
          <button type="submit" disabled={!chosen || busy} className={cx(buttonClass("primary", "sm"), "shrink-0")}>
            Save <CornerDownLeft className="size-3.5" aria-hidden />
          </button>
        ) : (
          <span className="hidden shrink-0 sm:block">
            <Kbd>C</Kbd>
          </span>
        )}
      </form>

      <div id="capture-preview" aria-live="polite" className={cx("border-t border-a-line px-3 py-2 text-[12.5px]", !text.trim() && "hidden")}>
        {shown && (
          <>
            <p className="flex min-w-0 items-center gap-2" data-testid="capture-guess" data-kind={chosen!.kind}>
              <ArrowRight className="size-3.5 shrink-0 text-a-faint" aria-hidden />
              <span className="shrink-0 rounded bg-a-accent-soft px-1.5 py-0.5 font-medium text-a-accent">{shown.kind}</span>
              <span className="min-w-0 truncate text-a-muted">{shown.detail}</span>
            </p>
            {drafts.length > 1 && (
              <div className="mt-1.5 flex flex-wrap items-center gap-1" role="group" aria-label="Save it as">
                {drafts.map((d, i) => {
                  const label = describeDraft(d, today).kind;
                  const on = d === chosen;
                  return (
                    <button
                      key={d.kind}
                      type="button"
                      aria-pressed={on}
                      onClick={() => {
                        setPick(i);
                        input.current?.focus();
                      }}
                      className={cx("rounded-full border px-2 py-0.5 text-[11.5px] pointer-coarse:px-3 pointer-coarse:py-1.5", on ? "border-a-accent text-a-accent" : "border-a-line text-a-muted hover:border-a-line-strong hover:text-a-text")}
                    >
                      {label}
                    </button>
                  );
                })}
                <span className="ml-auto hidden text-a-faint sm:inline">
                  <Kbd>Tab</Kbd> another kind · <Kbd>Enter</Kbd> save
                </span>
              </div>
            )}
          </>
        )}
      </div>
      {!!error && (
        <div className="px-3 pb-3">
          <OsProblem error={error} />
        </div>
      )}
    </section>
  );
}
