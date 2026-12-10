// The home page. Placeholder content: replace with yours.

export const home = {
  hero: {
    eyebrow: "Software engineer",
    headline: "I build products that feel *fast* and stay easy to change.",
    sub: "Eight years shipping web platforms, design systems and developer tools. Currently focused on performance and frontend architecture.",
    primaryCta: { label: "See my work", href: "/work" },
    secondaryCta: { label: "Get in touch", href: "/contact" },
  },
  proof: [
    { value: "8 yrs", label: "building for the web" },
    { value: "40M+", label: "users on products I shipped" },
    { value: "-62%", label: "median LCP on a flagship app" },
  ],
  // Slugs of files in content/projects. Up to three.
  featuredProjects: ["design-system-migration", "checkout-performance"],
  writingCount: 4,
  // The "pick a look" section that lets visitors switch themes.
  themeShowcase: true,
};
