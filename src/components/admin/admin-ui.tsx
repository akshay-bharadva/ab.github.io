"use client";

import { useEffect, useRef } from "react";

export function Panel({ title, intro, children }: { title: string; intro?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-sm py-16">
      <h1 className="text-step-2">{title}</h1>
      {intro && <div className="mt-2 text-muted">{intro}</div>}
      <div className="mt-8">{children}</div>
    </div>
  );
}

export function Field({
  label,
  hint,
  ...input
}: { label: string; hint?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="block">
      <span className="text-step--1 font-medium">{label}</span>
      <input
        {...input}
        className="mt-1.5 block h-11 w-full rounded-[var(--radius-sm)] border border-border bg-surface px-3 text-text outline-none transition-colors focus:border-accent focus-visible:ring-2 focus-visible:ring-accent/40"
      />
      {hint && <span className="mt-1 block text-step--1 text-muted">{hint}</span>}
    </label>
  );
}

/** One-time-code input: numeric keyboard, autofill from authenticators, auto-focus. */
export function CodeField({ value, onChange, autoFocus = true }: { value: string; onChange: (v: string) => void; autoFocus?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (autoFocus) ref.current?.focus();
  }, [autoFocus]);
  return (
    <label className="block">
      <span className="text-step--1 font-medium">6-digit code</span>
      <input
        ref={ref}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9 ]*"
        maxLength={7}
        required
        className="tabular mt-1.5 block h-14 w-full rounded-[var(--radius-sm)] border border-border bg-surface px-3 text-center font-mono text-step-2 tracking-[0.4em] text-text outline-none focus:border-accent focus-visible:ring-2 focus-visible:ring-accent/40"
      />
    </label>
  );
}

export function Button({
  busy,
  variant = "primary",
  children,
  ...rest
}: { busy?: boolean; variant?: "primary" | "quiet" | "danger" } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  const styles = {
    primary: "bg-text text-bg hover:opacity-90",
    quiet: "border border-border hover:bg-surface-2",
    danger: "border border-red-500/50 text-red-600 hover:bg-red-500/10 dark:text-red-400",
  }[variant];
  return (
    <button
      {...rest}
      disabled={busy || rest.disabled}
      aria-busy={busy || undefined}
      className={`inline-flex h-11 items-center justify-center rounded-[var(--radius-sm)] px-4 font-medium transition disabled:cursor-not-allowed disabled:opacity-60 ${styles} ${rest.className ?? ""}`}
    >
      {busy ? "Working…" : children}
    </button>
  );
}

export function ErrorText({ children }: { children: React.ReactNode }) {
  if (!children) return null;
  return (
    <p role="alert" className="rounded-[var(--radius-sm)] border border-red-500/40 bg-red-500/10 px-3 py-2 text-step--1 text-red-700 dark:text-red-300">
      {children}
    </p>
  );
}

export function Loading({ label = "Checking your session…" }: { label?: string }) {
  return (
    <p className="py-24 text-center text-muted" aria-live="polite">
      {label}
    </p>
  );
}
