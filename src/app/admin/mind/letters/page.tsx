import type { Metadata } from "next";
import { LettersScreen } from "@/components/admin/os/mind/letters";

export const metadata: Metadata = { title: "Letters to future you" };

export default function Page() {
  return <LettersScreen />;
}
