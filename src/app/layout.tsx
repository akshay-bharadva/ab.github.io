import type { Metadata, Viewport } from "next";
import { DM_Sans, Geist, Geist_Mono, IBM_Plex_Mono, Instrument_Serif, JetBrains_Mono, Space_Grotesk } from "next/font/google";
import { Effects } from "@/components/effects";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { buildAppearanceScript, type SiteAppearance } from "@/lib/appearance";
import { getRepo } from "@/lib/content";
import { siteUrl } from "@/lib/site-url";
import "./globals.css";

// Every theme's fonts are declared, but a browser only downloads the files a
// visible element actually uses, so a visitor on "Minimal" never fetches the
// Cyber or Field Notes fonts. Only the default theme's fonts are preloaded.
const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });
const instrumentSerif = Instrument_Serif({ variable: "--font-instrument-serif", subsets: ["latin"], weight: "400", style: ["normal", "italic"], preload: false });
const dmSans = DM_Sans({ variable: "--font-dm-sans", subsets: ["latin"], preload: false });
const plexMono = IBM_Plex_Mono({ variable: "--font-plex-mono", subsets: ["latin"], weight: ["400", "500", "600"], preload: false });
const jetbrainsMono = JetBrains_Mono({ variable: "--font-jetbrains-mono", subsets: ["latin"], preload: false });
const spaceGrotesk = Space_Grotesk({ variable: "--font-space-grotesk", subsets: ["latin"], preload: false });

const fontVars = [geistSans, geistMono, instrumentSerif, dmSans, plexMono, jetbrainsMono, spaceGrotesk].map((f) => f.variable).join(" ");

export async function generateMetadata(): Promise<Metadata> {
  const site = await getRepo().site();
  return {
    metadataBase: new URL(siteUrl + "/"),
    title: { default: `${site.name} — ${site.roleTitle}`, template: site.seo.titleTemplate },
    description: site.seo.description,
    authors: [{ name: site.name }],
    openGraph: { type: "website", siteName: site.name, locale: "en_US" },
    twitter: { card: "summary_large_image" },
    alternates: { types: { "application/rss+xml": "rss.xml" } },
  };
}

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fcfbf8" },
    { media: "(prefers-color-scheme: dark)", color: "#16181d" },
  ],
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const site = await getRepo().site();
  const appearance: SiteAppearance = {
    defaultSkin: site.theme.defaultSkin,
    allowVisitorSwitch: site.theme.allowVisitorSwitch,
  };

  return (
    <html
      lang="en"
      // The appearance script sets data-skin/theme/motion before React hydrates.
      suppressHydrationWarning
      data-skin={appearance.defaultSkin}
      data-motion="full"
      data-site-appearance={JSON.stringify(appearance)}
      className={`${fontVars} antialiased`}
      style={{ ["--site-accent-h" as string]: String(site.theme.accentHue) }}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: buildAppearanceScript(appearance) }} />
      </head>
      <body className="flex min-h-dvh flex-col">
        <div className="skin-bg" aria-hidden />
        <div className="scroll-progress" aria-hidden />
        <Effects />
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-text focus:px-4 focus:py-2 focus:text-bg"
        >
          Skip to content
        </a>
        <SiteHeader site={site} />
        <main id="main" className="flex-1">
          {children}
        </main>
        <SiteFooter site={site} />
      </body>
    </html>
  );
}
