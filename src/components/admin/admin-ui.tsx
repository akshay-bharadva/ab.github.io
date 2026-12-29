"use client";

// Admin design system: small, dense, calm. Uses only the a-* tokens from
// globals.css, so it looks the same whatever theme the public site uses.
import { Loader2, X } from "lucide-react";
import Link from "next/link";
import { forwardRef, useEffect, useRef } from "react";
import { createPortal } from "react-dom";

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");
export { cx };

// ── Buttons ──────────────────────────────────────────────────────────────────
type ButtonProps = {
  busy?: boolean;
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "sm" | "md";
  icon?: React.ReactNode;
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

export function Button({ busy, variant, size, icon, children, className, ...rest }: ButtonProps) {
  return (
    <button {...rest} disabled={busy || rest.disabled} aria-busy={busy || undefined} className={cx(buttonClass(variant, size), className)}>
      {busy ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : icon}
      {children}
    </button>
  );
}

export function IconButton({ label, children, className, ...rest }: { label: string } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      {...rest}
      className={cx("inline-flex size-8 items-center justify-center rounded-md text-a-muted pointer-coarse:size-10 transition-colors hover:bg-a-hover hover:text-a-text", className)}
    >
      {children}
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
        {actions && <div className="flex flex-wrap items-center gap-2 sm:pb-0.5">{actions}</div>}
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
          <dd className={cx("a-serif text-[30px] leading-none tabular-nums", f.tone && FIGURE_TONE[f.tone])}>{f.value}</dd>
          <dt className="text-[12.5px] text-a-muted">{f.label}</dt>
          {f.href && <Link href={f.href} className="absolute inset-0" aria-label={typeof f.label === "string" ? `${f.value} ${f.label}` : undefined} />}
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
        {children && <div className={cx(title && "mt-0.5", note ? "text-a-muted" : title && "opacity-90")}>{children}</div>}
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

/**
 * A record's details and form, in a drawer: from the right on a wide screen,
 * where the page beside it stays usable (open another row and the drawer
 * follows), and as a sheet from the bottom on a phone, over a dimmed page.
 * Esc, the close button in the panel, or a tap on the dimmed page closes it;
 * focus goes back where it was. The first child is the panel's header and
 * stays in view while the body scrolls.
 */
export function Drawer({ label, onClose, children, testId }: { label: string; onClose: () => void; children: React.ReactNode; testId?: string }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const el = ref.current;
    if (el && !el.contains(document.activeElement)) el.focus({ preventScroll: true });
    return () => {
      if (before && document.contains(before) && !document.activeElement?.closest("aside[data-drawer]")) before.focus({ preventScroll: true });
    };
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (document.querySelector('[aria-modal="true"]:not([data-drawer])')) return; // a menu or dialog above handles its own Esc
      onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  // Rendered straight into <main> (still the page's main region, and inside the
  // admin theme), so no screen's own layout can box it in or draw over it.
  const host = typeof document === "undefined" ? null : (document.querySelector<HTMLElement>("main#main") ?? document.querySelector<HTMLElement>(".admin-app"));
  if (!host) return null;
  return createPortal(
    <>
      <div className="a-fade fixed inset-0 z-40 bg-black/30 lg:hidden" onClick={onClose} aria-hidden />
      <aside
        ref={ref}
        role="dialog"
        aria-label={label}
        tabIndex={-1}
        data-drawer
        data-testid={testId}
        className={cx(
          "a-drawer a-card fixed z-40 flex flex-col overflow-y-auto overscroll-contain shadow-a-lg outline-none",
          "inset-x-0 bottom-0 max-h-[88dvh] rounded-b-none pb-[env(safe-area-inset-bottom)]",
          "lg:inset-x-auto lg:top-3 lg:right-3 lg:bottom-3 lg:max-h-none lg:w-[440px] lg:rounded-b-[var(--a-radius)] lg:pb-0",
          "[&>:nth-child(2)]:sticky [&>:nth-child(2)]:top-0 [&>:nth-child(2)]:z-10 [&>:nth-child(2)]:bg-a-panel",
        )}
      >
        <div className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-a-line-strong lg:hidden" aria-hidden />
        {children}
      </aside>
    </>,
    host,
  );
}

/** A drawer's header: the record's name and a close button. */
export function DrawerHead({ title, onClose, closeLabel = "Close", children }: { title: React.ReactNode; onClose: () => void; closeLabel?: string; children?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2 border-b border-a-line px-4 py-2">
      <p className="min-w-0 truncate text-[14px] font-semibold">{title}</p>
      <div className="flex shrink-0 items-center gap-1">
        {children}
        <IconButton label={closeLabel} onClick={onClose}>
          <X className="size-4" />
        </IconButton>
      </div>
    </div>
  );
}
