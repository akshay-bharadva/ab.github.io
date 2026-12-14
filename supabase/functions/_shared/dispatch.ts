// One run of the reminder sender: find what's due, claim it, push it to every
// device. Pure apart from the two functions passed in, so it's tested in Node.
import { isDue, type Schedule } from "./schedule.ts";
import type { SendResult, Subscription } from "./webpush.ts";

export type Reminder = Schedule & { id: string; title: string; body: string; url: string };
export type Target = Subscription & { id: string };

export type Deps = {
  rpc: <T>(name: string, args?: Record<string, unknown>) => Promise<T>;
  send: (target: Target, payload: string) => Promise<SendResult>;
};

export type RunReport = { due: number; claimed: number; sent: number; failed: number; removed: number; devices: number };

export async function dispatch(deps: Deps, now = Date.now()): Promise<RunReport> {
  const report: RunReport = { due: 0, claimed: 0, sent: 0, failed: 0, removed: 0, devices: 0 };
  const due = (await deps.rpc<Reminder[]>("reminders_enabled")).filter((r) => isDue(r, now));
  report.due = due.length;
  if (!due.length) return report;

  const targets = await deps.rpc<Target[]>("push_targets");
  report.devices = targets.length;
  const gone = new Set<string>();
  for (const r of due) {
    // Claim first: if another run already sent it, skip. Claimed with no devices still
    // counts as sent, so it isn't pushed late when a device is added.
    if (!(await deps.rpc<boolean>("reminders_claim", { p_id: r.id, p_seen: r.last_sent_at }))) continue;
    report.claimed++;
    // The service worker shows this; `tag` replaces an older copy of the same reminder.
    const payload = JSON.stringify({ title: r.title, body: r.body, url: r.url, tag: `reminder-${r.id}` });
    for (const t of targets) {
      if (gone.has(t.id)) continue;
      let result: SendResult;
      try {
        result = await deps.send(t, payload);
      } catch (e) {
        result = { ok: false, status: 0, gone: false, detail: String(e).slice(0, 200) };
      }
      if (result.ok) report.sent++;
      else report.failed++;
      if (!result.ok && result.gone) {
        gone.add(t.id);
        report.removed++;
      }
      await deps.rpc("push_result", { p_id: t.id, p_ok: result.ok, p_gone: !result.ok && result.gone });
    }
  }
  return report;
}
