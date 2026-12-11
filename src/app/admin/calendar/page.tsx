import type { Metadata } from "next";
import { CalendarScreen } from "@/components/admin/os/calendar";

export const metadata: Metadata = { title: "Calendar" };

export default function Page() {
  return <CalendarScreen />;
}
