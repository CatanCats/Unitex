#!/bin/sh
# Rebuilds Unitex Helper's downloads after a change in extension/:
#  - unitex-helper.zip, every file at the zip's top level (no folder inside);
#  - extension/files.json, each file and its hash: version.js saves the helper into a folder with it, and later only what changed.
set -e
cd "$(dirname "$0")/.."
rm -f unitex-helper.zip extension/files.json
(cd extension && find . -type f ! -name '.*' | sed 's|^\./||' | LC_ALL=C sort > /tmp/unitex-helper-files.txt)
python3 - <<'PY'
import json, hashlib
files = [l.strip() for l in open("/tmp/unitex-helper-files.txt") if l.strip()]
json.dump({f: hashlib.sha256(open("extension/" + f, "rb").read()).hexdigest()[:16] for f in files}, open("extension/files.json", "w"), indent=0)
PY
(cd extension && zip -qr ../unitex-helper.zip . -x '.*' -x 'files.json')
echo "unitex-helper.zip and extension/files.json rebuilt ($(wc -l < /tmp/unitex-helper-files.txt) files)"
