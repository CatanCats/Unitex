#!/usr/bin/env bash
# Builds Flathub's front end (projects/flathub-website/frontend, Apache-2.0) as plain files into appstore/.
# The copy keeps the pages for browsing apps (home, search, app pages, categories, collections); account,
# payment, admin and developer pages need Flathub's server and are left out. projects/flathub-website/unitex
# holds Unitex's additions, laid over the copy: the build config, the API answered in the browser, and the
# pages that loaded their data on the server, now loading it in the browser.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SRC="$ROOT/projects/flathub-website/frontend"
OVER="$ROOT/projects/flathub-website/unitex"
B="$ROOT/projects/flathub-website/build"
rm -rf "$B"; mkdir -p "$B"
(cd "$SRC" && tar --exclude=node_modules --exclude=.next --exclude=out -cf - .) | (cd "$B" && tar -xf -)
(cd "$B" && pnpm install --frozen-lockfile --prefer-offline --ignore-scripts >/dev/null)
cd "$B"
L='app/[locale]'
rm -rf "$L/(protected)" "$L/builds" "$L/badges" "$L/login" "$L/statistics" "$L/consultants" "$L/feeds" "$L/terms-and-conditions" \
  "$L/privacy-policy" "$L/unauthorized" "$L/languages" "$L/year-in-review" "$L/app-translations" "$L/setup" "$L/500" "$L/about" \
  "$L/apps/manage" "$L/apps/new" "$L/apps/purchase" "$L/apps/[appId]/bannerpreview" "$L/apps/[appId]/translate" "$L/apps/[appId]/install" \
  "$L/apps/[appId]/purchase" app/api app/sitemap app/sitemap.xml app/sitemap-utils.ts app/robots.ts proxy.ts \
  instrumentation.ts instrumentation-client.ts sentry.*.config.ts cache-handler.mjs
find app src -name "*.test.ts" -o -name "*.test.tsx" -o -name "*.stories.tsx" | xargs rm -f
cp -r "$OVER/." "$B/"
echo 'import "src/unitex/flathub-api"' >> src/utils/axios-config.ts
# Pages that load their data on Flathub's server: page.tsx becomes page-upstream.tsx (unchanged) and a new page.tsx
# runs it in the browser (src/unitex/run-page.tsx). Addresses with an app ID, tag or developer are made once with
# "_"; 404.html opens that page for the real address (and run-page reads the real values from it).
python3 - <<'PY'
import os, json
L = "app/[locale]"
cats = ["audiovideo", "development", "education", "game", "graphics", "network", "office", "science", "system", "utility"]
pages = ["1"]  # other pages open through 404.html
routes = {
  "(home)": None,
  "apps/[appId]": [{"appId": "_"}],
  "apps/category/[category]/[page]": [{"category": c, "page": p} for c in cats for p in pages],
  "apps/category/[category]/subcategories/[subcategory]/[page]": [{"category": "_", "subcategory": "_", "page": "1"}],
  "apps/collection/tag/[tag]/[page]": [{"tag": "_", "page": "1"}],
  "apps/collection/developer/[developer]/[page]": [{"developer": "_", "page": "1"}],
  "apps/search": None,
}
for c in ["popular", "trending", "recently-added", "recently-updated", "verified", "mobile"]:
  routes[f"apps/collection/{c}/[page]"] = [{"page": p} for p in pages]
for r, params in routes.items():
  d = os.path.join(L, r)
  os.rename(os.path.join(d, "page.tsx"), os.path.join(d, "page-upstream.tsx"))
  pattern = "" if r == "(home)" else r
  open(os.path.join(d, "page-client.tsx"), "w").write(
    '"use client"\nimport Upstream from "./page-upstream"\nimport RunPage from "src/unitex/run-page"\n'
    f'export default function Client() {{ return <RunPage page={{Upstream}} pattern={json.dumps(pattern)} /> }}\n')
  gsp = f"export function generateStaticParams() {{ return {json.dumps(params)} }}\n" if params else ""
  open(os.path.join(d, "page.tsx"), "w").write(f'import Client from "./page-client"\n{gsp}export default function Page() {{ return <Client /> }}\n')
PY
NEXT_TELEMETRY_DISABLED=1 NEXT_STATIC_LOCALES=en npx next build
rm -rf out/assets/fonts out/mockServiceWorker.js  # fonts for Flathub's share pictures (made on its server)
BRIDGE='<script src="/Unitex/bridge.js?v=113"></script>'
find out -name "*.html" -exec sed -i "0,/<head>/s##<head>$BRIDGE#" {} +
rm -rf "$ROOT/appstore"; cp -r out "$ROOT/appstore"
echo "built $ROOT/appstore"
