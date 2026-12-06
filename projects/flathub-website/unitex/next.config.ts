// Unitex: Flathub's front end as plain files (no Next.js server), served at /Unitex/appstore.
// Its API is answered in the browser (src/unitex/flathub-api.ts) from Unitex's app search.
import createNextIntlPlugin from "next-intl/plugin"
import { NextConfig } from "next"

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts")

const nextConfig: NextConfig = {
  output: "export",
  basePath: "/Unitex/appstore",
  trailingSlash: true,
  images: { unoptimized: true },
  experimental: { scrollRestoration: true, globalNotFound: true },
  turbopack: { resolveAlias: { "next-intl/server": { browser: "./src/unitex/intl-browser.ts" } } },
  env: { NEXT_PUBLIC_API_BASE_URI: "https://unitex.local/api/v2", NEXT_PUBLIC_SITE_BASE_URI: "https://catancats.github.io/Unitex/appstore" },
}

export default withNextIntl(nextConfig)
