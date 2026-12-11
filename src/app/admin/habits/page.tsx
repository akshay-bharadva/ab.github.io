import type { Metadata } from "next";
import { HabitsScreen } from "@/components/admin/os/habits";

export const metadata: Metadata = { title: "Habits" };

export default function Page() {
  return <HabitsScreen />;
}
