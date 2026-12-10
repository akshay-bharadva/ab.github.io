"use client";

import { useRef } from "react";
import { ACCENT_PRESETS, SKINS, isDarkOnly, type Mode, type SkinId } from "@/lib/appearance";
import { resetAppearance, setAppearance, useAppearance, useSiteAppearance } from "./appearance-store";

const MODES: { id: Mode; label: string }[] = [
  { id: "system", label: "System" },
  { id: "light", label: "Light" },
  { id: "dark", label: "Dark" },
];

function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  disabled,
}: {
  label: string;
  value: T;
  options: { id: T; label: string }[];
  onChange: (v: T) => void;
  disabled?: boolean;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="grid grid-flow-col gap-1 rounded-[var(--radius-sm)] border border-border p-1">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={value === o.id}
          disabled={disabled}
          onClick={() => onChange(o.id)}
          className="h-8 rounded-[calc(var(--radius-sm)-2px)] px-3 text-step--1 text-muted transition-colors hover:text-text disabled:opacity-40 aria-checked:bg-surface-2 aria-checked:text-text"
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Mini theme preview used by both the panel and the home-page showcase. */
export function SkinCard({ id, active, onSelect, size = "sm" }: { id: SkinId; active: boolean; onSelect: () => void; size?: "sm" | "lg" }) {
  const skin = SKINS.find((s) => s.id === id)!;
  const [bg, fg, accent] = skin.swatch;
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      onClick={onSelect}
      className="group flex h-full w-full flex-col justify-start rounded-[var(--radius)] border border-border bg-surface p-2 text-left transition-[border-color,transform] hover:-translate-y-0.5 hover:border-muted aria-checked:border-accent aria-checked:ring-1 aria-checked:ring-accent"
    >
      <span
        aria-hidden
        className={`relative block overflow-hidden rounded-[calc(var(--radius)-4px)] ${size === "lg" ? "h-28" : "h-16"}`}
        style={{ background: bg }}
      >
        <span className="absolute left-3 top-3 h-1.5 w-1/2 rounded-full" style={{ background: fg, opacity: 0.85 }} />
        <span className="absolute left-3 top-6 h-1.5 w-1/3 rounded-full" style={{ background: fg, opacity: 0.4 }} />
        <span className="absolute bottom-3 left-3 h-3 w-10 rounded-sm" style={{ background: accent }} />
        {id === "cyber" && (
          <span className="absolute inset-0 bg-[repeating-linear-gradient(0deg,transparent_0_2px,rgba(0,0,0,.35)_2px_3px)]" />
        )}
        {id === "aurora" && (
          <span className="absolute -right-6 -top-6 size-20 rounded-full blur-xl" style={{ background: accent, opacity: 0.7 }} />
        )}
        {id === "field" && (
          <span className="absolute inset-0 bg-[linear-gradient(#0000_95%,#1d292622_95%),linear-gradient(90deg,#0000_95%,#1d292622_95%)] bg-[size:10px_10px]" />
        )}
      </span>
      <span className="mt-2 flex items-center justify-between gap-2 px-1">
        <span className="text-step--1 font-medium">{skin.name}</span>
        {skin.darkOnly && <span className="text-[0.7rem] text-muted">Dark</span>}
      </span>
      {size === "lg" && <span className="mt-1 block px-1 pb-1 text-step--1 text-muted">{skin.description}</span>}
    </button>
  );
}

export function ThemePanel() {
  const dialog = useRef<HTMLDialogElement>(null);
  const a = useAppearance();
  const site = useSiteAppearance();
  const canSwitch = site?.allowVisitorSwitch ?? true;
  const darkOnly = isDarkOnly(a.skin);

  return (
    <>
      <button
        type="button"
        onClick={() => dialog.current?.showModal()}
        className="inline-flex size-9 items-center justify-center rounded-md text-muted transition-colors hover:bg-surface-2 hover:text-text"
        aria-label="Appearance settings"
        title="Appearance"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
          <path d="M12 3a9 9 0 1 0 0 18c1.1 0 1.8-.9 1.8-1.9 0-.5-.2-.9-.5-1.2-.3-.4-.5-.8-.5-1.3 0-1 .8-1.8 1.8-1.8h2.1A4.3 4.3 0 0 0 21 10.5C21 6.4 17 3 12 3Z" />
          <circle cx="7.5" cy="11.5" r="1" fill="currentColor" />
          <circle cx="10.5" cy="7.5" r="1" fill="currentColor" />
          <circle cx="15.5" cy="7.5" r="1" fill="currentColor" />
        </svg>
      </button>

      <dialog
        ref={dialog}
        aria-labelledby="appearance-title"
        // Click on the backdrop closes it.
        onClick={(e) => e.target === dialog.current && dialog.current?.close()}
        className="theme-sheet m-0 ml-auto h-dvh max-h-dvh w-[min(24rem,100vw)] max-w-none border-l border-border bg-bg p-0 text-text backdrop:bg-black/40 backdrop:backdrop-blur-sm"
      >
        <div className="flex h-full flex-col overflow-y-auto p-6">
          <div className="flex items-center justify-between">
            <h2 id="appearance-title" className="text-step-1">
              Appearance
            </h2>
            <button
              type="button"
              onClick={() => dialog.current?.close()}
              className="inline-flex size-9 items-center justify-center rounded-md text-muted hover:bg-surface-2 hover:text-text"
              aria-label="Close"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
                <path d="M6 6l12 12M18 6 6 18" />
              </svg>
            </button>
          </div>

          {canSwitch && (
            <section className="mt-6">
              <h3 className="eyebrow mb-3">Theme</h3>
              <div role="radiogroup" aria-label="Theme" className="grid grid-cols-2 gap-3">
                {SKINS.map((s) => (
                  <SkinCard key={s.id} id={s.id} active={a.skin === s.id} onSelect={() => setAppearance({ skin: s.id })} />
                ))}
              </div>
            </section>
          )}

          <section className="mt-7">
            <h3 className="eyebrow mb-3">Mode</h3>
            <Segmented label="Colour mode" value={darkOnly ? "dark" : a.mode} options={MODES} onChange={(mode) => setAppearance({ mode })} disabled={darkOnly} />
            {darkOnly && <p className="mt-2 text-step--1 text-muted">This theme is designed for dark only.</p>}
          </section>

          <section className="mt-7">
            <h3 className="eyebrow mb-3">Accent</h3>
            <div role="radiogroup" aria-label="Accent colour" className="flex flex-wrap gap-2">
              <button
                type="button"
                role="radio"
                aria-checked={a.accentHue === null}
                onClick={() => setAppearance({ accentHue: null })}
                className="h-8 rounded-full border border-border px-3 text-step--1 text-muted aria-checked:border-accent aria-checked:text-text"
              >
                Theme
              </button>
              {ACCENT_PRESETS.map((p) => (
                <button
                  key={p.hue}
                  type="button"
                  role="radio"
                  aria-checked={a.accentHue === p.hue}
                  aria-label={p.name}
                  title={p.name}
                  onClick={() => setAppearance({ accentHue: p.hue })}
                  className="size-8 rounded-full border-2 border-transparent ring-offset-2 ring-offset-bg aria-checked:ring-2 aria-checked:ring-text"
                  style={{ background: `oklch(0.65 0.17 ${p.hue})` }}
                />
              ))}
            </div>
          </section>

          <section className="mt-7">
            <h3 className="eyebrow mb-3">Motion</h3>
            <Segmented
              label="Motion"
              value={a.motion}
              options={[
                { id: "full", label: "Full effects" },
                { id: "reduced", label: "Reduced" },
              ]}
              onChange={(motion) => setAppearance({ motion })}
            />
            <p className="mt-2 text-step--1 text-muted">Your system&apos;s reduce-motion setting always wins.</p>
          </section>

          <button type="button" onClick={resetAppearance} className="link mt-auto pt-8 text-left text-step--1 text-muted">
            Reset to the site&apos;s default
          </button>
        </div>
      </dialog>
    </>
  );
}

/** Home-page section: the same theme choice, bigger, as part of the page. */
export function ThemeShowcase() {
  const a = useAppearance();
  const site = useSiteAppearance();
  if (site && !site.allowVisitorSwitch) return null;
  return (
    <div role="radiogroup" aria-label="Theme" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {SKINS.map((s) => (
        <SkinCard key={s.id} id={s.id} size="lg" active={a.skin === s.id} onSelect={() => setAppearance({ skin: s.id })} />
      ))}
    </div>
  );
}
