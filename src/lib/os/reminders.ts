// Reminders in the admin: describing schedules, and turning Web Push on for a
// device. When a reminder fires is decided by the same code the server uses
// (supabase/functions/_shared/schedule.ts), so "Next: …" here always matches.
import { localParts, nextFire, type Schedule } from "../../../supabase/functions/_shared/schedule.ts";

export { nextFire };

export type Reminder = Schedule & { id: string; title: string; body: string; url: string; updated_at: string };
export type PushDevice = { id: string; endpoint: string; p256dh: string; auth: string; label: string; last_sent_at: string | null; failures: number; created_at: string; updated_at: string };

export const DAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const sameDays = (a: number[], b: number[]) => a.length === b.length && [...a].sort().every((d, i) => d === [...b].sort()[i]);

/** "Every day at 08:00", "Weekdays at 08:00", "Mon, Wed at 07:30", "Once, Tue 15 Dec at 09:15". */
export function describeSchedule(r: Pick<Schedule, "time" | "days" | "once_at" | "tz">): string {
  if (r.once_at) {
    const p = localParts(Date.parse(r.once_at), r.tz);
    const day = new Date(Date.UTC(p.y, p.m - 1, p.d)).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
    return `Once, ${day} at ${String(p.hh).padStart(2, "0")}:${String(p.mm).padStart(2, "0")}`;
  }
  const days = [...r.days].sort();
  const when = sameDays(days, [1, 2, 3, 4, 5, 6, 7]) ? "Every day" : sameDays(days, [1, 2, 3, 4, 5]) ? "Weekdays" : sameDays(days, [6, 7]) ? "Weekends" : days.map((d) => DAY_LABELS[d - 1]).join(", ");
  return `${when} at ${r.time}`;
}

/** "Today 21:00", "Tomorrow 08:00", "Tue 08:00", "15 Dec 09:15", in the viewer's own time zone. */
export function whenLabel(ms: number, now = Date.now(), tz = Intl.DateTimeFormat().resolvedOptions().timeZone): string {
  const a = localParts(now, tz);
  const b = localParts(ms, tz);
  const days = Math.round((Date.UTC(b.y, b.m - 1, b.d) - Date.UTC(a.y, a.m - 1, a.d)) / 86_400_000);
  const time = `${String(b.hh).padStart(2, "0")}:${String(b.mm).padStart(2, "0")}`;
  if (days === 0) return `Today ${time}`;
  if (days === 1) return `Tomorrow ${time}`;
  if (days > 1 && days < 7) return `${DAY_LABELS[b.weekday - 1]} ${time}`;
  return `${new Date(Date.UTC(b.y, b.m - 1, b.d)).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })} ${time}`;
}

/** "iPad · Safari", "Windows · Edge": so you can tell your devices apart. */
export function deviceLabel(ua: string): string {
  const device = /iPad/.test(ua) ? "iPad" : /iPhone/.test(ua) ? "iPhone" : /Android/.test(ua) ? "Android" : /Mac OS X|Macintosh/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : /Linux/.test(ua) ? "Linux" : "Device";
  const browser = /Edg\//.test(ua) ? "Edge" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Browser";
  return `${device} · ${browser}`;
}

export type PushSupport =
  | { state: "ready"; permission: NotificationPermission }
  | { state: "install-first" } // iPhone/iPad: push only works in the Home Screen app
  | { state: "unsupported" };

/** What this browser can do. Client only. */
export function pushSupport(): PushSupport {
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const standalone = matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return ios && !standalone ? { state: "install-first" } : { state: "unsupported" };
  if (ios && !standalone) return { state: "install-first" };
  return { state: "ready", permission: Notification.permission };
}

const fromB64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));

/** This device's current subscription, if notifications are on. */
export async function currentSubscription(): Promise<PushSubscription | null> {
  const reg = await navigator.serviceWorker.getRegistration();
  return (await reg?.pushManager.getSubscription()) ?? null;
}

/** Asks for permission and subscribes this device. Returns what the server needs to reach it. */
export async function subscribeThisDevice(vapidPublicKey: string): Promise<{ endpoint: string; p256dh: string; auth: string }> {
  if ((await Notification.requestPermission()) !== "granted") throw new Error("Notifications weren’t allowed. You can allow them in this browser’s site settings.");
  const reg = await navigator.serviceWorker.ready;
  const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: fromB64url(vapidPublicKey).buffer as ArrayBuffer }));
  const json = sub.toJSON();
  if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) throw new Error("The browser returned an incomplete subscription.");
  return { endpoint: json.endpoint, p256dh: json.keys.p256dh, auth: json.keys.auth };
}

/** Starter reminders, one tap to add. */
export const SUGGESTIONS: { title: string; body: string; url: string; time: string; days: number[] }[] = [
  { title: "Plan your day", body: "Two minutes: what matters most today?", url: "/admin/tasks/", time: "08:30", days: [1, 2, 3, 4, 5] },
  { title: "Evening check-in", body: "How was today? One good thing, one lesson.", url: "/admin/notes/", time: "21:30", days: [1, 2, 3, 4, 5, 6, 7] },
  { title: "Reach out to someone", body: "See who you’d like to hear from, and send one message.", url: "/admin/people/", time: "11:00", days: [6] },
  { title: "Weekly review", body: "Look back at the week and choose next week’s focus.", url: "/admin/review/", time: "18:00", days: [7] },
];
