import type { Metadata } from "next";
import { ExportScreen } from "@/components/admin/export";

export const metadata: Metadata = { title: "Export data" };

export default function Page() {
  return <ExportScreen />;
}
