"use client";
// Small rewards shared by the modules: a progress ring for the day, a burst
// when something gets done, and a toast for milestones.
import { useCallback, useState } from "react";
import type { Cheer } from "@/lib/os/cheer";
import { cx } from "../admin-ui";
import { useToast } from "../toast";

/** How much of today is done: a ring that fills, with the count in the middle. */
export function ProgressRing({ done, total, size = 44, className, label, text }: { done: number; total: number; size?: number; className?: string; label?: string; text?: string }) {
  const stroke = 4;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const share = total > 0 ? Math.min(1, done / total) : 0;
  const full = total > 0 && done >= total;
  // Celebrate the moment the day fills up, not every visit after.
  const [wasFull, setWasFull] = useState(full);
  const [filled, setFilled] = useState(0);
  if (full !== wasFull) {
    setWasFull(full);
    if (full) setFilled((n) => n + 1);
  }
  return (
    <span className={cx("relative inline-grid shrink-0 place-items-center", className)} style={{ width: size, height: size }} role="img" aria-label={label ?? `${done} of ${total} done today`} data-testid="day-ring" data-full={full || undefined}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--a-line)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={full ? "var(--a-ok)" : "var(--a-accent)"}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - share)}
          className="transition-[stroke-dashoffset,stroke] duration-500 ease-out motion-reduce:transition-none"
        />
      </svg>
      <span className="absolute text-[11.5px] font-semibold tabular-nums" aria-hidden>
        {full ? "✓" : (text ?? `${done}/${total}`)}
      </span>
      {full && filled > 0 && <Burst key={filled} className="text-a-ok" />}
    </span>
  );
}

/**
 * A ring of dots that flies out once, from the middle of its parent (which
 * must be positioned). Give it a new key to play it again. Still under
 * reduced motion.
 */
export function Burst({ className, color, dots = 8 }: { className?: string; color?: string; dots?: number }) {
  return (
    <span aria-hidden className={cx("a-burst pointer-events-none absolute inset-0", className)} style={color ? { color } : undefined}>
      {Array.from({ length: dots }, (_, i) => (
        <i key={i} style={{ "--a": `${(360 / dots) * i}deg` } as React.CSSProperties} />
      ))}
    </span>
  );
}

/** Shows a cheer as a friendly toast. */
export function useCheer() {
  const { toast } = useToast();
  return useCallback((c: Cheer | null) => c && toast({ tone: "ok", title: c.title, body: c.body }), [toast]);
}
