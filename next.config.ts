import { readdirSync } from "node:fs";
import type { NextConfig } from "next";

// De laatste versie = het nieuwste dagbestand in docs/changelog (2026-12-09.md → 2026.12.09).
// Bij de build bepaald, zodat de zijbalk geen bestanden hoeft te lezen.
const laatsteVersie =
  readdirSync("docs/changelog")
    .filter((n) => /^\d{4}-\d{2}-\d{2}\.md$/.test(n))
    .sort()
    .pop()
    ?.slice(0, 10)
    .replace(/-/g, ".") ?? "";

const nextConfig: NextConfig = {
  env: { NEXT_PUBLIC_APP_VERSION: laatsteVersie },
  // De pagina Wijzigingen leest docs/changelog/*.md tijdens het renderen.
  outputFileTracingIncludes: {
    '/wijzigingen': ['./docs/changelog/**/*.md'],
  },
};

export default nextConfig;
