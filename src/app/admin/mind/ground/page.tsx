import type { Metadata } from "next";
import { GroundScreen } from "@/components/admin/os/mind/ground";

export const metadata: Metadata = { title: "Ground me" };

export default function Page() {
  return <GroundScreen />;
}
