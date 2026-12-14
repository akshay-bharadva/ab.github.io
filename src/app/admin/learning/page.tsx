import type { Metadata } from "next";
import { LearningScreen } from "@/components/admin/os/learning";

export const metadata: Metadata = { title: "Learning" };

export default function Page() {
  return <LearningScreen />;
}
