import type { Metadata } from "next";
import Link from "next/link";
import { Container } from "@/components/site-chrome";

// The admin is a set of static pages that talk to Supabase from the browser.
// Nothing here is secret: the database decides what the signed-in user may see.
export const metadata: Metadata = {
  title: { default: "Admin", template: "%s · Admin" },
  robots: { index: false, follow: false },
};

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <>
      <header className="border-b border-border">
        <Container>
          <div className="flex h-14 items-center justify-between">
            <Link href="/admin/" className="font-medium">
              Admin
            </Link>
            <span className="eyebrow">Owner only</span>
          </div>
        </Container>
      </header>
      <main id="main" className="flex-1">
        <Container>{children}</Container>
      </main>
    </>
  );
}
