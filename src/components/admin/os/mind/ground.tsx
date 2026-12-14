"use client";

import { Pause, Play } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { insertRow, OsSetupError } from "@/lib/os/db";
import { PATTERNS, PHASE_LABEL, phaseAt, SENSES, type MindEntry } from "@/lib/os/mind";
import { Button, Card, cx, Select } from "../../admin-ui";
import { OsProblem } from "../shared";
import { MindPage, useRows } from "./shared";

export function GroundScreen() {
  return (
    <MindPage title="Ground me" description="When it’s all too much, come back to your body and the room around you. Nothing to fix right now, just the next breath.">
      {() => <Ground />}
    </MindPage>
  );
}

const reducedMotion = {
  subscribe(cb: () => void) {
    const m = matchMedia("(prefers-reduced-motion: reduce)");
    m.addEventListener("change", cb);
    return () => m.removeEventListener("change", cb);
  },
  get: () => matchMedia("(prefers-reduced-motion: reduce)").matches,
};

function Ground() {
  const [entries, setEntries, loadError] = useRows("mind_entries", true);
  const [error, setError] = useState<unknown>(null);
  const month = new Date().toISOString().slice(0, 7);
  const count = (entries ?? []).filter((e) => e.kind === "ground" && e.created_at.startsWith(month)).length;

  const log = async (data: Record<string, unknown>) => {
    try {
      const e = (await insertRow("mind_entries", { kind: "ground", data })) as MindEntry;
      setEntries((xs) => [e, ...(xs ?? [])]);
    } catch (e) {
      // Saving is a bonus here: the exercise itself already happened.
      if (!(e instanceof OsSetupError)) setError(e);
    }
  };

  return (
    <div className="space-y-4">
      <OsProblem error={error ?? (loadError instanceof OsSetupError ? null : loadError)} />
      <Breathing onDone={(pattern, seconds) => log({ exercise: "breathing", pattern, seconds })} />
      <Senses onDone={() => log({ exercise: "senses" })} />
      {count > 0 && (
        <p className="text-[12.5px] text-a-muted" data-testid="ground-count">
          You’ve taken time to ground yourself {count} time{count === 1 ? "" : "s"} this month.
        </p>
      )}
    </div>
  );
}

function Breathing({ onDone }: { onDone: (pattern: string, seconds: number) => void }) {
  const [pattern, setPattern] = useState<keyof typeof PATTERNS>("slow");
  const [minutes, setMinutes] = useState(2);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [finished, setFinished] = useState<number | null>(null);
  const reduced = useSyncExternalStore(reducedMotion.subscribe, reducedMotion.get, () => false);
  const lastPhase = useRef(-1);
  const phases = PATTERNS[pattern].phases;

  useEffect(() => {
    if (startedAt === null) return;
    let raf = 0;
    const total = minutes * 60_000;
    const tick = () => {
      const e = performance.now() - startedAt;
      if (e >= total) {
        setStartedAt(null);
        setElapsed(0);
        setFinished(Math.round(total / 1000));
        onDone(pattern, Math.round(total / 1000));
        return;
      }
      const p = phaseAt(phases, e);
      // A short buzz at each change of phase, where the device supports it (not iPhone).
      if (p.index !== lastPhase.current) {
        lastPhase.current = p.index;
        navigator.vibrate?.(p.kind === "in" ? 40 : 20);
      }
      setElapsed(e);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [startedAt, minutes, phases, pattern, onDone]);

  const running = startedAt !== null;
  const p = phaseAt(phases, elapsed);
  const scale = running ? 0.5 + 0.5 * p.size : 0.5;
  const leftMs = minutes * 60_000 - elapsed;

  const stop = () => {
    const seconds = Math.round(elapsed / 1000);
    setStartedAt(null);
    setElapsed(0);
    if (seconds >= 30) {
      setFinished(seconds);
      onDone(pattern, seconds);
    }
  };

  return (
    <Card title="Breathe" description={PATTERNS[pattern].hint}>
      <div className="grid items-center gap-6 md:grid-cols-[1fr_auto]">
        <div className="grid place-items-center py-2">
          <div className="relative grid size-56 place-items-center" data-testid="pacer" data-phase={running ? p.kind : "idle"}>
            <div className="absolute inset-0 rounded-full bg-a-accent-soft" aria-hidden />
            <div
              className={cx("absolute inset-0 rounded-full bg-a-accent/25 ring-2 ring-a-accent/40", reduced && "transition-opacity duration-500")}
              style={reduced ? { opacity: running ? 0.3 + 0.7 * p.size : 0.3 } : { transform: `scale(${scale})` }}
              aria-hidden
            />
            <p className="relative text-center" aria-live="polite">
              <span className="block text-[17px] font-semibold">{running ? PHASE_LABEL[p.kind] : finished ? "Well done" : "Ready"}</span>
              {running && <span className="block text-[13px] text-a-muted tabular-nums">{p.secondsLeft}</span>}
            </p>
          </div>
          {running && (
            <p className="mt-2 text-[12px] text-a-faint tabular-nums" role="timer">
              {Math.floor(leftMs / 60_000)}:{String(Math.floor((leftMs % 60_000) / 1000)).padStart(2, "0")} left
            </p>
          )}
          {!running && finished !== null && (
            <p className="mt-2 text-[12.5px] text-a-muted" data-testid="breath-done">
              {Math.round(finished / 60) || 1} minute{Math.round(finished / 60) > 1 ? "s" : ""} of slow breathing. Notice how you feel now.
            </p>
          )}
        </div>
        <div className="flex flex-col gap-3 md:w-52">
          <Select value={pattern} disabled={running} onChange={(e) => setPattern(e.target.value as keyof typeof PATTERNS)} aria-label="Breathing pattern">
            {Object.entries(PATTERNS).map(([k, v]) => (
              <option key={k} value={k}>
                {v.label}
              </option>
            ))}
          </Select>
          <Select value={String(minutes)} disabled={running} onChange={(e) => setMinutes(Number(e.target.value))} aria-label="How long">
            {[1, 2, 3, 5].map((m) => (
              <option key={m} value={m}>
                {m} minute{m > 1 ? "s" : ""}
              </option>
            ))}
          </Select>
          {running ? (
            <Button variant="secondary" icon={<Pause className="size-4" />} onClick={stop}>
              Stop
            </Button>
          ) : (
            <Button
              icon={<Play className="size-4" />}
              onClick={() => {
                lastPhase.current = -1;
                setFinished(null);
                setStartedAt(performance.now());
              }}
            >
              Start
            </Button>
          )}
        </div>
      </div>
    </Card>
  );
}

function Senses({ onDone }: { onDone: () => void }) {
  const [step, setStep] = useState(-1);
  const done = step >= SENSES.length;
  const s = SENSES[step];
  return (
    <Card title="5-4-3-2-1" description="Use your senses to bring your attention back to the here and now. Take your time with each one.">
      <div data-testid="senses">
        {step === -1 ? (
          <Button variant="secondary" onClick={() => setStep(0)}>
            Begin
          </Button>
        ) : done ? (
          <div className="space-y-3">
            <p className="text-[13.5px]">You’re here, in this moment. That’s enough for now.</p>
            <Button variant="secondary" onClick={() => setStep(-1)}>
              Again
            </Button>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center gap-4">
              <span className="text-[40px] leading-none font-semibold text-a-accent tabular-nums" aria-hidden>
                {s.count}
              </span>
              <p className="text-[15px]">{s.prompt}</p>
            </div>
            <div className="flex gap-1.5" aria-hidden>
              {SENSES.map((x, i) => (
                <span key={x.sense} className={cx("h-1.5 flex-1 rounded-full", i <= step ? "bg-a-accent" : "bg-a-sunken")} />
              ))}
            </div>
            <Button
              onClick={() => {
                if (step === SENSES.length - 1) onDone();
                setStep(step + 1);
              }}
            >
              {step === SENSES.length - 1 ? "Done" : "Next"}
            </Button>
          </div>
        )}
      </div>
    </Card>
  );
}
