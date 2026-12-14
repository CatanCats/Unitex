#!/bin/sh
# Rebuilds Unitex Helper's downloads after a change in extension/:
#  - unitex-helper.zip, every file at the zip's top level (no folder inside);
#  - extension/files.json, the list install.html uses to save the helper straight into a folder (not zipped).
set -e
cd "$(dirname "$0")/.."
rm -f unitex-helper.zip extension/files.json
(cd extension && find . -type f ! -name '.*' | sed 's|^\./||' | LC_ALL=C sort > /tmp/unitex-helper-files.txt)
python3 - <<'PY'
import json
files = [l.strip() for l in open("/tmp/unitex-helper-files.txt") if l.strip()]
json.dump(files, open("extension/files.json", "w"), indent=0)
PY
(cd extension && zip -qr ../unitex-helper.zip . -x '.*' -x 'files.json')
echo "unitex-helper.zip and extension/files.json rebuilt ($(wc -l < /tmp/unitex-helper-files.txt) files)"
