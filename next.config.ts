// @Author: Jonathan Serna
// @Date:   2026-11-23 20:50:15
// @Last Modified by:   Jonathan Serna
// @Last Modified time: 2026-11-30 23:51:00

/**
 * Next.js configuration for Frank and Bang.
 */

import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  ...(process.env.DOCKER_BUILD === "1" ? { output: "standalone" as const } : {}),
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
