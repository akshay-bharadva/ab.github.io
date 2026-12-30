"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { adminClient, currentScreen, friendlyAuthError, rememberReturn, SESSION_REJECTED, signingOutOnPurpose, signOutOnPurpose } from "@/lib/admin/client";
import { basePath } from "@/lib/site-url";
import { IDLE_LIMIT_MS, SCREEN_PATH, type AdminScreen } from "@/lib/admin/flow";

type Gate = { screen: AdminScreen | null; error: string | null; refresh: () => void };

/**
 * Works out where the visitor should be. If that isn't one of `allowed`,
 * moves them there. Screens without a page of their own (unconfigured,
 * no-owner, not-owner) are returned for the caller to explain.
 */
export function useAdminGate(allowed: AdminScreen[]): Gate {
  const router = useRouter();
  const [screen, setScreen] = useState<AdminScreen | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const allowedKey = allowed.join(",");

  useEffect(() => {
    let cancelled = false;
    currentScreen().then(
      (s) => {
        if (cancelled) return;
        if (!allowedKey.split(",").includes(s) && s in SCREEN_PATH) {
          router.replace(SCREEN_PATH[s as keyof typeof SCREEN_PATH]);
          return;
        }
        setScreen(s);
      },
      (e: unknown) => !cancelled && setError(friendlyAuthError(e instanceof Error ? e.message : String(e))),
    );
    return () => {
      cancelled = true;
    };
  }, [allowedKey, router, tick]);

  // Idle lock: 30 minutes without input signs this tab out.
  useEffect(() => {
    if (screen !== "ready") return;
    let last = Date.now();
    const bump = () => (last = Date.now());
    const events = ["pointerdown", "keydown", "scroll", "focus"] as const;
    events.forEach((e) => window.addEventListener(e, bump, { passive: true }));
    const timer = setInterval(async () => {
      if (Date.now() - last < IDLE_LIMIT_MS) return;
      clearInterval(timer);
      await signOutOnPurpose("local");
      router.replace(`${SCREEN_PATH.login}?reason=idle`);
    }, 30_000);
    return () => {
      clearInterval(timer);
      events.forEach((e) => window.removeEventListener(e, bump));
    };
  }, [screen, router]);

  // The session ending on its own while a page is open (signed out on another
  // device, or it could no longer be renewed): go to the login, saying why,
  // and come back here afterwards. Work an editor couldn't save stays held in
  // this tab meanwhile (kept.ts), since the login is reached without a reload.
  useEffect(() => {
    if (screen !== "ready") return;
    let done = false;
    let stop: (() => void) | undefined;
    const ended = () => {
      if (done) return;
      done = true;
      rememberReturn(location.pathname.slice(basePath.length) + location.search + location.hash);
      router.replace(`${SCREEN_PATH.login}?reason=ended`);
    };
    // A 401 from the database: check before acting, it may be one stray request.
    const check = () => void currentScreen().then((s) => s !== "ready" && ended(), () => undefined);
    window.addEventListener(SESSION_REJECTED, check);
    adminClient().then((db) => {
      if (done) return;
      const { data } = db.auth.onAuthStateChange((event) => {
        if (event === "SIGNED_OUT" && !signingOutOnPurpose()) ended();
      });
      stop = () => data.subscription.unsubscribe();
    }, () => undefined);
    return () => {
      done = true;
      window.removeEventListener(SESSION_REJECTED, check);
      stop?.();
    };
  }, [screen, router]);

  const refresh = useCallback(() => setTick((t) => t + 1), []);
  return { screen, error, refresh };
}
