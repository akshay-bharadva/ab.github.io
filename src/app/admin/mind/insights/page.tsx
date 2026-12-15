import type { Metadata } from "next";
import { InsightsScreen } from "@/components/admin/os/mind/insights";

export const metadata: Metadata = { title: "Insights" };

export default function Page() {
  return <InsightsScreen />;
}
