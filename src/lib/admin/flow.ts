// Which admin screen to show, from what Supabase Auth and the database say.
// Pure, so every branch is unit-tested. This only steers the UI: the
// database refuses owner data to anything but an MFA-verified owner.

export type AdminScreen =
  | "unconfigured" // site built without Supabase
  | "login" // no session
  | "no-owner" // signed in, but app.owner is empty (setup step missing)
  | "not-owner" // signed in as some other account
  | "mfa-setup" // owner, password only, no verified authenticator yet
  | "mfa" // owner, password only, has an authenticator: enter a code
  | "ready"; // owner with MFA: the admin is open

export type AdminFacts = {
  configured: boolean;
  signedIn: boolean;
  /** From admin_status(); undefined if not signed in. */
  status?: { owner_account: boolean; owner_configured: boolean; aal: string; is_owner: boolean };
  verifiedFactors: number;
};

export function nextScreen(f: AdminFacts): AdminScreen {
  if (!f.configured) return "unconfigured";
  if (!f.signedIn || !f.status) return "login";
  if (f.status.is_owner) return "ready";
  if (!f.status.owner_configured) return "no-owner";
  if (!f.status.owner_account) return "not-owner";
  return f.verifiedFactors > 0 ? "mfa" : "mfa-setup";
}

/** The path each screen lives at (relative to the base path, trailing slash). */
export const SCREEN_PATH: Record<Exclude<AdminScreen, "unconfigured" | "no-owner" | "not-owner">, string> = {
  login: "/admin/login/",
  "mfa-setup": "/admin/mfa/setup/",
  mfa: "/admin/mfa/",
  ready: "/admin/",
};

/** A 6-digit TOTP code, tolerating spaces people paste from authenticator apps. */
export function normalizeTotp(input: string): string | null {
  const digits = input.replace(/\s+/g, "");
  return /^\d{6}$/.test(digits) ? digits : null;
}

/** Only redirect back to admin pages after login, never to another site. */
export function safeReturnPath(value: string | null | undefined): string {
  if (!value || !value.startsWith("/admin/") || value.startsWith("//") || value.includes("\\")) return "/admin/";
  return value;
}

export const IDLE_LIMIT_MS = 30 * 60 * 1000;
