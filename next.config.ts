import type { NextConfig } from "next";

// GitHub Pages serves project sites from /<repo>. The deploy workflow passes
// the path in; locally it is empty, so the site runs from /.
const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

const nextConfig: NextConfig = {
  output: "export",
  // Every route becomes folder/index.html, which GitHub Pages serves without rewrites.
  trailingSlash: true,
  basePath,
  // GitHub Pages has no image optimizer.
  images: { unoptimized: true },
  // Cache Components and Partial Prefetching are not supported with static export.
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
