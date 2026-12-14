import type { Metadata } from "next";
import { LibraryScreen } from "@/components/admin/os/library";

export const metadata: Metadata = { title: "Library" };

export default function Page() {
  return <LibraryScreen />;
}
