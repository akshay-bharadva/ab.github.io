"use client";

import { useEffect } from "react";
import { basePath } from "@/lib/site-url";

/**
 * Registers the admin's service worker (public/admin/sw.js), which makes the
 * admin installable and lets it open offline. Production builds only: in
 * development a worker caching build files gets in the way.
 */
export function RegisterServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register(`${basePath}/admin/sw.js`, { scope: `${basePath}/admin/` }).catch(() => {
      /* not available (private mode, old browser): the admin works the same without it */
    });
  }, []);
  return null;
}
