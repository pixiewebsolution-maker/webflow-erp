import path from "node:path";
import type { NextConfig } from "next";

// Where the Next.js server reaches the API. Same machine in dev and on the droplet.
const API_INTERNAL_URL = process.env.API_INTERNAL_URL ?? "http://localhost:4000";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  turbopack: {
    // The monorepo root (where pnpm-lock.yaml and the shared packages live). Set explicitly so a
    // separate git repository inside apps/web can't make Next.js treat apps/web as the root.
    root: path.join(import.meta.dirname, "../.."),
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  // The browser calls /api/* on the app's own domain, so the session cookie is first-party
  // and no CORS is needed. Next.js forwards these requests to the API.
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${API_INTERNAL_URL}/:path*` }];
  },
};

export default nextConfig;
