// `output: "export"` refuses a [slug] route that generates no pages, so a site
// with no posts yet (or no projects) couldn't build. Then the route gets one
// stand-in page that shows "not found". Its slug can't be a real one: slugs
// are lowercase words and hyphens, never "_".
export const NO_ITEMS_SLUG = "_none";

export function slugParams(items: { slug: string }[]): { slug: string }[] {
  return items.length > 0 ? items.map((i) => ({ slug: i.slug })) : [{ slug: NO_ITEMS_SLUG }];
}
