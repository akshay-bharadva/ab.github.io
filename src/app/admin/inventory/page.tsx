import type { Metadata } from "next";
import { InventoryScreen } from "@/components/admin/os/inventory";

export const metadata: Metadata = { title: "Inventory" };

export default function Page() {
  return <InventoryScreen />;
}
