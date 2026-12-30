// Work whose save failed when its editor closed (a note, a mind map, a
// whiteboard left while offline). Held in memory for the life of the tab:
// reopening the record picks it up again, coming back online saves it, and
// closing the tab while anything is held asks first. Nothing is written to
// disk, so a shared computer keeps nothing once the tab is gone.

type Held = { value: unknown; flush: () => Promise<boolean> };

const held = new Map<string, Held>();
let listening = false;
const watchers = new Set<() => void>();

const warn = (e: BeforeUnloadEvent) => e.preventDefault();

/** Tries every held save once; the ones that go through are let go. */
export async function flushKept(): Promise<void> {
  for (const [key, h] of [...held]) {
    let ok = false;
    try {
      ok = await h.flush();
    } catch {
      ok = false;
    }
    // Reopening the record may have taken it back while this save was out.
    if (ok && held.get(key) === h) held.delete(key);
  }
  sync();
}

const onOnline = () => void flushKept();

function sync() {
  for (const w of watchers) w();
  if (typeof window === "undefined") return;
  const want = held.size > 0;
  if (want === listening) return;
  listening = want;
  if (want) {
    window.addEventListener("beforeunload", warn);
    window.addEventListener("online", onOnline);
  } else {
    window.removeEventListener("beforeunload", warn);
    window.removeEventListener("online", onOnline);
  }
}

/** Holds work whose save failed; `flush` saves it and says whether that worked. */
export function keepUnsaved(key: string, value: unknown, flush: () => Promise<boolean>): void {
  held.set(key, { value, flush });
  sync();
}

/** What is held for this record, if anything; it stays held until dropKept. */
export function peekKept<T>(key: string): T | undefined {
  return held.get(key)?.value as T | undefined;
}

/** Lets go of what is held for this record (its editor has it again). */
export function dropKept(key: string): void {
  held.delete(key);
  sync();
}

export function keptCount(): number {
  return held.size;
}

/** For useSyncExternalStore: told whenever something is held or let go. */
export function subscribeKept(cb: () => void): () => void {
  watchers.add(cb);
  return () => void watchers.delete(cb);
}
