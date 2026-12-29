#!/bin/sh
# Puts the site together for the app (app/): dist-app/site.zip (all of Unitex, no build sources) with its number and
# hash in dist-app/site.json, and the copies the desktop and Android apps carry.
# Usage: scripts/build-app.sh [number]   (default: how many commits there are)
set -e
cd "$(dirname "$0")/.."
N=${1:-$(git rev-list --count HEAD)}
OUT=dist-app; rm -rf $OUT app/electron/site app/android/src/main/assets; mkdir -p $OUT/site app/android/src/main/assets
git ls-files -z -- . ':!projects' ':!scripts' ':!app' ':!unitex-helper.zip' ':!.github' ':!.gitignore' ':!*.md' | tar --null -T - -cf - | tar -C $OUT/site -xf -
mkdir $OUT/site/app && cp app/relay.html $OUT/site/app/
printf '{"n":%s}\n' "$N" > $OUT/site/site.json
(cd $OUT/site && zip -qr -9 ../site.zip .)
printf '{"n":%s,"sha256":"%s"}\n' "$N" "$( (sha256sum $OUT/site.zip 2>/dev/null || shasum -a 256 $OUT/site.zip) | cut -d' ' -f1)" > $OUT/site.json
cp -R $OUT/site app/electron/site
cp $OUT/site.zip app/android/src/main/assets/site.zip; zip -qd app/android/src/main/assets/site.zip 'extension/*'
cp -R extension app/android/src/main/assets/extension
cat $OUT/site.json
