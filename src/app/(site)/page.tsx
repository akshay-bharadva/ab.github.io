import { HomeView } from "@/components/views/home";
import { getRepo } from "@/lib/content";

export default async function HomePage() {
  const repo = getRepo();
  const [site, home, projects, posts, now] = await Promise.all([repo.site(), repo.home(), repo.projects(), repo.posts(), repo.now()]);
  return <HomeView built={{ site, home, projects, posts, now }} />;
}
