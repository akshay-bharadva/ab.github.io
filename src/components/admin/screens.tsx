"use client";

import { ArrowLeft, Eye, EyeOff, KeyRound, Lock, ShieldCheck, Smartphone } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { adminClient, currentScreen, friendlyAuthError, signOutOnPurpose, takeReturn } from "@/lib/admin/client";
import { keptCount, subscribeKept } from "@/lib/admin/kept";
import { SCREEN_PATH, normalizeTotp, type AdminScreen } from "@/lib/admin/flow";
import { basePath } from "@/lib/site-url";
import { Button, cx, Field, Input, Notice, OtpInput, Select, Spinner } from "./admin-ui";
import { useAdminGate } from "./use-admin-gate";

const message = (e: unknown) => friendlyAuthError(e instanceof Error ? e.message : String(e));

// ── Layout for everything before the app opens ──────────────────────────────
function AuthLayout({ icon, title, intro, step, children, footer }: { icon?: React.ReactNode; title: string; intro?: React.ReactNode; step?: 1 | 2; children?: React.ReactNode; footer?: React.ReactNode }) {
  return (
    <div className="relative flex min-h-dvh flex-col items-center justify-center px-4 py-12">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-60 [background-image:radial-gradient(circle_at_50%_0%,var(--a-accent-soft),transparent_55%),linear-gradient(var(--a-line)_1px,transparent_1px),linear-gradient(90deg,var(--a-line)_1px,transparent_1px)] [background-size:100%_100%,32px_32px,32px_32px] [mask-image:radial-gradient(ellipse_at_center,black,transparent_75%)]"
      />
      <main id="main" className="a-pop relative w-full max-w-[380px]">
        <div className="mb-6 flex flex-col items-center text-center">
          <span className="mb-4 flex size-11 items-center justify-center a-card text-a-text shadow-a">{icon ?? <Lock className="size-5" />}</span>
          {step && (
            <ol aria-label="Sign-in steps" className="mb-3 flex items-center gap-2 text-[11.5px] text-a-faint">
              <li className={cx("flex items-center gap-1.5", step === 1 && "font-medium text-a-text")} aria-current={step === 1 ? "step" : undefined}>
                <span className="size-1.5 rounded-full bg-a-accent" /> Password
              </li>
              <li aria-hidden className="h-px w-6 bg-a-line-strong" />
              <li className={cx("flex items-center gap-1.5", step === 2 && "font-medium text-a-text")} aria-current={step === 2 ? "step" : undefined}>
                <span className={cx("size-1.5 rounded-full", step === 2 ? "bg-a-accent" : "bg-a-line-strong")} /> Code
              </li>
            </ol>
          )}
          <h1 className="a-h1">{title}</h1>
          {intro && <div className="mt-1.5 text-[13.5px] text-a-muted">{intro}</div>}
        </div>
        {children && <div className="a-card p-5 shadow-a">{children}</div>}
        <div className="mt-5 flex items-center justify-center gap-4 text-[12.5px] text-a-muted">
          {footer}
          <a href={`${basePath}/`} className="inline-flex items-center gap-1 hover:text-a-text">
            <ArrowLeft className="size-3.5" /> Back to site
          </a>
        </div>
      </main>
    </div>
  );
}

/** Explains the screens that have no page of their own, or shows a spinner. */
export function GateNotice({ screen, error }: { screen: AdminScreen | null; error: string | null }) {
  if (error)
    return (
      <AuthLayout title="Can’t open the admin">
        <Notice tone="bad">{error}</Notice>
        <Button variant="secondary" className="mt-4 w-full" onClick={() => location.reload()}>
          Try again
        </Button>
      </AuthLayout>
    );
  if (screen === "unconfigured")
    return (
      <AuthLayout title="Admin is off" intro="This site was built without Supabase, so there is nothing to sign in to.">
        <p className="text-[13px] text-a-muted">
          Set <code className="text-a-text">NEXT_PUBLIC_SUPABASE_URL</code> and <code className="text-a-text">NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY</code>, then rebuild. The README’s “Add Supabase” section has the steps.
        </p>
      </AuthLayout>
    );
  if (screen === "no-owner")
    return (
      <AuthLayout title="One setup step left" intro="You’re signed in, but no owner is registered in the database yet.">
        <p className="text-[13px] text-a-muted">In the Supabase SQL editor, with your id from Authentication → Users:</p>
        <pre className="mt-2 overflow-x-auto rounded-md bg-a-sunken p-3 font-mono text-[12px]">insert into app.owner (id) values (&apos;…&apos;);</pre>
        <p className="mt-2 text-[13px] text-a-muted">Then reload this page.</p>
        <SignOutButton className="mt-4 w-full" />
      </AuthLayout>
    );
  if (screen === "not-owner")
    return (
      <AuthLayout title="Not the owner" intro="This account can’t open the admin.">
        <SignOutButton className="w-full" />
      </AuthLayout>
    );
  return <SessionSpinner />;
}

/** The wait before the admin opens; says so if the database is slow to answer. */
function SessionSpinner() {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), 4000);
    return () => clearTimeout(t);
  }, []);
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-3 px-6 text-center">
      <Spinner label="Checking your session…" />
      {slow && (
        <p role="status" className="max-w-xs text-[12.5px] text-a-muted">
          Still waiting for the database. If your free Supabase project was paused, this ends with a note on how to wake it.
        </p>
      )}
    </div>
  );
}

export function SignOutButton({ scope = "local", className }: { scope?: "local" | "global"; className?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      variant={scope === "global" ? "danger" : "secondary"}
      busy={busy}
      className={className}
      onClick={async () => {
        setBusy(true);
        await signOutOnPurpose(scope);
        router.replace(SCREEN_PATH.login);
      }}
    >
      {scope === "global" ? "Sign out everywhere" : "Sign out"}
    </Button>
  );
}

/** Move to wherever the session now belongs. Screens without a page are shown by `onStay`. */
async function go(router: ReturnType<typeof useRouter>, onStay?: () => void) {
  const s = await currentScreen();
  // Signed in again after a session ended: back to the page that was open.
  const back = s === "ready" ? takeReturn() : null;
  if (back) router.replace(back);
  else if (s in SCREEN_PATH) router.replace(SCREEN_PATH[s as keyof typeof SCREEN_PATH]);
  else onStay?.();
  return s;
}

const noSubscribe = () => () => {};

// ── /admin/login ─────────────────────────────────────────────────────────────
export function LoginScreen() {
  const router = useRouter();
  const { screen, error: gateError, refresh } = useAdminGate(["login"]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState(false);
  const reason = useSyncExternalStore(noSubscribe, () => new URLSearchParams(location.search).get("reason"), () => null);
  const held = useSyncExternalStore(subscribeKept, keptCount, () => 0);
  const intro =
    reason === "idle"
      ? "You were signed out after 30 minutes of inactivity."
      : reason === "ended"
        ? `Your session ended: you were signed out on another device, or it couldn’t be renewed. Sign in again to carry on where you were.${held ? " Changes that hadn’t saved are kept in this tab; they come back when you open them again." : ""}`
        : "Owner access only.";

  if (screen !== "login") return <GateNotice screen={screen} error={gateError} />;
  return (
    <AuthLayout step={1} title="Sign in to the admin" intro={intro}>
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          setBusy(true);
          setError(null);
          try {
            const db = await adminClient();
            const { error } = await db.auth.signInWithPassword({ email: String(form.get("email")), password: String(form.get("password")) });
            if (error) throw error;
            await go(router, refresh);
          } catch (err) {
            setError(message(err));
            setBusy(false);
          }
        }}
      >
        <Field id="email" label="Email">
          <Input id="email" name="email" type="email" autoComplete="username" required autoFocus className="h-9" />
        </Field>
        <Field id="password" label="Password">
          <div className="relative">
            <Input id="password" name="password" type={show ? "text" : "password"} autoComplete="current-password" required className="h-9 pr-9" />
            <button
              type="button"
              onClick={() => setShow((s) => !s)}
              aria-label={show ? "Hide password" : "Show password"}
              className="absolute top-1/2 right-1.5 flex size-6 -translate-y-1/2 items-center justify-center rounded text-a-faint hover:text-a-text"
            >
              {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          </div>
        </Field>
        <Notice tone="bad">{error}</Notice>
        <Button type="submit" busy={busy} className="h-9 w-full">
          Continue
        </Button>
      </form>
    </AuthLayout>
  );
}

// ── Code entry shared by challenge and enrolment ─────────────────────────────
function useCodeSubmit(verify: (code: string) => Promise<void>) {
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const submit = async (value = code) => {
    if (inFlight.current) return; // auto-submit on the 6th digit + Enter must not double-send
    const totp = normalizeTotp(value);
    if (!totp) return setError("Enter the 6 digits shown in your app.");
    inFlight.current = true;
    setBusy(true);
    setError(null);
    try {
      await verify(totp);
    } catch (err) {
      setError(message(err));
      setCode("");
      setBusy(false);
    } finally {
      inFlight.current = false;
    }
  };
  return { code, setCode, error, busy, submit };
}

// ── /admin/mfa ───────────────────────────────────────────────────────────────
type FactorLite = { id: string; friendly_name?: string | null };

export function MfaScreen() {
  const router = useRouter();
  const { screen, error: gateError } = useAdminGate(["mfa"]);
  const [factors, setFactors] = useState<FactorLite[]>([]);
  const [factorId, setFactorId] = useState("");
  const c = useCodeSubmit(async (code) => {
    const db = await adminClient();
    const { error } = await db.auth.mfa.challengeAndVerify({ factorId, code });
    if (error) throw error;
    await go(router);
  });

  useEffect(() => {
    if (screen !== "mfa") return;
    adminClient()
      .then((db) => db.auth.mfa.listFactors())
      .then(({ data }) => {
        const verified = data?.totp ?? [];
        setFactors(verified);
        setFactorId(verified[0]?.id ?? "");
      });
  }, [screen]);

  if (screen !== "mfa") return <GateNotice screen={screen} error={gateError} />;
  return (
    <AuthLayout step={2} icon={<Smartphone className="size-5" />} title="Enter your code" intro="Open your authenticator app and type the 6-digit code." footer={<SignOutLink />}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          c.submit();
        }}
      >
        {factors.length > 1 && (
          <Field id="factor" label="Authenticator">
            <Select id="factor" value={factorId} onChange={(e) => setFactorId(e.target.value)}>
              {factors.map((f, i) => (
                <option key={f.id} value={f.id}>
                  {f.friendly_name || `Authenticator ${i + 1}`}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <OtpInput value={c.code} onChange={c.setCode} onComplete={(v) => factorId && c.submit(v)} invalid={Boolean(c.error)} />
        <Notice tone="bad">{c.error}</Notice>
        <Button type="submit" busy={c.busy} disabled={!factorId} className="h-9 w-full">
          Verify
        </Button>
      </form>
    </AuthLayout>
  );
}

function SignOutLink() {
  const router = useRouter();
  return (
    <button
      type="button"
      className="hover:text-a-text"
      onClick={async () => {
        await signOutOnPurpose("local");
        router.replace(SCREEN_PATH.login);
      }}
    >
      Sign out
    </button>
  );
}

// ── Enrolment (first authenticator, or a backup one from Security) ─────────
export function EnrollTotp({ onDone, friendlyName }: { onDone: () => void; friendlyName: string }) {
  const [enrolment, setEnrolment] = useState<{ id: string; qr: string; secret: string } | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const c = useCodeSubmit(async (code) => {
    const db = await adminClient();
    const { error } = await db.auth.mfa.challengeAndVerify({ factorId: enrolment!.id, code });
    if (error) throw error;
    onDone();
  });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const db = await adminClient();
        // Abandoned attempts leave unverified factors behind; clear them first.
        const { data: list } = await db.auth.mfa.listFactors();
        for (const f of list?.all ?? []) {
          if (f.status === "unverified") await db.auth.mfa.unenroll({ factorId: f.id });
        }
        const { data, error } = await db.auth.mfa.enroll({ factorType: "totp", friendlyName: `${friendlyName} · ${new Date().toISOString().slice(0, 10)}` });
        if (error) throw error;
        if (!cancelled) setEnrolment({ id: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
      } catch (err) {
        if (!cancelled) setLoadError(message(err));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [friendlyName]);

  if (!enrolment) return loadError ? <Notice tone="bad">{loadError}</Notice> : <Spinner label="Preparing a new authenticator…" />;
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        c.submit();
      }}
    >
      <div className="flex gap-4">
        {/* eslint-disable-next-line @next/next/no-img-element -- data: URL from Supabase, not an optimisable asset */}
        <img src={enrolment.qr} alt="QR code for your authenticator app" width={132} height={132} className="size-[132px] shrink-0 rounded-lg border border-a-line bg-white p-1.5" />
        <ol className="space-y-2 text-[12.5px] text-a-muted">
          <li>
            <span className="font-medium text-a-text">1.</span> Open an authenticator (1Password, Bitwarden, Google Authenticator, Aegis…).
          </li>
          <li>
            <span className="font-medium text-a-text">2.</span> Scan the code.
          </li>
          <li>
            <span className="font-medium text-a-text">3.</span> Type the 6 digits below.
          </li>
        </ol>
      </div>
      <details className="rounded-md border border-a-line text-[12.5px]">
        <summary className="flex cursor-pointer items-center gap-2 px-3 py-2 text-a-muted select-none hover:text-a-text">
          <KeyRound className="size-3.5" /> Can’t scan? Enter this key
        </summary>
        <code className="block border-t border-a-line px-3 py-2 font-mono text-[12px] break-all text-a-text select-all">{enrolment.secret}</code>
      </details>
      <OtpInput value={c.code} onChange={c.setCode} onComplete={(v) => c.submit(v)} autoFocus={false} invalid={Boolean(c.error)} />
      <Notice tone="bad">{c.error}</Notice>
      <Button type="submit" busy={c.busy} className="h-9 w-full">
        Verify and turn on
      </Button>
    </form>
  );
}

// ── /admin/mfa/setup ─────────────────────────────────────────────────────────
export function MfaSetupScreen() {
  const router = useRouter();
  const { screen, error } = useAdminGate(["mfa-setup"]);
  if (screen !== "mfa-setup") return <GateNotice screen={screen} error={error} />;
  return (
    <AuthLayout
      step={2}
      icon={<ShieldCheck className="size-5" />}
      title="Set up two-step sign-in"
      intro="Every sign-in needs a code from an authenticator app. Add a backup one under Security afterwards."
      footer={<SignOutLink />}
    >
      <EnrollTotp friendlyName="Primary" onDone={() => go(router)} />
    </AuthLayout>
  );
}
