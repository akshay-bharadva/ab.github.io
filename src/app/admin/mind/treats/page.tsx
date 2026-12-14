import type { Metadata } from "next";
import { TreatsScreen } from "@/components/admin/os/mind/treats";

export const metadata: Metadata = { title: "Treats" };

export default function Page() {
  return <TreatsScreen />;
}
