import type { Metadata } from "next";
import { MfaSetupScreen } from "@/components/admin/screens";

export const metadata: Metadata = { title: "Set up two-step sign-in" };

export default function Page() {
  return <MfaSetupScreen />;
}
