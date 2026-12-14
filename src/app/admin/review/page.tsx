import type { Metadata } from "next";
import { ReviewScreen } from "@/components/admin/os/review";

export const metadata: Metadata = { title: "Weekly review" };

export default function Page() {
  return <ReviewScreen />;
}
