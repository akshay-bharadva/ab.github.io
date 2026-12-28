import type { Metadata } from "next";
import { TasksCustomizeScreen } from "@/components/admin/os/tasks-customize";

export const metadata: Metadata = { title: "Fields & rules" };

export default function Page() {
  return <TasksCustomizeScreen />;
}
