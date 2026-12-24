import type { Metadata } from "next";
import { DashboardScreen } from "@/components/admin/dashboard";

export const metadata: Metadata = { title: "Site overview" };

export default function Page() {
  return <DashboardScreen />;
}
