import type { Metadata } from "next";
import { MindScreen } from "@/components/admin/os/mind/hub";

export const metadata: Metadata = { title: "Mind" };

export default function Page() {
  return <MindScreen />;
}
