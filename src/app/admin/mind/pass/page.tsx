import type { Metadata } from "next";
import { PassScreen } from "@/components/admin/os/mind/pass";

export const metadata: Metadata = { title: "Let it pass" };

export default function Page() {
  return <PassScreen />;
}
