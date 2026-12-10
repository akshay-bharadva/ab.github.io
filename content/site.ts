// Your identity, SEO, navigation and theme. Every value here is placeholder
// content: replace it with yours. The build checks it against
// src/lib/content/schemas.ts and stops with a clear message if a field is wrong.

export const site = {
  name: "Your Name",
  shortName: "YN",
  roleTitle: "Senior Software Engineer",
  tagline: "I build fast, accessible products and the systems behind them.",
  location: "Remote",
  email: "hello@example.com",
  availability: {
    status: "selective",
    note: "Open to senior / staff roles from Q2",
  },
  seo: {
    titleTemplate: "%s — Your Name",
    description: "Senior software engineer. Case studies, writing and notes on building products.",
  },
  theme: {
    // The look visitors see first: "minimal", "field", "cyber" or "aurora".
    defaultSkin: "minimal",
    // Visitors can switch themes from the appearance panel. Set false to lock yours.
    allowVisitorSwitch: true,
    // Accent hue for the Minimal theme. Try 255 (blue), 45 (ember) or 150 (moss).
    accentHue: 255,
  },
  socials: [
    { platform: "github", label: "GitHub", url: "https://github.com/your-handle", showInHeader: true },
    { platform: "linkedin", label: "LinkedIn", url: "https://www.linkedin.com/in/your-handle", showInHeader: true },
    { platform: "email", label: "Email", url: "mailto:hello@example.com", showInHeader: false },
  ],
  nav: [
    { label: "Work", href: "/work" },
    { label: "Writing", href: "/blog" },
    { label: "About", href: "/about" },
    { label: "Now", href: "/now" },
    { label: "Contact", href: "/contact" },
  ],
  footerNav: [
    { label: "Uses", href: "/uses" },
    { label: "RSS", href: "/rss.xml" },
  ],
  bio: {
    short:
      "I'm a software engineer who likes the whole stack: product thinking, interface detail and the plumbing underneath.",
    long: `I've spent the last several years building products used by millions of people, mostly on teams small enough that everyone owns something end to end.

I care about software that feels fast, reads clearly and stays easy to change. Lately that means design systems, performance work and developer tooling.

Outside work I write here, read too many books at once and run.`,
  },
};
