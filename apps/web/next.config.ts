import { withRelatedProject } from "@vercel/related-projects";
import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import path from "node:path";

// Next.js only reads .env files from apps/web. Also read the repo's root .env, the one file every
// app and package shares (docs/environment.md). Values already set (apps/web/.env, the shell,
// Vercel) win. There's no root .env on Vercel.
try {
  process.loadEnvFile(path.join(process.cwd(), "../../.env"));
} catch {
  // No root .env.
}

// On Vercel, point each web deployment at the formfuel-api deployment of the same Git branch
// (production at production), through `relatedProjects` in vercel.json. Locally, and wherever the
// API project isn't related, keep NEXT_PUBLIC_API_URL. Set before the build inlines it.
process.env.NEXT_PUBLIC_API_URL = withRelatedProject({
  projectName: "formfuel-api",
  defaultHost: process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000",
});

const nextConfig: NextConfig = {
  transpilePackages: ["@formfuel/shared", "@formfuel/api"],
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

// Loads the request config from i18n/request.ts.
const withNextIntl = createNextIntlPlugin();

export default withNextIntl(nextConfig);
