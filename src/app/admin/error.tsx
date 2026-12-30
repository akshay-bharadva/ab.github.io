"use client";

import { catchError } from "next/error";
import { usePathname } from "next/navigation";
import { Shell } from "@/components/admin/admin-shell";
import { CrashNotice } from "@/components/admin/screen-error";

type Props = { error: unknown; retry: () => void };

function Bare({ error, retry }: Props) {
  return (
    <main id="main" className="min-h-dvh bg-a-bg px-5 text-a-text">
      <CrashNotice error={error} retry={retry} home />
    </main>
  );
}

// If the shell is what broke, say it without the shell.
const ShellOrBare = catchError(function ShellBroke(props: Props) {
  return <Bare {...props} />;
});

// A screen broke while drawing itself (its own code runs above the shell it
// renders, so the boundary inside the shell can't catch it). Put the shell
// back around the notice, so the sidebar still leads everywhere else. Signing
// in has no sidebar to offer.
export default function AdminError({ error, retry }: Props) {
  const path = usePathname() ?? "";
  if (/\/admin\/(login|mfa)\//.test(path)) return <Bare error={error} retry={retry} />;
  return (
    <ShellOrBare error={error} retry={retry}>
      <Shell title="Something broke">
        <CrashNotice error={error} retry={retry} />
      </Shell>
    </ShellOrBare>
  );
}
