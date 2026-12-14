"use client";

// Admin design system: small, dense, calm. Uses only the a-* tokens from
// globals.css, so it looks the same whatever theme the public site uses.
import { Loader2 } from "lucide-react";
import { forwardRef, useEffect, useRef } from "react";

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
    "inline-flex shrink-0 select-none items-center justify-center gap-1.5 whitespace-nowrap rounded-md font-medium transition-[background,color,box-shadow,opacity] disabled:pointer-events-none disabled:opacity-50",
    // Touch screens (iPad, phones) get taller targets.
    size === "sm" ? "h-7 px-2.5 text-[13px] pointer-coarse:h-9" : "h-8 px-3 text-[13px] pointer-coarse:h-10",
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
  "block rounded-md border border-a-line bg-a-panel px-2.5 text-[13px] text-a-text shadow-[0_1px_1px_oklch(0_0_0/0.03)] outline-none transition-[border,box-shadow] placeholder:text-a-faint hover:border-a-line-strong focus:border-a-accent focus:ring-3 focus:ring-a-accent/15 aria-[invalid=true]:border-a-bad aria-[invalid=true]:ring-a-bad/15";

/** Full width unless the caller sets its own width (there's no class merging, so drop the default). */
const sized = (className?: string) => (className && /(^|\s)(w-|min-w-|flex-1|flex-\[)/.test(className) ? "" : "w-full");

export const Input = forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...rest }, ref) {
  return <input ref={ref} {...rest} className={cx(inputClass, sized(className), "h-8 pointer-coarse:h-10", className)} />;
});

export const Textarea = forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className, ...rest }, ref) {
  return <textarea ref={ref} {...rest} className={cx(inputClass, sized(className), "py-1.5 leading-relaxed", className)} />;
});

export function Select({ className, ...rest }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...rest} className={cx(inputClass, sized(className), "h-8 pr-7 pointer-coarse:h-10", className)} />;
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
    <section className={cx("rounded-xl border border-a-line bg-a-panel shadow-a", className)}>
      {(title || actions) && (
        <header className="flex items-start justify-between gap-4 border-b border-a-line px-4 py-3">
          <div>
            {title && <h2 className="text-[13.5px] font-semibold">{title}</h2>}
            {description && <p className="mt-0.5 text-[12.5px] text-a-muted">{description}</p>}
          </div>
          {actions}
        </header>
      )}
      <div className={padded ? "p-4" : undefined}>{children}</div>
    </section>
  );
}

export function EmptyState({ icon, title, children, action }: { icon?: React.ReactNode; title: string; children?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
      {icon && <div className="mb-3 flex size-10 items-center justify-center rounded-lg border border-a-line bg-a-sunken text-a-muted">{icon}</div>}
      <p className="text-[14px] font-medium">{title}</p>
      {children && <div className="mt-1 max-w-sm text-[13px] text-a-muted">{children}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Notice({ tone = "bad", title, children, action }: { tone?: "bad" | "warn" | "ok" | "accent"; title?: string; children?: React.ReactNode; action?: React.ReactNode }) {
  if (!title && !children) return null;
  return (
    <div role={tone === "bad" ? "alert" : "status"} className={cx("flex items-start justify-between gap-3 rounded-lg px-3 py-2.5 text-[13px]", toneClass[tone])}>
      <div>
        {title && <p className="font-medium">{title}</p>}
        {children && <div className={title ? "mt-0.5 opacity-90" : undefined}>{children}</div>}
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
