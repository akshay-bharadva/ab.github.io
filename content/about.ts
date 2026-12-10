// The /about page: experience, education, skills and testimonials.
// Placeholder content: replace with yours.

export const about = {
  experience: [
    {
      company: "Example Corp",
      companyUrl: "https://example.com",
      location: "Remote",
      roles: [
        { title: "Senior Software Engineer", start: "2023-03" },
        { title: "Software Engineer II", start: "2021-01", end: "2023-03" },
      ],
      summary: "Frontend platform team for a marketplace with 40M monthly users.",
      highlights: [
        "Led the migration of 180 screens to a token-based design system with zero visual regressions.",
        "Cut median checkout LCP from 3.4 s to 1.3 s; conversion rose 4.1%.",
        "Mentored four engineers; two were promoted within a year.",
      ],
      stack: ["TypeScript", "React", "Next.js", "Node.js", "PostgreSQL"],
    },
    {
      company: "Startup Studio",
      roles: [{ title: "Full-stack Engineer", start: "2018-06", end: "2020-12" }],
      summary: "Third engineer at a B2B SaaS startup.",
      highlights: [
        "Built the billing system from scratch on Stripe.",
        "Owned the public API and its documentation.",
      ],
      stack: ["TypeScript", "Vue", "Python", "AWS"],
    },
  ],
  education: [
    {
      institution: "State University",
      degree: "B.Tech",
      field: "Computer Engineering",
      start: "2014-07",
      end: "2018-05",
    },
  ],
  skills: [
    {
      name: "Languages",
      skills: [
        { name: "TypeScript", level: "daily" },
        { name: "SQL", level: "daily" },
        { name: "Python", level: "proficient" },
        { name: "Go", level: "familiar" },
      ],
    },
    {
      name: "Frontend",
      skills: [
        { name: "React", level: "daily" },
        { name: "Next.js", level: "daily" },
        { name: "CSS & design systems", level: "daily" },
        { name: "Web performance", level: "proficient" },
      ],
    },
    {
      name: "Backend & infra",
      skills: [
        { name: "Node.js", level: "daily" },
        { name: "PostgreSQL", level: "proficient" },
        { name: "Supabase", level: "proficient" },
        { name: "AWS", level: "familiar" },
      ],
    },
  ],
  testimonials: [
    {
      quote:
        "The rare engineer who sweats the interface details and the architecture underneath. Our design system exists because of them.",
      author: "A. Colleague",
      authorTitle: "Engineering Manager, Example Corp",
      relation: "Managed me for two years",
    },
  ],
};
