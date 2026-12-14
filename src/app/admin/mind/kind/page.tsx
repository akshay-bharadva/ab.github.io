import type { Metadata } from "next";
import { KindScreen } from "@/components/admin/os/mind/kind";

export const metadata: Metadata = { title: "Kind self-talk" };

export default function Page() {
  return <KindScreen />;
}
