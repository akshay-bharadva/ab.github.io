import type { About, Home, Now, PostFrontmatter, ProjectFrontmatter, Site, Uses } from "./schemas";

/** `revision` is the database row's updated_at; absent for repo files. Live pages compare it to spot newer content. */
type Revisioned = { revision?: string };

export type ProjectSummary = ProjectFrontmatter & Revisioned & { slug: string };
export type Project = ProjectSummary & { html: string; headings: Heading[] };

export type PostSummary = PostFrontmatter & Revisioned & { slug: string; readingMinutes: number };
export type Post = PostSummary & { html: string; headings: Heading[] };

export type Heading = { id: string; text: string; depth: 2 | 3 };

/**
 * The one interface every page reads through. Today only the local adapter
 * implements it; a Supabase adapter (wrapped in a fallback to this one)
 * comes next, without any page changing.
 */
export interface ContentRepository {
  site(): Promise<Site>;
  home(): Promise<Home>;
  about(): Promise<About>;
  now(): Promise<Now>;
  uses(): Promise<Uses>;
  projects(): Promise<ProjectSummary[]>;
  project(slug: string): Promise<Project | null>;
  posts(): Promise<PostSummary[]>;
  post(slug: string): Promise<Post | null>;
}
