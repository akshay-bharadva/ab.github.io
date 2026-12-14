import type { Metadata } from "next";
import { MemoriesScreen } from "@/components/admin/os/mind/memories";

export const metadata: Metadata = { title: "Memories" };

export default function Page() {
  return <MemoriesScreen />;
}
