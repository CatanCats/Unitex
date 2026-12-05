#!/usr/bin/env bash
# Builds the front ends copied into projects/ and puts each one where GitHub Pages serves it.
#   projects/materialious  ->  youtube/
#   projects/daffodil      ->  shop/    (its demo shop, "unitex" configuration: Unitex's product finder as backend)
#   projects/nextchat      ->  ai/      (its own static export, `yarn export`)
# Each built index.html gets <script src="/Unitex/bridge.js"> first, which makes Unitex Helper the
# project's server. Run from anywhere: scripts/build-projects.sh [name ...]  (no names = all).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BRIDGE='<script src="/Unitex/bridge.js?v=99"></script>'

inject_bridge() { # $1 = built index.html
  grep -q '/Unitex/bridge.js?v=' "$1" || sed -i "0,/<head>/s||<head>\n\t\t$BRIDGE|" "$1"
}
publish() { # $1 = build dir, $2 = served folder
  rm -rf "${ROOT:?}/$2"
  cp -r "$1" "$ROOT/$2"
  inject_bridge "$ROOT/$2/index.html"
}

build_materialious() {
  cd "$ROOT/projects/materialious/materialious"
  npm ci --no-audit --no-fund --engine-strict=false
  # Materialious's own settings: its "YouTube" backend (YouTube.js in the page, through Unitex Helper).
  BASE_PATH=/Unitex/youtube PUBLIC_DEFAULT_SETTINGS='{"backendInUse":"yt"}' npm run build
  publish build youtube
}

build_nextchat() {
  cd "$ROOT/projects/nextchat"
  # Its lock file points some packages at mirrors (npmmirror, huaweicloud); install the same versions from npm.
  cp yarn.lock /tmp/nextchat-yarn.lock
  sed -i 's|https://registry.npmmirror.com/|https://registry.npmjs.org/|g; s|https://mirrors.huaweicloud.com/repository/npm/|https://registry.npmjs.org/|g' yarn.lock
  yarn install --frozen-lockfile --ignore-engines || true
  cp /tmp/nextchat-yarn.lock yarn.lock
  BASE_PATH=/Unitex/ai yarn export
  rm -rf "${ROOT:?}/ai"; cp -r out "$ROOT/ai"
  # A few addresses in NextChat are written from the site root; give them the /Unitex/ai prefix.
  grep -rlE '"/(masks\.json|audio-processor\.js|serviceWorkerRegister\.js|serviceWorker\.js|site\.webmanifest)"' "$ROOT/ai" |
    xargs -r sed -i -E 's#"/(masks\.json|audio-processor\.js|serviceWorkerRegister\.js|serviceWorker\.js|site\.webmanifest)"#"/Unitex/ai/\1"#g'
  sed -i "s#register('/serviceWorker.js')#register('/Unitex/ai/serviceWorker.js')#" "$ROOT/ai/serviceWorkerRegister.js"
}

build_daffodil() {
  cd "$ROOT/projects/daffodil"
  cp package-lock.json /tmp/daffodil-lock.json
  npm install --no-audit --no-fund --engine-strict=false --ignore-scripts
  cp /tmp/daffodil-lock.json package-lock.json
  NX_DAEMON=false npx nx run demo:build:unitex
  rm -rf "${ROOT:?}/shop"; cp -r dist/apps/demo/browser "$ROOT/shop"
}

names=("$@"); [ ${#names[@]} -eq 0 ] && names=(materialious nextchat daffodil)
for n in "${names[@]}"; do echo "== $n"; "build_$n"; done
