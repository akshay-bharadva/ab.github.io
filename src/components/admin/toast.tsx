"use client";

import { CheckCircle2, CircleAlert, Info, X } from "lucide-react";
import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { cx } from "./admin-ui";

type Toast = { id: number; tone: "ok" | "bad" | "info"; title: string; body?: React.ReactNode; sticky?: boolean };
type Api = { toast: (t: Omit<Toast, "id">) => void };

const Ctx = createContext<Api>({ toast: () => {} });
export const useToast = () => useContext(Ctx);

let next = 1;

/** Bottom-right toasts. Errors stay until dismissed; others fade after 5 s. */
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const dismiss = useCallback((id: number) => setItems((xs) => xs.filter((x) => x.id !== id)), []);
  const toast = useCallback(
    (t: Omit<Toast, "id">) => {
      const id = next++;
      setItems((xs) => [...xs.slice(-3), { ...t, id }]);
      if (!t.sticky && t.tone !== "bad") setTimeout(() => dismiss(id), 5000);
    },
    [dismiss],
  );
  const api = useMemo(() => ({ toast }), [toast]);

  return (
    <Ctx.Provider value={api}>
      {children}
      <div className="pointer-events-none fixed right-4 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-[60] lg:bottom-4 flex w-[min(380px,calc(100vw-2rem))] flex-col gap-2" aria-live="polite" aria-relevant="additions">
        {items.map((t) => {
          const Icon = t.tone === "ok" ? CheckCircle2 : t.tone === "bad" ? CircleAlert : Info;
          return (
            <div key={t.id} role={t.tone === "bad" ? "alert" : "status"} className="a-pop pointer-events-auto flex gap-3 rounded-xl border border-a-line bg-a-panel p-3 pr-2 shadow-a-lg">
              <Icon className={cx("mt-0.5 size-4 shrink-0", t.tone === "ok" ? "text-a-ok" : t.tone === "bad" ? "text-a-bad" : "text-a-accent")} aria-hidden />
              <div className="min-w-0 flex-1 text-[13px]">
                <p className="font-medium">{t.title}</p>
                {t.body && <div className="mt-0.5 text-a-muted">{t.body}</div>}
              </div>
              <button type="button" onClick={() => dismiss(t.id)} aria-label="Dismiss" className="flex size-6 items-center justify-center rounded text-a-faint hover:bg-a-hover hover:text-a-text">
                <X className="size-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </Ctx.Provider>
  );
}
