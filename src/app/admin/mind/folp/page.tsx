import type { Metadata } from "next";
import { FolpScreen } from "@/components/admin/os/mind/folp";

export const metadata: Metadata = { title: "Fear of losing someone" };

export default function Page() {
  return <FolpScreen />;
}
