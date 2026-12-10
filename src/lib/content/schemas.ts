import { z } from "zod";

// These schemas are the contract between every content source. The local
// adapter validates against them today; the Supabase adapter will validate
// against the same ones, so pages never care where data came from.

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}(-\d{2})?$/, "Use YYYY-MM or YYYY-MM-DD");

/** Web links only: no javascript: or data: URLs, since documents are edited in a browser form. */
export const httpUrl = z.string().url().regex(/^https?:\/\//i, "Use a link starting with https://");

export const slugSchema = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Slugs are lowercase words joined by hyphens");

export const statusSchema = z.enum(["draft", "published", "archived"]);

export const socialSchema = z.object({
  platform: z.enum(["github", "linkedin", "x", "bluesky", "mastodon", "youtube", "email", "rss", "other"]),
  label: z.string(),
  url: httpUrl.or(z.string().regex(/^mailto:[^\s@]+@[^\s@]+$/, "Use https://… or mailto:you@example.com")),
  showInHeader: z.boolean().default(false),
});

export const navItemSchema = z.object({
  label: z.string(),
  href: z.string().regex(/^\/(?!\/)/, "Use a path on this site, like /work"),
});

export const siteSchema = z.object({
  name: z.string().min(1),
  shortName: z.string().min(1),
  roleTitle: z.string(),
  tagline: z.string().max(160),
  location: z.string().optional(),
  email: z.string().email(),
  availability: z.object({
    status: z.enum(["open", "selective", "closed"]),
    note: z.string().optional(),
  }),
  seo: z.object({
    titleTemplate: z.string().includes("%s"),
    description: z.string().max(200),
  }),
  theme: z.object({
    /** The look visitors get first. */
    defaultSkin: z.enum(["minimal", "field", "cyber", "aurora"]).default("minimal"),
    /** Let visitors pick another theme from the appearance panel. */
    allowVisitorSwitch: z.boolean().default(true),
    // OKLCH hue for the Minimal theme's accent: 255 graphite-blue, 45 ember, 150 moss.
    accentHue: z.number().min(0).max(360).default(255),
  }),
  socials: z.array(socialSchema),
  nav: z.array(navItemSchema).max(6),
  footerNav: z.array(navItemSchema),
  bio: z.object({
    short: z.string().max(280),
    long: z.string(),
  }),
});

export const heroSchema = z.object({
  eyebrow: z.string().optional(),
  headline: z.string(),
  sub: z.string(),
  primaryCta: navItemSchema,
  secondaryCta: navItemSchema.optional(),
});

export const proofSchema = z.object({
  value: z.string(),
  label: z.string(),
});

export const homeSchema = z.object({
  hero: heroSchema,
  proof: z.array(proofSchema).max(4),
  featuredProjects: z.array(slugSchema).max(3),
  writingCount: z.number().int().min(0).max(8).default(4),
  /** Show the "pick a look" theme section on the home page. */
  themeShowcase: z.boolean().default(true),
});

export const metricSchema = z.object({
  label: z.string(),
  value: z.string(),
  context: z.string().optional(),
});

export const projectFrontmatterSchema = z.object({
  title: z.string(),
  subtitle: z.string().optional(),
  summary: z.string().max(200),
  kind: z.enum(["case_study", "project", "oss", "experiment"]),
  status: statusSchema.default("published"),
  role: z.string(),
  company: z.string().optional(),
  teamSize: z.number().int().positive().optional(),
  start: isoDate,
  end: isoDate.optional(),
  featured: z.boolean().default(false),
  order: z.number().int().default(0),
  cover: z.string().optional(),
  coverAlt: z.string().optional(),
  stack: z.array(z.string()).default([]),
  tags: z.array(z.string()).default([]),
  metrics: z.array(metricSchema).default([]),
  links: z
    .object({
      live: httpUrl.optional(),
      repo: httpUrl.optional(),
    })
    .default({}),
  toc: z.boolean().default(true),
});

export const postFrontmatterSchema = z.object({
  title: z.string(),
  subtitle: z.string().optional(),
  excerpt: z.string().max(240),
  status: statusSchema.default("published"),
  publishedAt: isoDate,
  updatedAt: isoDate.optional(),
  tags: z.array(z.string()).default([]),
  featured: z.boolean().default(false),
  canonicalUrl: httpUrl.optional(),
  toc: z.boolean().default(true),
});

export const experienceSchema = z.object({
  company: z.string(),
  companyUrl: httpUrl.optional(),
  location: z.string().optional(),
  roles: z
    .array(
      z.object({
        title: z.string(),
        start: isoDate,
        end: isoDate.optional(),
      }),
    )
    .min(1),
  summary: z.string().optional(),
  highlights: z.array(z.string()).max(5).default([]),
  stack: z.array(z.string()).default([]),
});

export const educationSchema = z.object({
  institution: z.string(),
  degree: z.string(),
  field: z.string().optional(),
  start: isoDate,
  end: isoDate.optional(),
});

export const skillGroupSchema = z.object({
  name: z.string(),
  skills: z.array(
    z.object({
      name: z.string(),
      // Three honest tiers instead of meaningless percentage bars.
      level: z.enum(["daily", "proficient", "familiar"]),
    }),
  ),
});

export const testimonialSchema = z.object({
  quote: z.string(),
  author: z.string(),
  authorTitle: z.string(),
  relation: z.string().optional(),
});

export const aboutSchema = z.object({
  experience: z.array(experienceSchema),
  education: z.array(educationSchema),
  skills: z.array(skillGroupSchema),
  testimonials: z.array(testimonialSchema),
});

export const updateSchema = z.object({
  date: isoDate,
  kind: z.enum(["note", "shipped", "reading", "learning", "life"]),
  body: z.string().max(500),
  link: httpUrl.optional(),
});

export const nowSchema = z.object({
  intro: z.string(),
  updatedAt: isoDate,
  updates: z.array(updateSchema),
});

export const usesSchema = z.array(
  z.object({
    category: z.string(),
    items: z.array(
      z.object({
        name: z.string(),
        description: z.string(),
        url: httpUrl.optional(),
      }),
    ),
  }),
);

export type Site = z.infer<typeof siteSchema>;
export type Home = z.infer<typeof homeSchema>;
export type ProjectFrontmatter = z.infer<typeof projectFrontmatterSchema>;
export type PostFrontmatter = z.infer<typeof postFrontmatterSchema>;
export type About = z.infer<typeof aboutSchema>;
export type Now = z.infer<typeof nowSchema>;
export type Uses = z.infer<typeof usesSchema>;
export type NavItem = z.infer<typeof navItemSchema>;
