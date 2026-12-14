import type { Metadata } from "next";
import { FomoScreen } from "@/components/admin/os/mind/fomo";

export const metadata: Metadata = { title: "FOMO check" };

export default function Page() {
  return <FomoScreen />;
}
