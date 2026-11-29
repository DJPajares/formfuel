import type { NextConfig } from "next";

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

export default nextConfig;
