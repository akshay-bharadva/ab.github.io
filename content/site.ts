// Your identity, SEO, navigation and theme. The build checks it against
// src/lib/content/schemas.ts and stops with a clear message if a field is wrong.
//
// Everything here is example content for "Jordan Lee", who doesn't exist.
// Replace it with yours (README → Make it yours).

export const site = {
  name: "Jordan Lee",
  shortName: "JL",
  roleTitle: "Product Engineer",
  tagline: "I build calm, fast web products and the small tools that keep teams moving.",
  location: "Anywhere, remote",
  email: "hello@example.com",
  availability: {
    status: "open",
    note: "Open to full-time roles and small freelance projects",
  },
  seo: {
    titleTemplate: "%s — Jordan Lee",
    description: "Jordan Lee, product engineer. Selected work, writing, and what I'm up to now.",
  },
  theme: {
    // Minimal, Field Notes, Cyber or Aurora. Visitors can still pick another look.
    defaultSkin: "minimal",
    allowVisitorSwitch: true,
    // The accent colour's hue, 0–360.
    accentHue: 200,
  },
  socials: [
    { platform: "github", label: "GitHub", url: "https://github.com/", showInHeader: true },
    { platform: "linkedin", label: "LinkedIn", url: "https://www.linkedin.com/", showInHeader: true },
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
    short: "I'm a product engineer who likes small teams, plain interfaces and software that keeps working after launch day.",
    long: `I build web products end to end: talking to the people who'll use them, shaping the interface, and writing the code and the database behind it.

Most of my work sits where product and engineering meet: turning a fuzzy request into something a team can ship in a week, then measuring whether it helped.

This is example text. Replace it in content/site.ts with a few paragraphs about you: what you do, what you care about, and what you're doing outside work.`,
  },
};
