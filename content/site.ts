// Your identity, SEO, navigation and theme. The build checks it against
// src/lib/content/schemas.ts and stops with a clear message if a field is wrong.

export const site = {
  name: "Akshay Bharadva",
  shortName: "AB",
  roleTitle: "AI Project Specialist",
  tagline: "I take AI ideas from a promising demo to software people rely on, and I'm growing into securing what I build.",
  location: "Ontario, Canada",
  email: "akshaybharadva19@gmail.com",
  availability: {
    status: "open",
    note: "Open to full-time, part-time and freelance work, remote or in Ontario",
  },
  seo: {
    titleTemplate: "%s — Akshay Bharadva",
    description: "Akshay Bharadva, AI Project Specialist and full-stack developer in Ontario. Projects, writing and what I'm learning in cybersecurity.",
  },
  theme: {
    // Minimal reads cleanly for recruiters; visitors can still pick another look.
    defaultSkin: "minimal",
    allowVisitorSwitch: true,
    // A calm teal-blue.
    accentHue: 200,
  },
  socials: [
    { platform: "github", label: "GitHub", url: "https://github.com/akshay-bharadva", showInHeader: true },
    { platform: "linkedin", label: "LinkedIn", url: "https://www.linkedin.com/in/akshay-bharadva", showInHeader: true },
    { platform: "other", label: "Upwork", url: "https://www.upwork.com/freelancers/akshay-bharadva", showInHeader: false },
    { platform: "email", label: "Email", url: "mailto:akshaybharadva19@gmail.com", showInHeader: false },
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
      "I'm an AI Project Specialist and full-stack developer in Ontario. I build with Node.js, TypeScript, Python and Java, and I'm learning cybersecurity so the things I ship stay safe.",
    long: `I work as an AI Project Specialist: the person between an idea that works in a notebook and a tool a team can use every day. That means scoping what the model should and shouldn't do, building the software around it, and making sure it keeps working after the demo.

Before and alongside that I've built full-stack apps end to end: a MERN social app, a Spring MVC document generator, a network security monitor with a live dashboard, and Foliokit, an open-source portfolio kit with an optional private workspace. I studied Artificial Intelligence Analysis, Design and Implementation at Durham College.

Right now I'm building a foundation in cybersecurity, from networking and Linux up to security operations, because AI systems are only as useful as they are trustworthy.

Outside work I read, play games on PC and mobile, go to the gym most evenings, and look for new corners of Ontario and Quebec to walk around.`,
  },
};
