import type { Metadata } from "next";
import { TodayScreen } from "@/components/admin/dashboard";

export const metadata: Metadata = { title: { absolute: "Today · Admin" } };

export default function Page() {
  return <TodayScreen />;
}
