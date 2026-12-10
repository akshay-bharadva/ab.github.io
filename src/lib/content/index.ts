import { cache } from "react";
import { createLocalRepo } from "./local";
import type { ContentRepository } from "./types";

export type { ContentRepository } from "./types";

/**
 * The single entry point pages use for content.
 * Static-first: this returns the local (repo files) adapter. When Supabase is
 * added, it becomes withFallback(supabaseRepo, localRepo) behind the
 * capability probe (docs/ARCHITECTURE.md §1.2), and no page changes.
 */
export const getRepo = cache((): ContentRepository => createLocalRepo());
