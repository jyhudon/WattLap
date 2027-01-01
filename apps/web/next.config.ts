import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@wattlap/core"],
  // The round Next.js button of the development server covers the bottom left of the screen
  devIndicators: false,
};

export default nextConfig;
