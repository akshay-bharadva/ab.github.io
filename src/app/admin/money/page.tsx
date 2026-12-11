import type { Metadata } from "next";
import { MoneyScreen } from "@/components/admin/os/money";

export const metadata: Metadata = { title: "Money" };

export default function Page() {
  return <MoneyScreen />;
}
