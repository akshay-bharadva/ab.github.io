import type { Metadata } from "next";
import { DiscoverScreen } from "@/components/admin/os/discover";

export const metadata: Metadata = { title: "Discover" };

export default function Page() {
  return <DiscoverScreen />;
}
