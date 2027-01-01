import type { NextConfig } from "next";

// Sent with every response. A full script-src policy is left out on purpose: it needs a fresh
// nonce on every request, which would stop the public pages from being prerendered.
// The directives below still block framing, plugins, injected <base> tags and form posts to
// other sites.
const SECURITY_HEADERS = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), payment=(), usb=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  {
    key: "Content-Security-Policy",
    value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'",
  },
];

const nextConfig: NextConfig = {
  // Lets a verification build run beside a dev server without sharing its cache folder.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // Do not announce the framework in a response header.
  poweredByHeader: false,
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    // Dev-only "instant navigation" checks. Almost every page here depends on who is
    // signed in, so they cannot be instant; only validate segments that opt in.
    instantInsights: { validationLevel: "manual-warning" },
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: SECURITY_HEADERS,
      },
    ];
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
