"use client";

import { useState } from "react";
import { liveEnabled, submitMessage } from "@/lib/live";

const REASONS = [
  { value: "job", label: "A full-time role" },
  { value: "freelance", label: "A freelance project" },
  { value: "collab", label: "A collaboration" },
  { value: "speaking", label: "Speaking or a podcast" },
  { value: "other", label: "Just saying hello" },
];

const field =
  "mt-1.5 block w-full rounded-[var(--radius-sm)] border border-border bg-bg px-3 text-text outline-none transition-colors focus:border-accent focus-visible:ring-2 focus-visible:ring-accent/40";

/**
 * Live mode: a real form that lands in the admin inbox. If sending fails, the
 * text is kept and an email link is offered with it filled in. Static mode:
 * renders `fallback` (the email-first reason links) unchanged.
 */
export function ContactForm({ email, fallback }: { email: string; fallback: React.ReactNode }) {
  const [state, setState] = useState<"idle" | "sending" | "sent" | "failed">("idle");
  const [error, setError] = useState("");
  const [draft, setDraft] = useState({ name: "", email: "", reason: "job", body: "" });

  if (!liveEnabled) return <>{fallback}</>;

  if (state === "sent")
    return (
      <div role="status" className="py-6">
        <h2 className="text-step-1">Thanks, {draft.name.split(" ")[0]}.</h2>
        <p className="mt-2 text-muted">Your message is in. I reply within two working days, to {draft.email}.</p>
      </div>
    );

  const mailto = `mailto:${email}?subject=${encodeURIComponent(`${REASONS.find((r) => r.value === draft.reason)?.label ?? "Hello"}`)}&body=${encodeURIComponent(`${draft.body}\n\n— ${draft.name}`)}`;

  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const input = {
          name: String(f.get("name")).trim(),
          email: String(f.get("email")).trim(),
          reason: String(f.get("reason")),
          body: String(f.get("body")).trim(),
          website: String(f.get("website") ?? ""),
        };
        setDraft(input);
        if (input.body.length < 20) {
          setError("Tell me a little more: at least 20 characters.");
          setState("failed");
          return;
        }
        setState("sending");
        setError("");
        try {
          await submitMessage(input);
          setState("sent");
        } catch (err) {
          setError(err instanceof Error ? err.message : "The message couldn’t be sent.");
          setState("failed");
        }
      }}
    >
      <h2 className="text-step-1">Send a message</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="text-step--1 font-medium">Name</span>
          <input name="name" required maxLength={120} autoComplete="name" defaultValue={draft.name} className={`${field} h-11`} />
        </label>
        <label className="block">
          <span className="text-step--1 font-medium">Email</span>
          <input name="email" type="email" required maxLength={254} autoComplete="email" defaultValue={draft.email} className={`${field} h-11`} />
        </label>
      </div>
      <label className="block">
        <span className="text-step--1 font-medium">What’s it about?</span>
        <select name="reason" defaultValue={draft.reason} className={`${field} h-11`}>
          {REASONS.map((r) => (
            <option key={r.value} value={r.value}>
              {r.label}
            </option>
          ))}
        </select>
      </label>
      <label className="block">
        <span className="text-step--1 font-medium">Message</span>
        <textarea name="body" required minLength={20} maxLength={5000} rows={6} defaultValue={draft.body} className={`${field} py-2`} />
      </label>
      {/* Honeypot: hidden from people and screen readers; bots fill it in. */}
      <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label>
          Website <input name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>
      {state === "failed" && (
        <p role="alert" className="rounded-[var(--radius-sm)] border border-red-500/40 bg-red-500/10 px-3 py-2 text-step--1">
          {error}{" "}
          {draft.body.length >= 20 && (
            <a className="link" href={mailto}>
              Send it by email instead
            </a>
          )}
        </p>
      )}
      <button
        type="submit"
        disabled={state === "sending"}
        className="inline-flex h-11 items-center rounded-[var(--radius-sm)] bg-text px-5 font-medium text-bg transition hover:opacity-90 disabled:opacity-60"
      >
        {state === "sending" ? "Sending…" : "Send message"}
      </button>
    </form>
  );
}
