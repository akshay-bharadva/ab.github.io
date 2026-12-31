"use client";

// Admin design system: small, dense, calm. Uses only the a-* tokens from
// globals.css, so it looks the same whatever theme the public site uses.
import { ArrowLeft, Loader2, X } from "lucide-react";
import Link from "next/link";
import { createContext, forwardRef, useCallback, useContext, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");
export { cx };

// ── Buttons ──────────────────────────────────────────────────────────────────
type ButtonProps = {
  busy?: boolean;
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "sm" | "md";
  icon?: React.ReactNode;
  ref?: React.Ref<HTMLButtonElement>;
} & React.ButtonHTMLAttributes<HTMLButtonElement>;

export const buttonClass = (variant: ButtonProps["variant"] = "primary", size: ButtonProps["size"] = "md") =>
  cx(
    "inline-flex shrink-0 select-none items-center justify-center gap-1.5 whitespace-nowrap rounded-full font-medium transition-[background,color,box-shadow,opacity] disabled:pointer-events-none disabled:opacity-50",
    // Touch screens (iPad, phones) get taller targets.
    size === "sm" ? "h-8 px-3.5 text-[13px] pointer-coarse:h-9" : "h-9 px-4 text-[13px] pointer-coarse:h-10",
    variant === "primary" && "bg-a-text text-a-bg shadow-sm hover:opacity-90",
    variant === "secondary" && "border border-a-line bg-a-panel text-a-text shadow-[0_1px_1px_oklch(0_0_0/0.04)] hover:bg-a-hover",
    variant === "ghost" && "text-a-muted hover:bg-a-hover hover:text-a-text",
    variant === "danger" && "border border-a-line bg-a-panel text-a-bad hover:border-a-bad/40 hover:bg-a-bad-soft",
  );

/**
 * When a button can't be used yet and `reason` says why, it stays focusable
 * and greyed (aria-disabled), shows the reason as a tooltip and reads it out,
 * and a click (or Enter in its form) does nothing.
 */
function blocked(disabled: boolean | undefined, reason: string | undefined) {
  return Boolean(disabled && reason);
}
const stop = (e: React.MouseEvent) => e.preventDefault();

export function Button({ busy, variant, size, icon, children, className, reason, ...rest }: ButtonProps & { reason?: string }) {
  const held = blocked(rest.disabled, reason) && !busy;
  const why = useId();
  return (
    <button
      {...rest}
      disabled={held ? undefined : busy || rest.disabled}
      aria-disabled={held || undefined}
      aria-describedby={held ? why : rest["aria-describedby"]}
      title={held ? reason : rest.title}
      onClick={held ? stop : rest.onClick}
      aria-busy={busy || undefined}
      className={cx(buttonClass(variant, size), held && "cursor-not-allowed opacity-50 hover:opacity-50", className)}
    >
      {busy ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : icon}
      {children}
      {held && (
        <span id={why} hidden>
          {reason}
        </span>
      )}
    </button>
  );
}

export function IconButton({ label, children, className, reason, ...rest }: { label: string; reason?: string } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  const held = blocked(rest.disabled, reason);
  const why = useId();
  return (
    <button
      type="button"
      aria-label={label}
      title={held ? reason : label}
      {...rest}
      disabled={held ? undefined : rest.disabled}
      aria-disabled={held || undefined}
      aria-describedby={held ? why : rest["aria-describedby"]}
      onClick={held ? stop : rest.onClick}
      className={cx("inline-flex size-8 items-center justify-center rounded-md text-a-muted pointer-coarse:size-10 transition-colors hover:bg-a-hover hover:text-a-text disabled:opacity-40", held && "cursor-not-allowed opacity-40 hover:bg-transparent", className)}
    >
      {children}
      {held && (
        <span id={why} hidden>
          {reason}
        </span>
      )}
    </button>
  );
}

// ── Inputs ───────────────────────────────────────────────────────────────────
export const inputClass =
  "block rounded-xl border border-a-line bg-a-panel px-3 text-[13px] text-a-text shadow-[0_1px_1px_oklch(0_0_0/0.03)] outline-none transition-[border,box-shadow] placeholder:text-a-faint hover:border-a-line-strong focus:border-a-accent focus:ring-3 focus:ring-a-accent/15 aria-[invalid=true]:border-a-bad aria-[invalid=true]:ring-a-bad/15";

/** Full width unless the caller sets its own width (there's no class merging, so drop the default). */
const sized = (className?: string) => (className && /(^|\s)(w-|min-w-|flex-1|flex-\[)/.test(className) ? "" : "w-full");

export const Input = forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...rest }, ref) {
  return <input ref={ref} {...rest} className={cx(inputClass, sized(className), "h-9 pointer-coarse:h-10", className)} />;
});

export const Textarea = forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className, ...rest }, ref) {
  return <textarea ref={ref} {...rest} className={cx(inputClass, sized(className), "py-1.5 leading-relaxed", className)} />;
});

export function Select({ className, ...rest }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...rest} className={cx(inputClass, sized(className), "h-9 pr-7 pointer-coarse:h-10", className)} />;
}

/** Label + control + hint/error, with ids wired for screen readers. */
export function Field({
  id,
  label,
  hint,
  error,
  aside,
  children,
}: {
  id: string;
  label: React.ReactNode;
  hint?: React.ReactNode;
  error?: string;
  aside?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={id} className="text-[12.5px] font-medium text-a-text">
          {label}
        </label>
        {aside && <span className="text-[12px] text-a-faint tabular-nums">{aside}</span>}
      </div>
      {children}
      {error ? (
        <p id={`${id}-error`} className="text-[12px] text-a-bad">
          {error}
        </p>
      ) : (
        hint && <p className="text-[12px] text-a-muted">{hint}</p>
      )}
    </div>
  );
}

export function Toggle({ checked, onChange, label, hint, id }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string; id: string }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <label htmlFor={id} className="min-w-0">
        <span className="block text-[13px] font-medium">{label}</span>
        {hint && <span className="block text-[12px] text-a-muted">{hint}</span>}
      </label>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className="relative mt-0.5 h-5 w-9 shrink-0 rounded-full bg-a-line-strong transition-colors aria-checked:bg-a-accent"
      >
        <span className={cx("absolute top-0.5 left-0.5 size-4 rounded-full bg-white shadow transition-transform", checked && "translate-x-4")} />
      </button>
    </div>
  );
}

// ── Display ──────────────────────────────────────────────────────────────────
type Tone = "neutral" | "ok" | "warn" | "bad" | "accent";
const toneClass: Record<Tone, string> = {
  neutral: "bg-a-hover text-a-muted",
  ok: "bg-a-ok-soft text-a-ok",
  warn: "bg-a-warn-soft text-a-warn",
  bad: "bg-a-bad-soft text-a-bad",
  accent: "bg-a-accent-soft text-a-accent",
};

export function Badge({ tone = "neutral", dot, children }: { tone?: Tone; dot?: boolean; children: React.ReactNode }) {
  return (
    <span className={cx("inline-flex h-5 items-center gap-1.5 rounded-full px-2 text-[11.5px] font-medium whitespace-nowrap", toneClass[tone])}>
      {dot && <span className="size-1.5 rounded-full bg-current" aria-hidden />}
      {children}
    </span>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const tone: Tone = status === "published" ? "ok" : status === "draft" ? "warn" : "neutral";
  return (
    <Badge tone={tone} dot>
      {status[0].toUpperCase() + status.slice(1)}
    </Badge>
  );
}

export function Card({ title, description, actions, children, className, padded = true }: { title?: React.ReactNode; description?: React.ReactNode; actions?: React.ReactNode; children?: React.ReactNode; className?: string; padded?: boolean }) {
  return (
    <section className={cx("a-card", className)}>
      {(title || actions) && (
        <header className={cx("flex items-start justify-between gap-4 px-6 pt-5", padded ? "pb-0" : "pb-4")}>
          <div>
            {title && <h2 className="a-title">{title}</h2>}
            {description && <p className="mt-1 text-[12.5px] text-a-muted">{description}</p>}
          </div>
          {actions}
        </header>
      )}
      <div className={padded ? (title || actions ? "px-6 pt-4 pb-6" : "p-6") : undefined}>{children}</div>
    </section>
  );
}

/**
 * Nothing here yet: a dashed outline where the content will go, so an empty
 * page still has a shape. Inside a card the outline drops away.
 */
/** Moves focus to a page's add field (by CSS selector), for an empty state's "add the first one". */
export function focusField(selector: string) {
  const el = document.querySelector<HTMLElement>(selector);
  el?.scrollIntoView({ block: "center", behavior: "smooth" });
  el?.focus({ preventScroll: true });
}

export function EmptyState({ icon, title, children, action, className }: { icon?: React.ReactNode; title: string; children?: React.ReactNode; action?: React.ReactNode; className?: string }) {
  return (
    <div className={cx("a-empty flex flex-col items-center justify-center rounded-[var(--a-radius)] border border-dashed border-a-line-strong px-6 py-12 text-center", className)}>
      {icon && <div className="mb-3 text-a-faint [&_svg]:size-6">{icon}</div>}
      <p className="a-title">{title}</p>
      {children && <div className="mt-1.5 max-w-md text-[13px] text-a-muted">{children}</div>}
      {action && <div className="mt-5 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}

// ── Page structure ───────────────────────────────────────────────────────────
// One way to start a page and to divide it, used by every screen.

/**
 * The top of a page: an optional small label, the serif title, one line on
 * what the page is for, and the page's own actions (a search, a button) on the
 * right, sitting on the title's baseline. Children go underneath: figures,
 * tabs, a quick-add line.
 */
export function PageHead({ title, eyebrow, lede, actions, children, className }: { title: React.ReactNode; eyebrow?: React.ReactNode; lede?: React.ReactNode; actions?: React.ReactNode; children?: React.ReactNode; className?: string }) {
  return (
    <header className={cx("mb-6", className)} data-page-head>
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          {eyebrow && <p className="a-label mb-2">{eyebrow}</p>}
          <h1 className="a-h1">{title}</h1>
          {lede && <p className="mt-2 max-w-2xl text-[13.5px] leading-relaxed text-a-muted">{lede}</p>}
        </div>
        {actions && <div className="flex max-w-full min-w-0 flex-wrap items-center gap-2 sm:pb-0.5">{actions}</div>}
      </div>
      {children}
    </header>
  );
}

export type Figure = { key?: string; value: React.ReactNode; label: React.ReactNode; href?: string; tone?: "bad" | "warn" | "ok"; testid?: string };
const FIGURE_TONE = { bad: "text-a-bad", warn: "text-a-warn", ok: "text-a-ok" };

/** The numbers that matter on a page, in a row between hairlines: big serif value, small label. */
export function Figures({ items, className }: { items: (Figure | false | null | undefined)[]; className?: string }) {
  const shown = items.filter(Boolean) as Figure[];
  if (!shown.length) return null;
  return (
    <dl className={cx("mt-6 grid grid-cols-2 gap-x-4 gap-y-3 border-y border-a-line py-3 sm:flex sm:flex-wrap", className)}>
      {shown.map((f, i) => (
        <div key={f.key ?? i} data-testid={f.testid} className={cx("relative flex items-center gap-2 sm:border-l sm:border-a-line sm:px-5 sm:first:border-l-0 sm:first:pl-0", f.href && "hover:[&_dd]:text-a-accent")}>
          {/* The label comes first for a screen reader; the number shows first. A link covers the whole figure. */}
          <dt className="order-2 text-[12.5px] text-a-muted">{f.label}</dt>
          <dd className={cx("order-1 a-serif text-[30px] leading-none tabular-nums", f.tone && FIGURE_TONE[f.tone])}>
            {f.href ? (
              <Link href={f.href} className="after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:rounded-md focus-visible:after:outline-2 focus-visible:after:outline-a-accent">
                {f.value}
                <span className="sr-only"> {f.label}</span>
              </Link>
            ) : (
              f.value
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** A section's name, small and spaced, with a hairline running to the right (and an action after it). */
export function SectionHead({ children, action, className, id }: { children: React.ReactNode; action?: React.ReactNode; className?: string; id?: string }) {
  return (
    <div className={cx("flex items-center gap-3", className)}>
      <h2 id={id} className="a-label shrink-0">
        {children}
      </h2>
      <span className="h-px flex-1 bg-a-line" aria-hidden />
      {action}
    </div>
  );
}

export type TabItem<T extends string> = { id: T; label: React.ReactNode; count?: number; icon?: React.ReactNode };

/** Switches between views of one page: quiet pills, the current one filled. */
export function Tabs<T extends string>({ label, items, value, onChange, className }: { label: string; items: TabItem<T>[]; value: T; onChange: (id: T) => void; className?: string }) {
  return (
    <div role="tablist" aria-label={label} className={cx("flex w-fit max-w-full overflow-x-auto rounded-full border border-a-line bg-a-panel p-1", className)}>
      {items.map((t) => (
        <button
          key={t.id}
          role="tab"
          type="button"
          aria-selected={value === t.id}
          onClick={() => onChange(t.id)}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] font-medium whitespace-nowrap text-a-muted hover:text-a-text aria-selected:bg-a-sunken aria-selected:text-a-text [&_svg]:size-3.5"
        >
          {t.icon}
          {t.label}
          {t.count !== undefined && <span className="font-normal text-a-faint tabular-nums">{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

/** A notice. "note" is a side remark: a quiet grey box, ink title, muted text; colour is kept for good, warning and bad. */
export function Notice({ tone = "bad", title, children, action }: { tone?: "bad" | "warn" | "ok" | "accent" | "note"; title?: string; children?: React.ReactNode; action?: React.ReactNode }) {
  if (!title && !children) return null;
  const note = tone === "note";
  return (
    <div role={tone === "bad" ? "alert" : "status"} className={cx("flex items-start justify-between gap-3 rounded-lg px-3 py-2.5 text-[13px]", note ? "border border-a-line bg-a-sunken text-a-text" : toneClass[tone])}>
      <div>
        {title && <p className="font-medium">{title}</p>}
        {children && <div className={cx(title && "mt-0.5", note && "text-a-muted")}>{children}</div>}
      </div>
      {action}
    </div>
  );
}

/** Kept for older call sites: an error notice, or nothing. */
export function ErrorText({ children }: { children: React.ReactNode }) {
  return children ? <Notice tone="bad">{children}</Notice> : null;
}

export function Kbd({ children }: { children: React.ReactNode }) {
  return <kbd className="pointer-coarse:hidden inline-flex h-5 min-w-5 items-center justify-center rounded border border-a-line bg-a-sunken px-1 font-sans text-[11px] text-a-muted">{children}</kbd>;
}

export function Spinner({ label = "Loading" }: { label?: string }) {
  return (
    <span className="inline-flex items-center gap-2 text-[13px] text-a-muted" role="status">
      <Loader2 className="size-4 animate-spin" aria-hidden />
      {label}
    </span>
  );
}

export function Loading({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="flex min-h-48 items-center justify-center" aria-live="polite">
      <Spinner label={label} />
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cx("animate-pulse rounded-md bg-a-hover", className)} />;
}

// ── One-time code: six boxes over one real input ─────────────────────────────
/**
 * One real <input> (so autofill from authenticators, paste and screen readers
 * just work) drawn as six boxes. Calls onComplete when the sixth digit lands.
 */
export function OtpInput({ value, onChange, onComplete, autoFocus = true, invalid }: { value: string; onChange: (v: string) => void; onComplete?: (code: string) => void; autoFocus?: boolean; invalid?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  const digits = value.replace(/\D/g, "").slice(0, 6);
  useEffect(() => {
    if (autoFocus) ref.current?.focus();
  }, [autoFocus]);
  return (
    <div className="relative">
      <input
        ref={ref}
        id="otp"
        aria-label="6-digit code"
        aria-invalid={invalid || undefined}
        value={digits}
        onChange={(e) => {
          const next = e.target.value.replace(/\D/g, "").slice(0, 6);
          onChange(next);
          if (next.length === 6) onComplete?.(next);
        }}
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]*"
        maxLength={6}
        required
        className="peer absolute inset-0 z-10 h-full w-full cursor-text opacity-0"
      />
      <div className="grid grid-cols-6 gap-2" aria-hidden>
        {Array.from({ length: 6 }, (_, i) => {
          const active = i === Math.min(digits.length, 5);
          return (
            <div
              key={i}
              className={cx(
                "flex h-12 items-center justify-center rounded-lg border bg-a-panel text-[20px] font-semibold tabular-nums transition-[border,box-shadow]",
                invalid ? "border-a-bad" : "border-a-line",
                active && "peer-focus:border-a-accent peer-focus:ring-3 peer-focus:ring-a-accent/15",
                i === 2 && "mr-2",
              )}
            >
              {digits[i] ?? ""}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Where a drawer's changes stand. "auto" drawers save each change as it is made. */
export type SaveStatus = "idle" | "saving" | "saved" | "error";

type DrawerCtx = { status?: SaveStatus; retry?: () => void; close: () => void; setDirty: (d: boolean) => void };
const DrawerContext = createContext<DrawerCtx | null>(null);

/**
 * For a drawer that saves as you go: wrap each save in track(), pass status
 * and retry to the Drawer, and its header shows "Saving…", "Saved" or "Not
 * saved". A save that resolves to false (it caught its own error) counts as
 * not saved. `key` is the record's id: open another record and the status
 * starts over.
 *
 * Give track() a function rather than a promise and a failed save is kept:
 * the header offers Try again, the save is tried again by itself when the
 * browser comes back online, and the status stays "Not saved" until every
 * kept save has gone through, so a later success can't hide an earlier loss.
 */
export function useSaveStatus(key?: string) {
  const [st, setSt] = useState<{ key?: string; status: SaveStatus }>({ key, status: "idle" });
  const last = useRef(0);
  const failed = useRef<{ key?: string; jobs: (() => unknown)[] }>({ key, jobs: [] });
  const track = useCallback(
    async <T,>(work: Promise<T> | T | (() => Promise<T> | T)): Promise<T> => {
      const id = ++last.current;
      if (failed.current.key !== key) failed.current = { key, jobs: [] };
      const jobs = failed.current.jobs;
      const job = typeof work === "function" ? (work as () => Promise<T> | T) : null;
      setSt({ key, status: "saving" });
      let ok = false;
      try {
        const r = (await (job ? job() : work)) as T;
        ok = r !== false;
        return r;
      } finally {
        if (job) {
          const at = jobs.indexOf(job);
          if (ok && at >= 0) jobs.splice(at, 1);
          if (!ok && at < 0) jobs.push(job);
        }
        if (id === last.current) setSt({ key, status: ok && jobs.length === 0 ? "saved" : "error" });
      }
    },
    [key],
  );
  const retry = useCallback(async () => {
    for (const job of [...failed.current.jobs]) await track(job).catch(() => undefined);
  }, [track]);
  useEffect(() => {
    const back = () => void (failed.current.jobs.length && retry());
    window.addEventListener("online", back);
    return () => window.removeEventListener("online", back);
  }, [retry]);
  return { status: st.key === key ? st.status : ("idle" as SaveStatus), track, retry };
}

/**
 * While an editor holds work that isn't saved: closing or reloading the tab
 * asks first (the browser words it), and coming back online tries again.
 */
export function useUnsavedGuard(unsaved: boolean, retry?: () => void) {
  useEffect(() => {
    if (!unsaved) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    const back = () => retry?.();
    window.addEventListener("beforeunload", warn);
    window.addEventListener("online", back);
    return () => {
      window.removeEventListener("beforeunload", warn);
      window.removeEventListener("online", back);
    };
  }, [unsaved, retry]);
}

/** A form inside a drawer reports unsaved edits, so closing asks first. */
export function useDrawerDirty(dirty: boolean) {
  const ctx = useContext(DrawerContext);
  const setDirty = ctx?.setDirty;
  useEffect(() => {
    setDirty?.(dirty);
    return () => setDirty?.(false);
  }, [dirty, setDirty]);
}

const WIDE = "(min-width: 1024px)";
const subscribeWide = (cb: () => void) => {
  const mq = matchMedia(WIDE);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
};
const useWide = () => useSyncExternalStore(subscribeWide, () => matchMedia(WIDE).matches, () => true);

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"]), [contenteditable="true"]';

/**
 * A record's details and form, in a drawer: from the right on a wide screen,
 * where the page beside it stays usable (open another row and the drawer
 * follows), and as a sheet from the bottom on a phone, over a dimmed page.
 * Esc, the close button in the panel, or a tap on the dimmed page closes it;
 * focus goes back where it was. The first child is the panel's header and
 * stays in view while the body scrolls.
 *
 * Two ways of saving, each said out loud: a drawer given `status` saves as you
 * go and its header says how that's going; a form with a Save button reports
 * `dirty` (or calls useDrawerDirty), and then the drawer holds the page (no
 * clicking away into another row) and asks before throwing the edits away.
 * As a sheet, or while holding edits, it is a modal dialog: Tab stays inside.
 */
// How many records are open in the column; the shell folds its sidebar to
// icons while one is, so the page keeps its room (Finder's parent column).
let openRecords = 0;
const recordListeners = new Set<() => void>();
const subscribeRecords = (cb: () => void) => {
  recordListeners.add(cb);
  return () => void recordListeners.delete(cb);
};
/** Whether a record is open in the column beside the page. */
export const useRecordOpen = () => useSyncExternalStore(subscribeRecords, () => openRecords > 0, () => false);

export function Drawer({ label, onClose, children, testId, status, onRetry, dirty: dirtyProp = false }: { label: string; onClose: () => void; children: React.ReactNode; testId?: string; status?: SaveStatus; onRetry?: () => void; dirty?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [childDirty, setChildDirty] = useState(false);
  const [asking, setAsking] = useState(false);
  const wide = useWide();
  const edited = dirtyProp || childDirty;
  // A change that didn't save holds the drawer just like an unsaved form.
  const lost = status === "error";
  const dirty = edited || lost;
  const modal = !wide || dirty;
  const close = useCallback(() => (dirty ? setAsking(true) : onClose()), [dirty, onClose]);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const el = ref.current;
    if (el && !el.contains(document.activeElement)) el.focus({ preventScroll: true });
    return () => {
      if (before && document.contains(before) && !document.activeElement?.closest("[data-drawer]")) before.focus({ preventScroll: true });
    };
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (document.querySelector('[aria-modal="true"]:not([data-drawer])')) return; // a menu or dialog above handles its own Esc
      e.preventDefault();
      if (asking) setAsking(false);
      else close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close, asking]);
  useEffect(() => {
    openRecords++;
    recordListeners.forEach((l) => l());
    return () => {
      openRecords--;
      recordListeners.forEach((l) => l());
    };
  }, []);
  useUnsavedGuard(dirty); // closing the tab asks too
  const value = useMemo<DrawerCtx>(() => ({ status, retry: onRetry, close, setDirty: setChildDirty }), [status, onRetry, close]);
  // The record opens in the column beside the page (the shell's #record-column):
  // the page narrows, nothing is covered. On a phone that column is the whole
  // screen, with Back. Outside the shell it falls back to a panel over <main>.
  const column = typeof document === "undefined" ? null : document.getElementById("record-column");
  const host = column ?? (typeof document === "undefined" ? null : (document.querySelector<HTMLElement>("main#main") ?? document.querySelector<HTMLElement>(".admin-app")));
  if (!host) return null;
  return createPortal(
    <DrawerContext.Provider value={value}>
      {/* While edits are unsaved, a clear layer over the page sends clicks there to "Discard your changes?". */}
      {modal && wide && <div className="fixed inset-0 z-40" onClick={close} aria-hidden data-drawer-backdrop />}
      <div
        ref={ref}
        role="dialog"
        aria-label={label}
        aria-modal={modal || undefined}
        tabIndex={-1}
        data-drawer
        data-testid={testId}
        data-dirty={dirty || undefined}
        onKeyDown={(e) => {
          if (e.key !== "Tab" || !modal) return;
          const items = [...e.currentTarget.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((x) => x.offsetParent !== null || x === document.activeElement);
          if (!items.length) return;
          const first = items[0];
          const last = items[items.length - 1];
          if (e.shiftKey && (document.activeElement === first || document.activeElement === e.currentTarget)) {
            e.preventDefault();
            last.focus();
          } else if (!e.shiftKey && document.activeElement === last) {
            e.preventDefault();
            first.focus();
          }
        }}
        className={cx(
          "a-drawer a-card flex flex-col overflow-y-auto overscroll-contain outline-none",
          column
            ? "relative z-[41] h-full rounded-none border-0 pb-[env(safe-area-inset-bottom)] lg:rounded-[var(--a-radius)] lg:border lg:pb-0"
            : "fixed inset-x-0 bottom-0 z-40 max-h-[88dvh] rounded-b-none shadow-a-lg lg:inset-x-auto lg:top-3 lg:right-3 lg:bottom-3 lg:max-h-none lg:w-[440px] lg:rounded-b-[var(--a-radius)]",
          "[&>:first-child]:sticky [&>:first-child]:top-0 [&>:first-child]:z-10 [&>:first-child]:bg-a-panel",
        )}
      >
        {children}
        {asking && <DiscardBar lost={lost && !edited} onKeep={() => setAsking(false)} onDiscard={onClose} />}
      </div>
    </DrawerContext.Provider>,
    host,
  );
}

function DiscardBar({ lost, onKeep, onDiscard }: { lost: boolean; onKeep: () => void; onDiscard: () => void }) {
  const keep = useRef<HTMLButtonElement>(null);
  useEffect(() => keep.current?.focus(), []);
  return (
    <div role="alertdialog" aria-label="Unsaved changes" aria-describedby="drawer-discard-text" className="a-fade sticky bottom-0 z-20 mt-auto flex flex-wrap items-center gap-2 border-t border-a-line bg-a-panel px-4 py-3 shadow-a-lg">
      <p id="drawer-discard-text" className="mr-auto text-[13px] font-medium">
        {lost ? "A change didn’t save. Close and lose it?" : "Discard your changes?"}
      </p>
      <Button ref={keep} size="sm" variant="secondary" onClick={onKeep}>
        Keep editing
      </Button>
      <Button size="sm" variant="danger" onClick={onDiscard}>
        Discard
      </Button>
    </div>
  );
}

/** Closes the drawer it sits in, asking first if there are unsaved edits. */
export function useDrawerClose(fallback: () => void) {
  return useContext(DrawerContext)?.close ?? fallback;
}

/** "Saves as you go" in a drawer that does, then how the last save went. */
export function SaveState() {
  const ctx = useContext(DrawerContext);
  const status = ctx?.status;
  if (status === undefined) return null;
  const text = { idle: "Saves as you go", saving: "Saving…", saved: "Saved", error: "Not saved" }[status];
  return (
    <span className="flex shrink-0 items-center gap-1.5">
      <span role="status" className={cx("text-[12px]", status === "error" ? "font-medium text-a-bad" : "text-a-faint")} data-save-state={status}>
        {text}
      </span>
      {status === "error" && ctx?.retry && (
        <Button size="sm" variant="secondary" onClick={ctx.retry}>
          Try again
        </Button>
      )}
    </span>
  );
}

// While a Save-button form is open in a drawer, the page's problem (a save
// that failed, the database away) is said in the form's action row, where the
// eye is after pressing Save, not at the top of a page the sheet may cover.
let actionSlot: HTMLElement | null = null;
const slotListeners = new Set<() => void>();
const setActionSlot = (el: HTMLElement | null) => {
  if (actionSlot === el) return;
  actionSlot = el;
  for (const f of slotListeners) f();
};
const subscribeSlot = (cb: () => void) => {
  slotListeners.add(cb);
  return () => void slotListeners.delete(cb);
};
/** The open form's action row, if a Save-button form is open in a drawer. */
export function useActionSlot() {
  return useSyncExternalStore(subscribeSlot, () => actionSlot, () => null);
}

/**
 * A Save-button form's buttons. In a drawer they stay in view at the bottom
 * while the form scrolls, with a note while there are unsaved edits; elsewhere
 * they are an ordinary row.
 */
export function DrawerActions({ children, dirty }: { children: React.ReactNode; dirty?: boolean }) {
  const inDrawer = useContext(DrawerContext) !== null;
  return (
    <div className={cx("flex flex-wrap items-center gap-2", inDrawer && "sticky bottom-0 z-10 -mx-4 border-t border-a-line bg-a-panel px-4 py-3")} data-drawer-actions>
      {inDrawer && <div ref={setActionSlot} className="w-full empty:hidden" data-drawer-problem />}
      {children}
      {dirty && <span className="ml-auto text-[12px] text-a-muted">Unsaved changes</span>}
    </div>
  );
}

/** Back on a phone (the record fills the screen), a cross beside the page. */
const CloseIcon = () => (
  <>
    <ArrowLeft className="size-4 lg:hidden" />
    <X className="hidden size-4 lg:block" />
  </>
);

/** A drawer's close button: asks first when there are unsaved edits. */
export function CloseButton({ label = "Close", onClose }: { label?: string; onClose: () => void }) {
  const close = useDrawerClose(onClose);
  return (
    <IconButton label={label} onClick={close}>
      <CloseIcon />
    </IconButton>
  );
}

/** A drawer's header: the record's name, how saving is going, and a close button. */
export function DrawerHead({ title, onClose, closeLabel = "Close", children }: { title: React.ReactNode; onClose: () => void; closeLabel?: string; children?: React.ReactNode }) {
  const close = useDrawerClose(onClose);
  return (
    <div className="flex items-center justify-between gap-2 border-b border-a-line py-2 pr-4 pl-2 lg:pl-4">
      {/* On a phone the record is the whole screen: Back sits where the eye expects it. */}
      <IconButton label={closeLabel} onClick={close} className="lg:hidden">
        <ArrowLeft className="size-4" />
      </IconButton>
      <p className="min-w-0 flex-1 truncate text-[14px] font-semibold">{title}</p>
      <div className="flex shrink-0 items-center gap-1">
        <SaveState />
        {children}
        <IconButton label={closeLabel} onClick={close} className="hidden lg:inline-flex">
          <X className="size-4" />
        </IconButton>
      </div>
    </div>
  );
}
