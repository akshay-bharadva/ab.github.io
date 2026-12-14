// When a reminder fires. Shared by the admin (to show "Next: Tue 08:00") and
// the send-reminders Edge Function (to decide what's due), so both agree.
// Times are wall-clock times in the reminder's own IANA time zone, so a 08:00
// reminder stays at 08:00 across daylight-saving changes.

export type Schedule = {
  /** "HH:MM", 24-hour, local to `tz`. */
  time: string;
  /** ISO weekdays it repeats on: 1 = Monday … 7 = Sunday. Empty with `once_at` for a one-off. */
  days: number[];
  /** A one-off reminder's moment (ISO timestamp); null for repeating ones. */
  once_at: string | null;
  tz: string;
  enabled: boolean;
  last_sent_at: string | null;
  created_at: string;
};

/** How late a reminder may still be sent (e.g. after the scheduler was down). Later than that, it's skipped. */
export const GRACE_MS = 60 * 60_000;

const formatters = new Map<string, Intl.DateTimeFormat>();
function formatter(tz: string) {
  let f = formatters.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", weekday: "short" });
    formatters.set(tz, f);
  }
  return f;
}

const WEEKDAY: Record<string, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };

/** The wall-clock date, time and weekday of an instant in a time zone. */
export function localParts(ms: number, tz: string) {
  const p = Object.fromEntries(formatter(tz).formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return { y: Number(p.year), m: Number(p.month), d: Number(p.day), hh: Number(p.hour), mm: Number(p.minute), ss: Number(p.second), weekday: WEEKDAY[p.weekday] };
}

/** Milliseconds the zone is ahead of UTC at an instant. */
function offset(ms: number, tz: string) {
  const l = localParts(ms, tz);
  return Date.UTC(l.y, l.m - 1, l.d, l.hh, l.mm, l.ss) - Math.floor(ms / 1000) * 1000;
}

/**
 * The instant a wall-clock time happens in a zone. In the hour skipped when
 * clocks go forward, it lands an hour later (02:30 → 03:30), which is what
 * people expect from an alarm.
 */
export function zonedInstant(y: number, m: number, d: number, hh: number, mm: number, tz: string): number {
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  const first = guess - offset(guess, tz);
  const second = guess - offset(first, tz);
  // Keep the candidates that really show hh:mm there; when clocks go back the
  // time happens twice, so take the first. When none does, the time was skipped
  // (clocks went forward): take the later instant, which shows an hour later.
  const shows = [first, second].filter((t) => {
    const l = localParts(t, tz);
    return l.hh === hh && l.mm === mm;
  });
  return shows.length ? Math.min(...shows) : Math.max(first, second);
}

const parseTime = (t: string) => {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(t);
  if (!m) throw new Error(`bad time ${t}`);
  return [Number(m[1]), Number(m[2])] as const;
};

/** The repeating fire times on the local days around `ms`, from `from` days to `to` days away. */
function firesAround(s: Schedule, ms: number, from: number, to: number): number[] {
  const [hh, mm] = parseTime(s.time);
  const today = localParts(ms, s.tz);
  const out: number[] = [];
  for (let i = from; i <= to; i++) {
    // Walk calendar days with UTC arithmetic (no DST there), then place the time in the zone.
    const day = new Date(Date.UTC(today.y, today.m - 1, today.d + i));
    const weekday = ((day.getUTCDay() + 6) % 7) + 1;
    if (s.days.includes(weekday)) out.push(zonedInstant(day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate(), hh, mm, s.tz));
  }
  return out;
}

/** The latest fire time at or before `now`, or null. */
export function lastFire(s: Schedule, now: number): number | null {
  if (s.once_at) {
    const t = Date.parse(s.once_at);
    return t <= now ? t : null;
  }
  const past = firesAround(s, now, -8, 0).filter((t) => t <= now);
  return past.length ? Math.max(...past) : null;
}

/** The next fire time after `now`, or null (a one-off already past, or no days chosen). */
export function nextFire(s: Schedule, now: number): number | null {
  if (!s.enabled) return null;
  if (s.once_at) {
    const t = Date.parse(s.once_at);
    return t > now && !s.last_sent_at ? t : null;
  }
  const future = firesAround(s, now, 0, 8).filter((t) => t > now);
  return future.length ? Math.min(...future) : null;
}

/**
 * Whether to send now: it has fired since it was last sent (or created), and
 * not so long ago that the moment has passed.
 */
export function isDue(s: Schedule, now: number, grace = GRACE_MS): boolean {
  if (!s.enabled) return false;
  const fire = lastFire(s, now);
  if (fire === null || now - fire > grace) return false;
  const since = Date.parse(s.last_sent_at ?? s.created_at);
  return fire > since;
}
