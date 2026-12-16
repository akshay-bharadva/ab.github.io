// The /about page: experience, education, skills and testimonials.

export const about = {
  // Add roles newest first, e.g.
  // { company: "…", location: "Ontario, Canada", roles: [{ title: "AI Project Specialist", start: "2026-01" }],
  //   summary: "…", highlights: ["…"], stack: ["Python", "TypeScript"] },
  // The Experience section stays hidden while this list is empty.
  experience: [],
  education: [
    {
      institution: "Durham College",
      degree: "Ontario College Graduate Certificate",
      field: "Artificial Intelligence Analysis, Design and Implementation",
      start: "2025-09",
    },
  ],
  skills: [
    {
      name: "Languages",
      skills: [
        { name: "TypeScript", level: "daily" },
        { name: "JavaScript", level: "daily" },
        { name: "Python", level: "daily" },
        { name: "Java", level: "proficient" },
        { name: "SQL", level: "proficient" },
        { name: "PowerShell", level: "familiar" },
      ],
    },
    {
      name: "AI & data",
      skills: [
        { name: "Scoping and delivering AI projects", level: "daily" },
        { name: "LLM integration and prompt design", level: "proficient" },
        { name: "Local models with Ollama", level: "proficient" },
        { name: "Jupyter notebooks", level: "proficient" },
        { name: "Web scraping (Requests, Beautiful Soup)", level: "proficient" },
      ],
    },
    {
      name: "Web",
      skills: [
        { name: "React", level: "proficient" },
        { name: "Next.js", level: "proficient" },
        { name: "Node.js & Express", level: "proficient" },
        { name: "Tailwind CSS", level: "proficient" },
        { name: "Spring MVC", level: "familiar" },
      ],
    },
    {
      name: "Data, infra & security",
      skills: [
        { name: "PostgreSQL & Supabase", level: "proficient" },
        { name: "MySQL", level: "proficient" },
        { name: "MongoDB", level: "familiar" },
        { name: "GitHub Actions", level: "proficient" },
        { name: "Docker", level: "familiar" },
        { name: "Network scanning and monitoring", level: "familiar" },
      ],
    },
  ],
  testimonials: [],
};
