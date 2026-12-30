#!/bin/sh
# Rebuilds Unitex Helper's downloads after a change in extension/:
#  - unitex-helper.zip, every file at the zip's top level (no folder inside);
#  - extension/files.json, each file and its hash: version.js saves the helper into a folder with it, and later only what changed.
set -e
cd "$(dirname "$0")/.."
rm -f unitex-helper.zip extension/files.json
# Beatbump's build puts two one-line text helpers (btoa/atob) in a 95-byte file of their own, which Microsoft Defender
# took for a trojan. They go into the files that use them instead: same code, one file fewer.
python3 - <<'PY'
import glob, os, re
for small in glob.glob("extension/bb_app/immutable/chunks/buffer.*.js"):
    code = open(small).read().strip(); m = re.fullmatch(r"class (\w+)(\{.*\})export\{\1 as I\};", code)
    if not m: raise SystemExit(small + " isn't what it used to be: look at it before shipping it")
    name = re.escape(os.path.basename(small))
    for f in glob.glob("extension/bb_app/**/*.js", recursive=True):
        s = open(f).read()
        t = re.sub(r'import\{I as (\w+)\}from"[^"]*' + name + '";', lambda x: "const " + x[1] + "=class" + m[2] + ";", s)
        t = re.sub(r',"[^"]*' + name + '"', "", t)
        if name.replace("\\", "") in t: raise SystemExit(f + " still needs " + small)
        if t != s: open(f, "w").write(t)
    os.remove(small)
PY
(cd extension && find . -type f ! -name '.*' | sed 's|^\./||' | LC_ALL=C sort > /tmp/unitex-helper-files.txt)
python3 - <<'PY'
import json, hashlib
files = [l.strip() for l in open("/tmp/unitex-helper-files.txt") if l.strip()]
json.dump({f: hashlib.sha256(open("extension/" + f, "rb").read()).hexdigest()[:16] for f in files}, open("extension/files.json", "w"), indent=0)
PY
(cd extension && zip -qr ../unitex-helper.zip . -x '.*' -x 'files.json')
echo "unitex-helper.zip and extension/files.json rebuilt ($(wc -l < /tmp/unitex-helper-files.txt) files)"
