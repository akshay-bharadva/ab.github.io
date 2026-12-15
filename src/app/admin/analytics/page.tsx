import type { Metadata } from "next";
import { SiteAnalyticsScreen } from "@/components/admin/os/analytics";

export const metadata: Metadata = { title: "Site analytics" };

export default function Page() {
  return <SiteAnalyticsScreen />;
}
