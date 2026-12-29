"use client";

import { useSyncExternalStore } from "react";
import { DARK_BAR, LIGHT_BAR } from "./mode-colors";

// The admin's own light/dark setting, separate from the public site's theme.
export type AdminMode = "light" | "dark" | "system";
const KEY = "admin-mode";
const EVENT = "admin-mode-change";


/** Inline, before paint: sets data-mode on the admin root so there is no flash. */
export const ADMIN_MODE_SCRIPT = `(function(){try{var m=localStorage.getItem("${KEY}")||"system";var d=m==="dark"||(m==="system"&&matchMedia("(prefers-color-scheme: dark)").matches);document.currentScript.parentElement.dataset.mode=d?"dark":"light";document.querySelectorAll('meta[name="theme-color"]').forEach(function(t){t.content=d?"${DARK_BAR}":"${LIGHT_BAR}"});}catch(e){}})();`;

function read(): AdminMode {
  try {
    const v = localStorage.getItem(KEY);
    return v === "light" || v === "dark" ? v : "system";
  } catch {
    return "system";
  }
}

function apply(mode: AdminMode) {
  const dark = mode === "dark" || (mode === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.querySelector<HTMLElement>(".admin-app")?.setAttribute("data-mode", dark ? "dark" : "light");
  document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((m) => (m.content = dark ? DARK_BAR : LIGHT_BAR));
}

export function setAdminMode(mode: AdminMode) {
  try {
    localStorage.setItem(KEY, mode);
  } catch {
    /* storage blocked: still apply for this page */
  }
  apply(mode);
  window.dispatchEvent(new Event(EVENT));
}

function subscribe(cb: () => void) {
  const mq = matchMedia("(prefers-color-scheme: dark)");
  const onSystem = () => {
    if (read() === "system") apply("system");
    cb();
  };
  window.addEventListener(EVENT, cb);
  mq.addEventListener("change", onSystem);
  return () => {
    window.removeEventListener(EVENT, cb);
    mq.removeEventListener("change", onSystem);
  };
}

export function useAdminMode(): AdminMode {
  return useSyncExternalStore(subscribe, read, () => "system");
}
