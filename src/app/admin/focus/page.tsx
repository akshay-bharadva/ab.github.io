import type { Metadata } from "next";
import { FocusScreen } from "@/components/admin/os/focus";

export const metadata: Metadata = { title: "Focus" };

export default function Page() {
  return <FocusScreen />;
}
