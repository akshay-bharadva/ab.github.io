// The /about page: experience, education, skills and testimonials.
// Example content: replace it with yours.

export const about = {
  // Newest first. The Experience section stays hidden while this list is empty.
  experience: [
    {
      company: "Example Co.",
      location: "Remote",
      roles: [{ title: "Senior Product Engineer", start: "2023-03" }],
      summary: "Lead engineer on the checkout and account teams.",
      highlights: ["Rebuilt checkout: pages load in half the time", "Set up the design system the product team now uses"],
      stack: ["TypeScript", "React", "PostgreSQL"],
    },
    {
      company: "Sample Studio",
      location: "Remote",
      roles: [{ title: "Full-stack Developer", start: "2019-06", end: "2023-02" }],
      summary: "Built web apps for small businesses, from first sketch to launch.",
      highlights: ["Shipped twelve client projects", "Introduced automated tests and previews for every change"],
      stack: ["JavaScript", "Node.js", "Python"],
    },
  ],
  education: [
    {
      institution: "Example University",
      degree: "BSc",
      field: "Computer Science",
      start: "2015-09",
      end: "2019-05",
    },
  ],
  skills: [
    {
      name: "Languages",
      skills: [
        { name: "TypeScript", level: "daily" },
        { name: "Python", level: "proficient" },
        { name: "SQL", level: "proficient" },
      ],
    },
    {
      name: "Web",
      skills: [
        { name: "React", level: "daily" },
        { name: "Next.js", level: "proficient" },
        { name: "Node.js", level: "proficient" },
        { name: "Accessibility", level: "proficient" },
      ],
    },
    {
      name: "Data & infra",
      skills: [
        { name: "PostgreSQL", level: "proficient" },
        { name: "GitHub Actions", level: "proficient" },
        { name: "Docker", level: "familiar" },
      ],
    },
  ],
  testimonials: [
    { quote: "Jordan turns a vague idea into something we can ship, and explains every trade-off along the way.", author: "Sam Example", authorTitle: "Product Lead, Example Co." },
  ],
};
