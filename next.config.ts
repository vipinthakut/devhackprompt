import type { NextConfig } from "next";
import { GLOBAL_SECURITY_HEADERS } from "./src/lib/securityHeaders";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  productionBrowserSourceMaps: false,
  images: {
    unoptimized: true,
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: GLOBAL_SECURITY_HEADERS.map((h) => ({ ...h })),
      },
      {
        // Enforce strict sandbox CSP on user-uploaded evidence files (overrides global page CSP)
        source: "/api/uploads/(.*)",
        headers: [
          {
            key: "Content-Security-Policy",
            value: "default-src 'none'; sandbox",
          },
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            key: "Cross-Origin-Resource-Policy",
            value: "same-origin",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
