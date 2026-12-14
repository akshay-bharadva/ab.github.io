import type { Metadata } from "next";
import { GoodScreen } from "@/components/admin/os/mind/good";

export const metadata: Metadata = { title: "Good things" };

export default function Page() {
  return <GoodScreen />;
}
