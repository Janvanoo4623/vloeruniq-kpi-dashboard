import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // De pagina Wijzigingen leest docs/changelog/*.md tijdens het renderen.
  outputFileTracingIncludes: {
    '/wijzigingen': ['./docs/changelog/**/*.md'],
  },
};

export default nextConfig;
