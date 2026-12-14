import type { Metadata } from "next";
import { WhiteboardScreen } from "@/components/admin/os/whiteboard";

export const metadata: Metadata = { title: "Whiteboard" };

export default function Page() {
  return <WhiteboardScreen />;
}
