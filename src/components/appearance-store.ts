"use client";

import { useSyncExternalStore } from "react";
import {
  CHANGE_EVENT,
  STORAGE_KEY,
  applyAppearance,
  resolveAppearance,
  type Appearance,
  type SiteAppearance,
} from "@/lib/appearance";

// Site defaults are published by the layout into a data attribute so every
// client component reads the same values without prop drilling.
function siteDefaults(): SiteAppearance {
  const raw = document.documentElement.dataset.siteAppearance;
  try {
    return JSON.parse(raw ?? "") as SiteAppearance;
  } catch {
    return { defaultSkin: "minimal", allowVisitorSwitch: true };
  }
}

function readStored(): unknown {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}");
  } catch {
    return {};
  }
}

let cacheKey = "";
let cacheValue: Appearance | null = null;

const urlSkin = () => new URLSearchParams(location.search).get("theme");

function getSnapshot(): Appearance {
  const key = [localStorage.getItem(STORAGE_KEY) ?? "", document.documentElement.dataset.siteAppearance ?? "", urlSkin() ?? ""].join("|");
  if (key !== cacheKey || !cacheValue) {
    cacheKey = key;
    cacheValue = resolveAppearance(readStored(), siteDefaults(), urlSkin());
  }
  return cacheValue;
}

const SERVER: Appearance = { skin: "minimal", mode: "system", motion: "full", accentHue: null };
const getServerSnapshot = () => SERVER;

function subscribe(onChange: () => void) {
  const scheme = matchMedia("(prefers-color-scheme: dark)");
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const reapply = () => {
    applyAppearance(getSnapshot());
    onChange();
  };
  scheme.addEventListener("change", reapply);
  motion.addEventListener("change", reapply);
  window.addEventListener(CHANGE_EVENT, onChange);
  // Another tab changed the theme.
  const onStorage = (e: StorageEvent) => e.key === STORAGE_KEY && reapply();
  window.addEventListener("storage", onStorage);
  return () => {
    scheme.removeEventListener("change", reapply);
    motion.removeEventListener("change", reapply);
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onStorage);
  };
}

export function useAppearance(): Appearance {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

/** The site's defaults, or null during server render. */
export function useSiteAppearance(): SiteAppearance | null {
  const raw = useSyncExternalStore(
    subscribe,
    () => document.documentElement.dataset.siteAppearance ?? "",
    () => "",
  );
  return raw ? siteDefaults() : null;
}

/** A theme picked by hand replaces a ?theme= link, so drop the parameter. */
function clearUrlSkin() {
  const url = new URL(location.href);
  if (url.searchParams.has("theme")) {
    url.searchParams.delete("theme");
    history.replaceState(history.state, "", url);
  }
}

export function setAppearance(patch: Partial<Appearance>) {
  const next = { ...getSnapshot(), ...patch };
  if (patch.skin) clearUrlSkin();
  localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  applyAppearance(next);
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function resetAppearance() {
  localStorage.removeItem(STORAGE_KEY);
  clearUrlSkin();
  applyAppearance(getSnapshot());
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

/** The site owner changed the default theme or accent (live content): apply it unless the visitor chose their own. */
export function applySiteAppearance(site: SiteAppearance, accentHue: number) {
  const d = document.documentElement;
  d.style.setProperty("--site-accent-h", String(accentHue));
  const raw = JSON.stringify(site);
  if (d.dataset.siteAppearance === raw) return;
  d.dataset.siteAppearance = raw;
  applyAppearance(getSnapshot());
  window.dispatchEvent(new Event(CHANGE_EVENT));
}
