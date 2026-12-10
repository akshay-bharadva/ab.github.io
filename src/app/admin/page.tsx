import type { Metadata } from "next";
import { DashboardScreen } from "@/components/admin/dashboard";

export const metadata: Metadata = { title: { absolute: "Admin" } };

export default function Page() {
  return <DashboardScreen />;
}
