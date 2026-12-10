import type { Metadata } from "next";
import { MfaScreen } from "@/components/admin/screens";

export const metadata: Metadata = { title: "Two-step check" };

export default function Page() {
  return <MfaScreen />;
}
