import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  typedRoutes: false,
  output: "standalone",
  allowedDevOrigins: ["*.vercel.run", "*.vercel.app", "localhost", "127.0.0.1"],
};

export default nextConfig;
