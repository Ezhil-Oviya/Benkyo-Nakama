import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  serverExternalPackages: ["kuromoji", "pdf-parse", "mammoth"],
  outputFileTracingIncludes: {
    "/api/japanese/analyze": ["./node_modules/kuromoji/dict/*"],
    "/api/conversations/[id]/message": ["./node_modules/kuromoji/dict/*"],
    "/api/interviews": ["./node_modules/kuromoji/dict/*"],
    "/api/interviews/[id]/turn": ["./node_modules/kuromoji/dict/*"],
    "/api/reading/generate": ["./node_modules/kuromoji/dict/*"],
  },
  images: {
    unoptimized: true,
  },
  headers: async () => [
    {
      source: "/sw.js",
      headers: [
        { key: "Content-Type", value: "application/javascript; charset=utf-8" },
        { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
        { key: "Service-Worker-Allowed", value: "/" },
      ],
    },
    {
      source: "/(.*)",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      ],
    },
  ],
};

export default nextConfig;
