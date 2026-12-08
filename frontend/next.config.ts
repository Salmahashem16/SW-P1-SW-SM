import type { NextConfig } from "next";

/**
 * The browser only ever talks to this Next.js app. Every /api/* request is
 * forwarded to the NestJS backend, so the httpOnly login cookies (ACC-19)
 * are first-party and no CORS setup is needed.
 */
const BACKEND_URL = process.env.BACKEND_URL ?? "http://localhost:4000";

const nextConfig: NextConfig = {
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
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: `${BACKEND_URL}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;
