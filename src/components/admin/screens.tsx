"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { adminClient, currentScreen, friendlyAuthError } from "@/lib/admin/client";
import { SCREEN_PATH, normalizeTotp, type AdminScreen } from "@/lib/admin/flow";
import { Button, CodeField, ErrorText, Field, Loading, Panel } from "./admin-ui";
import { useAdminGate } from "./use-admin-gate";

const message = (e: unknown) => friendlyAuthError(e instanceof Error ? e.message : String(e));

/** Explains the screens that have no page of their own. */
export function GateNotice({ screen, error }: { screen: AdminScreen | null; error: string | null }) {
  if (error) return <Panel title="Can’t open the admin"><ErrorText>{error}</ErrorText></Panel>;
  if (screen === "unconfigured")
    return (
      <Panel title="Admin is off" intro="This site was built without Supabase, so there is nothing to sign in to.">
        <p className="text-step--1 text-muted">
          Set <code>NEXT_PUBLIC_SUPABASE_URL</code> and <code>NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY</code> and rebuild. The README’s
          “Add Supabase” section has the steps.
        </p>
      </Panel>
    );
  if (screen === "no-owner")
    return (
      <Panel title="One setup step left" intro="You’re signed in, but no owner is registered in the database yet.">
        <p className="text-step--1 text-muted">
          In the Supabase SQL editor run <code>insert into app.owner (id) values (&apos;&lt;your user id&gt;&apos;);</code> with the id from
          Authentication → Users, then reload.
        </p>
        <SignOutButton className="mt-6" />
      </Panel>
    );
  if (screen === "not-owner")
    return (
      <Panel title="Not the owner" intro="This account can’t open the admin.">
        <SignOutButton />
      </Panel>
    );
  return <Loading />;
}

export function SignOutButton({ scope = "local", className }: { scope?: "local" | "global"; className?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      variant={scope === "global" ? "danger" : "quiet"}
      busy={busy}
      className={className}
      onClick={async () => {
        setBusy(true);
        const db = await adminClient();
        await db.auth.signOut({ scope });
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
  if (s in SCREEN_PATH) router.replace(SCREEN_PATH[s as keyof typeof SCREEN_PATH]);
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
  const idle = useSyncExternalStore(
    noSubscribe,
    () => new URLSearchParams(location.search).get("reason") === "idle",
    () => false,
  );

  if (screen !== "login") return <GateNotice screen={screen} error={gateError} />;
  return (
    <Panel title="Sign in" intro={idle ? "You were signed out after 30 minutes of inactivity." : "Owner access only."}>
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
        <Field label="Email" name="email" type="email" autoComplete="username" required autoFocus />
        <Field label="Password" name="password" type="password" autoComplete="current-password" required />
        <ErrorText>{error}</ErrorText>
        <Button type="submit" busy={busy} className="w-full">
          Continue
        </Button>
      </form>
    </Panel>
  );
}

// ── /admin/mfa ───────────────────────────────────────────────────────────────
type FactorLite = { id: string; friendly_name?: string | null };

export function MfaScreen() {
  const router = useRouter();
  const { screen, error: gateError } = useAdminGate(["mfa"]);
  const [factors, setFactors] = useState<FactorLite[]>([]);
  const [factorId, setFactorId] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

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
    <Panel title="Two-step check" intro="Enter the code from your authenticator app.">
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          const totp = normalizeTotp(code);
          if (!totp) return setError("Enter the 6 digits shown in your app.");
          setBusy(true);
          setError(null);
          try {
            const db = await adminClient();
            const { error } = await db.auth.mfa.challengeAndVerify({ factorId, code: totp });
            if (error) throw error;
            await go(router);
          } catch (err) {
            setError(message(err));
            setCode("");
            setBusy(false);
          }
        }}
      >
        {factors.length > 1 && (
          <label className="block">
            <span className="text-step--1 font-medium">Authenticator</span>
            <select
              value={factorId}
              onChange={(e) => setFactorId(e.target.value)}
              className="mt-1.5 block h-11 w-full rounded-[var(--radius-sm)] border border-border bg-surface px-3"
            >
              {factors.map((f, i) => (
                <option key={f.id} value={f.id}>
                  {f.friendly_name || `Authenticator ${i + 1}`}
                </option>
              ))}
            </select>
          </label>
        )}
        <CodeField value={code} onChange={setCode} />
        <ErrorText>{error}</ErrorText>
        <Button type="submit" busy={busy} disabled={!factorId} className="w-full">
          Verify
        </Button>
      </form>
      <div className="mt-6">
        <SignOutButton />
      </div>
    </Panel>
  );
}

// ── Enrolment (first authenticator, or a backup one from Security) ─────────
export function EnrollTotp({ onDone, friendlyName }: { onDone: () => void; friendlyName: string }) {
  const [enrolment, setEnrolment] = useState<{ id: string; qr: string; secret: string } | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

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
        if (!cancelled) setError(message(err));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [friendlyName]);

  if (!enrolment) return error ? <ErrorText>{error}</ErrorText> : <Loading label="Preparing a new authenticator…" />;
  return (
    <form
      className="space-y-5"
      onSubmit={async (e) => {
        e.preventDefault();
        const totp = normalizeTotp(code);
        if (!totp) return setError("Enter the 6 digits shown in your app.");
        setBusy(true);
        setError(null);
        try {
          const db = await adminClient();
          const { error } = await db.auth.mfa.challengeAndVerify({ factorId: enrolment.id, code: totp });
          if (error) throw error;
          onDone();
        } catch (err) {
          setError(message(err));
          setBusy(false);
        }
      }}
    >
      <ol className="list-decimal space-y-2 pl-5 text-step--1 text-muted">
        <li>Open an authenticator app (1Password, Bitwarden, Google Authenticator, Aegis, …).</li>
        <li>Scan the code, or type the key below.</li>
        <li>Enter the 6-digit code it shows.</li>
      </ol>
      {/* eslint-disable-next-line @next/next/no-img-element -- data: URL from Supabase, not an optimisable asset */}
      <img src={enrolment.qr} alt="QR code for your authenticator app" width={192} height={192} className="mx-auto rounded-md bg-white p-2" />
      <details className="text-step--1">
        <summary className="cursor-pointer text-muted">Can’t scan? Show the key</summary>
        <code className="mt-2 block break-all rounded-[var(--radius-sm)] bg-surface-2 p-3 font-mono">{enrolment.secret}</code>
      </details>
      <CodeField value={code} onChange={setCode} autoFocus={false} />
      <ErrorText>{error}</ErrorText>
      <Button type="submit" busy={busy} className="w-full">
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
    <Panel
      title="Set up two-step sign-in"
      intro="The admin requires a code from an authenticator app on every sign-in. Afterwards, add a second one under Security: it is your only way back in if you lose this one."
    >
      <EnrollTotp friendlyName="Primary" onDone={() => go(router)} />
      <div className="mt-6">
        <SignOutButton />
      </div>
    </Panel>
  );
}

export function AdminNav() {
  return (
    <nav aria-label="Admin" className="flex flex-wrap items-center gap-x-5 gap-y-2 text-step--1">
      <Link href="/admin/" className="hover:text-accent">
        Overview
      </Link>
      <Link href="/admin/security/" className="hover:text-accent">
        Security
      </Link>
      <Link href="/" className="text-muted hover:text-text">
        View site ↗
      </Link>
    </nav>
  );
}
