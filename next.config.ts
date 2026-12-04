import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Keep PDF tooling out of the bundler — it is only used by the certificate route.
  serverExternalPackages: ["pdf-lib", "@pdf-lib/fontkit"],
  // The PDF route reads Inter font files from disk at runtime.
  outputFileTracingIncludes: { "/api/certificates/[id]/pdf": ["./node_modules/@fontsource/inter/files/*.woff"] },
  experimental: {
    optimizePackageImports: ["lucide-react"],
  },
};

export default nextConfig;
