import type { Metadata } from "next";
import { BoundariesScreen } from "@/components/admin/os/mind/boundaries";

export const metadata: Metadata = { title: "Boundaries" };

export default function Page() {
  return <BoundariesScreen />;
}
