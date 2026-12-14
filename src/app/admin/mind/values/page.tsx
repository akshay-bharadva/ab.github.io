import type { Metadata } from "next";
import { ValuesScreen } from "@/components/admin/os/mind/values";

export const metadata: Metadata = { title: "Best version" };

export default function Page() {
  return <ValuesScreen />;
}
