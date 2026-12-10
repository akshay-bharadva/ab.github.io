# Portfolio

A static-first portfolio: Next.js exported to plain HTML and hosted free on GitHub Pages. Supabase support (live content, admin, PersonalOS) comes next and is optional: the static content in `content/` always stays as the fallback.

Architecture and roadmap: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Run it

Needs Node 24.

```bash
npm install
npm run dev          # http://localhost:3000
SHOW_DRAFTS=1 npm run dev   # also show drafts
npm run check        # typecheck + lint + tests + build
npm run build && npm run preview   # serve the real static output from out/
```

## Make it yours

Everything is placeholder content. Edit these files; the build validates them and names the file and field if something is wrong.

| File | Controls |
| --- | --- |
| `content/site.ts` | Name, role, email, availability, SEO, socials, navigation, accent colour, bio |
| `content/home.ts` | Hero, proof numbers, featured projects, how many posts to show |
| `content/about.ts` | Experience, education, skills (3 tiers), testimonials |
| `content/now.ts` | The /now paragraph and short updates |
| `content/uses.ts` | Tools and hardware |
| `content/projects/*.md` | Projects and case studies (file name = URL slug) |
| `content/posts/*.md` | Blog posts (file name = URL slug; `status: draft` hides one) |

Frontmatter fields for projects and posts are defined in `src/lib/content/schemas.ts`. Put images in `public/media/` and reference them as `/media/name.png`; the base path is added for you.

## Deploy

1. Push to a GitHub repo on the `main` branch.
2. Repo **Settings → Pages → Source: GitHub Actions**.
3. `.github/workflows/deploy.yml` tests, builds and deploys on every push. It reads the Pages URL and base path automatically, so it works for both `<user>.github.io` and project repos.

## Layout

```
content/                 your content (local adapter source)
src/lib/content/         schemas, ContentRepository, local adapter, markdown pipeline
src/app/                 routes: /, /work, /work/[slug], /blog, /blog/[slug], /about, /now, /uses, /contact, rss.xml, sitemap.xml
src/components/          header/footer, theme toggle, cards, TOC, prose
docs/ARCHITECTURE.md     the full plan
```
