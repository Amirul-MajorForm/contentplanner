import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  experimental: {
    // MajorSignal exports for the social analysis are sent through a server action.
    serverActions: { bodySizeLimit: "8mb" },
  },
};

export default nextConfig;
