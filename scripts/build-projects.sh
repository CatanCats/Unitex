#!/usr/bin/env bash
# Builds the front ends copied into projects/ and puts each one where GitHub Pages serves it.
#   projects/materialious  ->  youtube/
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

names=("$@"); [ ${#names[@]} -eq 0 ] && names=(materialious)
for n in "${names[@]}"; do echo "== $n"; "build_$n"; done
