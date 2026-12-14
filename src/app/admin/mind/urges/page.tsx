import type { Metadata } from "next";
import { UrgesScreen } from "@/components/admin/os/mind/urges";

export const metadata: Metadata = { title: "Urges" };

export default function Page() {
  return <UrgesScreen />;
}
