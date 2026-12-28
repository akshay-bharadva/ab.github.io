import type { Metadata } from "next";
import { WheelScreen } from "@/components/admin/os/mind/wheel";

export const metadata: Metadata = { title: "Life wheel" };

export default function Page() {
  return <WheelScreen />;
}
