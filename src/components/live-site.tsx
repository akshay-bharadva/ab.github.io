"use client";

import { usePathname } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";
import type { Site } from "@/lib/content/schemas";
import { IGNORE_KEY, referrerHost, shouldCount, viewPath } from "@/lib/analytics";
import { fetchContentRevision, fetchSnapshot, liveEnabled, trackPageView, whenIdle, type SiteSnapshot } from "@/lib/live";
import { basePath } from "@/lib/site-url";
import { applySiteAppearance } from "./appearance-store";
import { SiteChrome } from "./site-chrome";

// Tier 2 for whole pages (docs/ARCHITECTURE.md §2). Every public page is
// built from content; in the browser it then asks the database one cheap
// question, "has anything changed since this build?" Only if it has, the
// current content is fetched once and every page swaps it in, with the
// built version as the fallback for anything missing or invalid.

const RECHECK_MS = 30_000;

let state: { revision?: string; snapshot: SiteSnapshot | null; checkedAt: number } = { snapshot: null, checkedAt: 0 };
let inFlight: Promise<void> | undefined;
const listeners = new Set<() => void>();

function publish(next: typeof state) {
  const changed = next.snapshot !== state.snapshot;
  state = next;
  if (changed) listeners.forEach((l) => l());
}

function refresh(buildRevision: string | undefined): Promise<void> {
  if (Date.now() - state.checkedAt < RECHECK_MS) return Promise.resolve();
  return (inFlight ??= (async () => {
    try {
      const current = await fetchContentRevision();
      if (current === undefined) return; // couldn't ask: keep what we show
      const checkedAt = Date.now();
      if (current === buildRevision) return publish({ revision: current, snapshot: null, checkedAt });
      if (current === state.revision && state.snapshot) return publish({ ...state, checkedAt });
      const snapshot = await fetchSnapshot();
      if (snapshot) publish({ revision: current, snapshot, checkedAt });
    } finally {
      inFlight = undefined;
    }
  })());
}

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  return () => listeners.delete(onChange);
}

/** The database's current content, or null to show the built version (always null while hydrating). */
export function useLiveSnapshot(): SiteSnapshot | null {
  return useSyncExternalStore(
    subscribe,
    () => state.snapshot,
    () => null,
  );
}

/** One piece of content: the live version when there is one, else what was built. */
export function useLive<K extends keyof SiteSnapshot>(key: K, built: NonNullable<SiteSnapshot[K]>): NonNullable<SiteSnapshot[K]> {
  const snapshot = useLiveSnapshot();
  return (snapshot?.[key] ?? built) as NonNullable<SiteSnapshot[K]>;
}

/** Checks for changes on load and on each navigation, and keeps theme and title in step. */
function LiveRefresher({ revision, builtSite }: { revision?: string; builtSite: Site }) {
  const pathname = usePathname();
  const live = useLiveSnapshot()?.site;

  useEffect(() => {
    if (!liveEnabled) return;
    return whenIdle(() => void refresh(revision));
  }, [pathname, revision]);

  useEffect(() => {
    if (!live) return;
    applySiteAppearance({ defaultSkin: live.theme.defaultSkin, allowVisitorSwitch: live.theme.allowVisitorSwitch }, live.theme.accentHue);
    if (live.name !== builtSite.name && document.title.includes(builtSite.name)) document.title = document.title.split(builtSite.name).join(live.name);
  }, [live, builtSite, pathname]);

  return null;
}

/** Header, footer and the live refresher around every public page. */
export function LiveSiteChrome({ site, revision, children }: { site: Site; revision?: string; children: React.ReactNode }) {
  const current = useLive("site", site);
  return (
    <>
      <LiveRefresher revision={revision} builtSite={site} />
      <PageViews />
      <SiteChrome site={current}>{children}</SiteChrome>
    </>
  );
}

// One anonymous count per page shown (docs/ARCHITECTURE.md §11, Analytics).
// The referrer only counts for the page a visitor arrived on: later pages
// were reached from this site.
let firstView = true;
function PageViews() {
  const pathname = usePathname();
  useEffect(() => {
    if (!liveEnabled) return;
    return whenIdle(() => {
      const referrer = firstView ? referrerHost(document.referrer, location.hostname) : "";
      firstView = false;
      let ignored = false;
      try {
        ignored = localStorage.getItem(IGNORE_KEY) === "1";
      } catch {
        /* storage blocked: count */
      }
      const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
      const path = viewPath(location.pathname, basePath);
      if (path && shouldCount(nav, ignored)) trackPageView(path, referrer);
    });
  }, [pathname]);
  return null;
}
