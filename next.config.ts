// @Author: Jonathan Serna
// @Date:   2026-11-23 20:50:15
// @Last Modified by:   Jonathan Serna
// @Last Modified time: 2026-11-30 23:34:00

/**
 * Next.js configuration for Frank and Bang.
 */

import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
