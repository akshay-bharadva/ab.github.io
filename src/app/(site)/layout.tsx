import { LiveSiteChrome } from "@/components/live-site";
import { contentRevision, getRepo } from "@/lib/content";

export default async function SiteLayout({ children }: LayoutProps<"/">) {
  const [site, revision] = await Promise.all([getRepo().site(), contentRevision()]);
  return (
    <LiveSiteChrome site={site} revision={revision}>
      {children}
    </LiveSiteChrome>
  );
}
