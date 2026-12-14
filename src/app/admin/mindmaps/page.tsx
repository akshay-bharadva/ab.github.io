import type { Metadata } from "next";
import { MindMapsScreen } from "@/components/admin/os/mindmaps";

export const metadata: Metadata = { title: "Mind maps" };

export default function Page() {
  return <MindMapsScreen />;
}
