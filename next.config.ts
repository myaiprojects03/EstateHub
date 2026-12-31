import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Lets a verification build run beside a dev server without sharing its cache folder.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    // Dev-only "instant navigation" checks. Almost every page here depends on who is
    // signed in, so they cannot be instant; only validate segments that opt in.
    instantInsights: { validationLevel: "manual-warning" },
  },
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
