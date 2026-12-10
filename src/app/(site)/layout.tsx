import { SiteChrome } from "@/components/site-chrome";
import { getRepo } from "@/lib/content";

export default async function SiteLayout({ children }: LayoutProps<"/">) {
  const site = await getRepo().site();
  return <SiteChrome site={site}>{children}</SiteChrome>;
}
