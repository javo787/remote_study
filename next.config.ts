import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Self-contained server bundle for the Docker image (ignored on Vercel).
  output: "standalone",
  // Keep native/heavy server libraries out of the bundler.
  serverExternalPackages: ["pdf-lib", "@pdf-lib/fontkit", "mongodb", "ioredis", "firebase-admin"],
  // The PDF route reads Inter font files from disk at runtime.
  outputFileTracingIncludes: { "/api/certificates/[id]/pdf": ["./node_modules/@fontsource/inter/files/*.woff"] },
  images: {
    // Cloudinary (course covers, avatars) and YouTube thumbnails.
    remotePatterns: [
      { protocol: "https", hostname: "res.cloudinary.com" },
      { protocol: "https", hostname: "i.ytimg.com" },
    ],
    formats: ["image/avif", "image/webp"],
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
  experimental: {
    optimizePackageImports: ["lucide-react"],
  },
};

export default nextConfig;
