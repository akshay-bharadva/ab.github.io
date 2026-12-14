import type { Metadata } from "next";
import { DriveScreen } from "@/components/admin/os/drive";

export const metadata: Metadata = { title: "Drive" };

export default function Page() {
  return <DriveScreen />;
}
