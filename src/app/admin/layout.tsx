import type { Metadata, Viewport } from "next";
import { ToastProvider } from "@/components/admin/toast";
import { ADMIN_MODE_SCRIPT } from "@/components/admin/mode";
import { DARK_BAR, LIGHT_BAR } from "@/components/admin/mode-colors";
import { RegisterServiceWorker } from "@/components/admin/pwa";
import { basePath } from "@/lib/site-url";

// The admin is a set of static pages that talk to Supabase from the browser.
// Nothing here is secret: the database decides what the signed-in user may see.
export const metadata: Metadata = {
  title: { default: "Admin", template: "%s · Admin" },
  robots: { index: false, follow: false },
  // Installable as an app (Add to Home Screen on iPad/iPhone, Install in Chrome/Edge).
  // Only the admin links the manifest, so visitors to the site never see an install prompt.
  manifest: `${basePath}/admin/manifest.webmanifest`,
  appleWebApp: { capable: true, title: "Admin", statusBarStyle: "default" },
  icons: { apple: `${basePath}/admin/apple-touch-icon.png` },
};

export const viewport: Viewport = {
  // The bottom bar pads itself above the iPhone home indicator.
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: LIGHT_BAR },
    { media: "(prefers-color-scheme: dark)", color: DARK_BAR },
  ],
};

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    // data-mode is replaced before paint by the script; React must not fight it.
    <div className="admin-app" data-mode="light" suppressHydrationWarning>
      <script dangerouslySetInnerHTML={{ __html: ADMIN_MODE_SCRIPT }} />
      <RegisterServiceWorker />
      <ToastProvider>{children}</ToastProvider>
    </div>
  );
}
