import type { Metadata } from "next";
import { RemindersScreen } from "@/components/admin/os/reminders";

export const metadata: Metadata = { title: "Reminders" };

export default function Page() {
  return <RemindersScreen />;
}
