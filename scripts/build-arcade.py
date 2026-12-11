#!/usr/bin/env python3
"""Copies Bite Arcade's live site (https://bite-arcade.com, MIT, source: projects/bite-arcade) into arcade/,
with its branding, its partner ID and its links to other sites taken out. The games are Playgama's (and a few
other publishers'), loaded in a frame exactly as Bite Arcade loads them.

    scripts/build-arcade.py [mirror-dir]     (default: download the site into a temporary folder first)

Taken out: the name, logo, favicons, slogan, "More Sites" links (Hearth Veil Press, Tiny-Arcade, PrivacyPDF,
Niche AI Tool, AI Face Score, Patreon, X, Facebook), "Published by …" line, company pages, social/SEO metadata,
the Playgama partner ID (?clid=…) on every game, and the guides (Bite Arcade's own articles).
Kept: every page's layout and scripts, games, categories, thumbnails, and js/ads.js (its pop-up filter)."""
import concurrent.futures as cf, os, re, shutil, subprocess, sys, tempfile, urllib.parse
from PIL import Image

SITE = "https://bite-arcade.com"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "arcade")
PREFIX = "/Unitex/arcade"


def mirror(dst):
    def path_for(u):
        p = urllib.parse.urlparse(u).path
        if p.endswith("/") or p == "": p += "index.html"
        elif "." not in os.path.basename(p): p += ".html"
        return dst + p
    def get(u):
        f = path_for(u)
        if os.path.exists(f): return f
        os.makedirs(os.path.dirname(f), exist_ok=True)
        return f if subprocess.run(["curl", "-sS", "-m", "40", "-f", "-o", f, u]).returncode == 0 else None
    urls = []
    for sm in ("main", "categories", "games"):
        xml = subprocess.run(["curl", "-sS", "-m", "40", f"{SITE}/sitemap-{sm}.xml"], capture_output=True, text=True).stdout
        urls += re.findall(r"<loc>([^<]+)", xml)
    pages = [u for u in urls if re.search(r"bite-arcade\.com/(play/|category/|$)", u)]
    seen, todo, assets = set(pages), list(pages), set()
    while todo:
        with cf.ThreadPoolExecutor(12) as ex: done = list(ex.map(get, todo))
        todo = []
        for f in filter(None, done):
            s = open(f, errors="ignore").read()
            for m in re.findall(r'(?:href|src)="(/[^"#]*)"', s) + re.findall(r"url\('(/[^')]*)'\)", s):
                if m.startswith("//"): continue
                u = SITE + m.split("?")[0]
                if re.search(r"\.(css|js|webp|png|jpg|svg)$", u): assets.add(u)
                elif re.match(r"/(category|play)/", m) and u not in seen: seen.add(u); todo.append(u)
    with cf.ThreadPoolExecutor(12) as ex: list(ex.map(get, sorted(assets)))


def clean(s):
    # Head: favicons, canonical/social/SEO metadata and structured data name the site; out.
    s = re.sub(r'\s*<link rel="(?:icon|apple-touch-icon|canonical)"[^>]*>', "", s)
    s = re.sub(r'\s*<link rel="preload" href="/assets/[^"]*"[^>]*>', "", s)
    s = re.sub(r'\s*<meta (?:property="og:|name="twitter:)[^>]*>', "", s)
    s = re.sub(r'\s*<script type="application/ld\+json">.*?</script>', "", s, flags=re.S)
    # Header: logo, slogan and the "More Sites" links.
    s = re.sub(r'\s*<a href="/" class="logo">.*?</a>', "", s, flags=re.S)
    s = re.sub(r'\s*<p class="slogan">.*?</p>', "", s, flags=re.S)
    s = re.sub(r'\s*<div class="header-more-sites">.*?</div>', "", s, flags=re.S)
    s = re.sub(r'\s*<div class="cross-site-banner[^"]*">.*?</div>', "", s, flags=re.S)
    s = re.sub(r'\s*<div class="loading-branding">.*?</div>', "", s, flags=re.S)
    # Guides are Bite Arcade's own articles (not copied).
    s = re.sub(r'<a href="/guides/[^"]*">[^<]*</a>', "", s)
    # With the logo gone the header's top row is empty on wide screens (narrow ones keep its menu button).
    s = s.replace("</head>", "<style>@media(min-width:768px){.site-header .header-inner{display:none}}</style>\n</head>", 1)
    # Unitex's bridge: inside Unitex the games take Unitex's background, so they feel like one page.
    s = s.replace("<head>", '<head>\n<script src="/Unitex/bridge.js?v=114"></script>', 1)
    # Footer: the site's description, company pages and copyright line.
    s = re.sub(r'\s*<div class="footer-col">\s*<h4>BiteArcade</h4>.*?</div>', "", s, flags=re.S)
    s = re.sub(r'\s*<div class="footer-col">\s*<h4>Company</h4>.*?</div>', "", s, flags=re.S)
    s = re.sub(r"<p>&copy; \d+ BiteArcade\. ", "<p>", s)
    # Games: no partner ID.
    s = re.sub(r"([?&])clid=[^\"'&]*&?", r"\1", s).replace("?\"", "\"")
    s = re.sub(r'(data-src="[^"]*?)[?&]"', r'\1"', s)
    # Pictures: the small thumbnails everywhere (the 1200px covers are only a hidden background).
    s = re.sub(r"/images/(?!thumbs/)([^\"')?]+\.webp)", r"/images/thumbs/\1", s)
    # Anything left that names the site.
    s = re.sub(r"\bon (?:BiteArcade|Bite Arcade)\b", "here", s)
    s = re.sub(r"\b(?:BiteArcade|Bite Arcade)\b", "Unitex", s)
    s = s.replace("https://bite-arcade.com", "")
    # Served under /Unitex/arcade.
    s = re.sub(r'((?:href|src)=")/(?!/|Unitex/)', rf"\1{PREFIX}/", s)
    s = re.sub(r"url\('/(?!/)", f"url('{PREFIX}/", s)
    s = s.replace("location.href='/", f"location.href='{PREFIX}/")
    return s


def build(src):
    if os.path.exists(OUT): shutil.rmtree(OUT)
    for d, _, files in os.walk(src):
        rel = os.path.relpath(d, src)
        if rel.split(os.sep)[0] in ("assets", "guides"): continue
        if rel.startswith("category" + os.sep): continue  # old page-2… lists the site no longer links to
        for f in files:
            a = os.path.join(d, f); b = os.path.join(OUT, rel, f)
            if f.endswith(".xml") or re.match(r"(about|privacy|terms|dmca)\.html$", f): continue
            if rel == "images" and f.endswith(".webp"):  # big covers: only as a thumbnail when one is missing
                t = os.path.join(src, "images", "thumbs", f)
                if os.path.exists(t): continue
                os.makedirs(os.path.join(OUT, "images", "thumbs"), exist_ok=True)
                im = Image.open(a); im.thumbnail((400, 400)); im.save(os.path.join(OUT, "images", "thumbs", f), "WEBP", quality=80)
                continue
            os.makedirs(os.path.dirname(b), exist_ok=True)
            if f.endswith(".html"): open(b, "w").write(clean(open(a, errors="ignore").read()))
            elif f == "ads.js": open(b, "w").write(open(a).read().replace("BiteArcade Ad Management Script v2", "Ad management script (pop-up filter)"))
            else: shutil.copy(a, b)


if __name__ == "__main__":
    src = sys.argv[1] if len(sys.argv) > 1 else None
    if not src:
        src = tempfile.mkdtemp(prefix="bite-arcade-"); mirror(src)
    build(src)
    for f in ("LICENSE", "NOTICE"):  # MIT: the licence goes with the copy (not shown on any page)
        shutil.copy(os.path.join(ROOT, "projects", "bite-arcade", f), OUT)
    print("built", OUT)
