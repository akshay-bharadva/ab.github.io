import type { Metadata } from "next";
import { WorryScreen } from "@/components/admin/os/mind/worry";

export const metadata: Metadata = { title: "Worry time" };

export default function Page() {
  return <WorryScreen />;
}
