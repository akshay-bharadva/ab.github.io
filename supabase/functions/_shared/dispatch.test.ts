import { describe, expect, it } from "vitest";
import { dispatch, type Reminder, type Target } from "./dispatch.ts";
import type { SendResult } from "./webpush.ts";

const NOW = Date.parse("2026-12-14T08:00:30Z");
const reminder = (over: Partial<Reminder> = {}): Reminder => ({
  id: "r1",
  title: "Check in",
  body: "How are you, really?",
  url: "/admin/",
  time: "08:00",
  days: [1, 2, 3, 4, 5, 6, 7],
  once_at: null,
  tz: "Europe/London",
  enabled: true,
  last_sent_at: null,
  created_at: "2026-12-01T00:00:00Z",
  ...over,
});
const target = (id: string): Target => ({ id, endpoint: `https://push.example.com/${id}`, p256dh: "k", auth: "a" });

function fake(reminders: Reminder[], targets: Target[], results: Record<string, SendResult> = {}) {
  const claimed = new Set<string>();
  const calls: [string, Record<string, unknown> | undefined][] = [];
  const sent: [string, string][] = [];
  return {
    calls,
    sent,
    deps: {
      rpc: async <T,>(name: string, args?: Record<string, unknown>): Promise<T> => {
        calls.push([name, args]);
        if (name === "reminders_enabled") return reminders as T;
        if (name === "push_targets") return targets as T;
        if (name === "reminders_claim") {
          const won = !claimed.has(args!.p_id as string);
          claimed.add(args!.p_id as string);
          return won as T;
        }
        return undefined as T;
      },
      send: async (t: Target, payload: string): Promise<SendResult> => {
        sent.push([t.id, payload]);
        if (t.id === "throws") throw new Error("network down");
        return results[t.id] ?? { ok: true };
      },
    },
  };
}

describe("dispatch", () => {
  it("does nothing, and doesn't even list devices, when nothing is due", async () => {
    const f = fake([reminder({ time: "09:00" })], [target("a")]);
    expect(await dispatch(f.deps, NOW)).toMatchObject({ due: 0, sent: 0 });
    expect(f.calls.map((c) => c[0])).toEqual(["reminders_enabled"]);
  });

  it("claims a due reminder and pushes it to every device", async () => {
    const f = fake([reminder()], [target("a"), target("b")]);
    expect(await dispatch(f.deps, NOW)).toEqual({ due: 1, claimed: 1, sent: 2, failed: 0, removed: 0, devices: 2 });
    expect(JSON.parse(f.sent[0][1])).toEqual({ title: "Check in", body: "How are you, really?", url: "/admin/", tag: "reminder-r1" });
    expect(f.calls.find((c) => c[0] === "reminders_claim")![1]).toEqual({ p_id: "r1", p_seen: null });
  });

  it("skips a reminder another run already claimed", async () => {
    const f = fake([reminder()], [target("a")]);
    await f.deps.rpc("reminders_claim", { p_id: "r1" });
    expect(await dispatch(f.deps, NOW)).toMatchObject({ due: 1, claimed: 0, sent: 0 });
  });

  it("removes devices the push service says are gone, and keeps going after errors", async () => {
    const f = fake([reminder(), reminder({ id: "r2" })], [target("gone"), target("throws"), target("ok")], { gone: { ok: false, status: 410, gone: true, detail: "" } });
    const r = await dispatch(f.deps, NOW);
    expect(r).toMatchObject({ due: 2, claimed: 2, removed: 1 });
    // The gone device isn't tried again for the second reminder.
    expect(f.sent.filter(([id]) => id === "gone").length).toBe(1);
    expect(f.sent.filter(([id]) => id === "ok").length).toBe(2);
    expect(f.calls.filter((c) => c[0] === "push_result").map((c) => c[1])).toContainEqual({ p_id: "throws", p_ok: false, p_gone: false });
  });
});
