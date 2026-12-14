import type { Metadata } from "next";
import { UntangleScreen } from "@/components/admin/os/mind/untangle";

export const metadata: Metadata = { title: "Untangle a thought" };

export default function Page() {
  return <UntangleScreen />;
}
