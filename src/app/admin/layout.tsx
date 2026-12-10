import type { Metadata } from "next";
import { ToastProvider } from "@/components/admin/toast";
import { ADMIN_MODE_SCRIPT } from "@/components/admin/mode";

// The admin is a set of static pages that talk to Supabase from the browser.
// Nothing here is secret: the database decides what the signed-in user may see.
export const metadata: Metadata = {
  title: { default: "Admin", template: "%s · Admin" },
  robots: { index: false, follow: false },
};

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    // data-mode is replaced before paint by the script; React must not fight it.
    <div className="admin-app" data-mode="light" suppressHydrationWarning>
      <script dangerouslySetInnerHTML={{ __html: ADMIN_MODE_SCRIPT }} />
      <ToastProvider>{children}</ToastProvider>
    </div>
  );
}
