#!/usr/bin/env python3
"""Copies Bite Arcade's live site (https://bite-arcade.com, MIT, source: projects/bite-arcade) into arcade/,
with its branding, its partner ID and its links to other sites taken out, and makes three empty layouts of its
pages (layouts()): index.html (the rows), category.html (a category or a search) and play.html (one game). The games
aren't a fixed list: arcade/js/live.js (Unitex's own, kept) reads them live from many game sites. The start above
them (headline, categories, search, tiles, sidebar) is Unitex's own, like every area's (START.games in startpage.js).

    scripts/build-arcade.py [mirror-dir]     (default: download the site into a temporary folder first)

Taken out: the name, logo, favicons, slogan, "More Sites" links (Hearth Veil Press, Tiny-Arcade, PrivacyPDF,
Niche AI Tool, AI Face Score, Patreon, X, Facebook), "Published by …" line, company pages, social/SEO metadata,
the Playgama partner ID (?clid=…) on every game, and the guides (Bite Arcade's own articles).
Kept: the pages' layout, styles and scripts, and js/ads.js (its pop-up filter)."""
import concurrent.futures as cf, os, re, shutil, subprocess, sys, tempfile, urllib.parse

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
    s = s.replace("<head>", '<head>\n<script src="/Unitex/bridge.js?v=148"></script>', 1)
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


def cut(s, start, end, n=1):
    """s without the first part from start up to and including end."""
    i = s.index(start); return s[:i] + s[s.index(end, i) + len(end):]


def layouts(home, game):
    """The three pages, from the cleaned home page and one cleaned game page."""
    # (buttons where Bite Arcade had links; the game site's name under each title.)
    css = "<style>.sort-btn{font-family:inherit;cursor:pointer}.sort-btn.active{color:#fff!important}.game-card__title{padding:0!important;margin:10px 12px 2px!important;text-align:left}.game-card__category{padding:0 12px 10px!important}</style>\\n"
    live = css + '<script src="/Unitex/arcade/js/live.js?v=1"></script>\n</head>'
    def common(s):
        s = cut(s, '<header class="site-header">', "</header>")                       # its categories are in Unitex's start
        s = re.sub(r"<script>\s*\(function\(\)\{var t=document\.getElementById\('navToggle'\).*?</script>", "", s, flags=re.S)
        s = cut(s, '<footer class="site-footer">', "</footer>")
        s = re.sub(r"<script>\s*</script>\n?", "", s)
        s = re.sub(r"<title>.*?</title>", "<title>Games</title>", s, flags=re.S); s = re.sub(r'\s*<meta name="description"[^>]*>', "", s)
        return s.replace("</head>", live, 1)
    h = common(home)
    h = cut(h, '<section class="hero">', "</section>")
    h = cut(h, '<section class="category-section">', "</section>")                     # Featured Games: the area tiles are there instead
    h = cut(h, '<section class="seo-text">', "</section>")
    def row(m):
        c = re.search(r'category/([a-z0-9-]+)"', m.group(0)).group(1)
        r = re.sub(r'<a href="[^"]*" class="see-all">.*?</a>', f'<a href="/Unitex/arcade/category.html?c={c}" class="see-all">See All →</a>', m.group(0), flags=re.S)
        return re.sub(r'<div class="game-grid">.*</div>', f'<div class="game-grid" data-cat="{c}"></div>', r, flags=re.S)
    h = re.sub(r'<section class="category-section">.*?</section>', row, h, flags=re.S)
    index = h.replace("<body", '<body data-live="home"', 1)
    i, j = h.index("<main"), h.index("</main>")
    category = h[:i] + """<main>
  <div class="category-header"><h1 id="cat-title">Games</h1></div>
  <div class="sort-bar" id="live-sites"></div>
  <section class="game-grid-section"><div class="game-grid" id="live-grid"></div></section>
  <p style="text-align:center;margin:24px 0"><button type="button" class="sort-btn" id="live-more">Show more games</button></p>
""" + h[j:]
    category = category.replace("<body", '<body data-live="browse"', 1)
    g = common(game)
    i, j = g.index("<main"), g.index("</main>")
    controls = re.search(r'<div class="game-controls-bar">.*?</div>\s*\n\s*</div>', g, re.S).group(0)
    controls = re.sub(r"toggleFavorite\('[^']*', '[^']*'\)", "toggleFavorite(window.gameSlug, window.gameTitle)", controls)
    loading = re.search(r'<div id="gameLoadingOverlay".*?<div class="loading-progress">.*?</div></div>\s*</div>', g, re.S).group(0)
    main = f"""<main class="game-page">
  <nav class="breadcrumbs" aria-label="Breadcrumb"><a href="/Unitex/arcade/">Games</a> <span class="sep">›</span> <span id="game-source"></span> <span class="sep">›</span> <span aria-current="page" data-game="title"></span></nav>
  <div class="game-play-area">
    <div class="game-main-col">
      <div class="game-player-wrap">
        <div class="game-player" id="gamePlayer">
          <div class="game-cover" id="gameCover" style="display:none"></div>
          <iframe id="gameIframe" sandbox="allow-scripts allow-same-origin allow-forms allow-pointer-lock" allowfullscreen allow="autoplay; fullscreen; gamepad" class="game-iframe" style="display:none"></iframe>
          {loading}
        </div>
        {controls}
      </div>
      <section class="game-description">
        <h2>About <span data-game="title"></span></h2>
        <div class="gameplay-section" id="game-about"><h3>Gameplay</h3><p></p></div>
        <div class="controls-section" id="game-how"><h3>Controls</h3><p></p></div>
      </section>
    </div>
    <aside class="game-sidebar"><div class="sidebar-tags"><h3>Tags</h3><div class="tag-cloud" id="game-tags"></div></div></aside>
  </div>
  <section class="related-games"><h2>More Games Like This</h2><div class="game-grid" id="live-grid"></div></section>
"""
    g = g[:i] + main + g[j:]
    # As tall as fits your window: in Unitex this page is as tall as what it holds, so its own height says nothing.
    g = g.replace("var vh = window.innerHeight;", "var vh = window.innerHeight; try { vh = parent.innerHeight; } catch (e) {}")
    g = re.sub(r"favs\.find\(function\(f\) \{ return f\.slug === '[^']*'; \}\)", "favs.find(function(f) { return f.slug === new URLSearchParams(location.search).get('u'); })", g)
    # (live.js sets the game's address first.)
    play = g.replace("<body", '<body data-live="play"', 1)
    return {"index.html": index, "category.html": category, "play.html": play}


def build(src):
    read = lambda f: clean(open(os.path.join(src, f), errors="ignore").read())
    games = sorted(f for f in os.listdir(os.path.join(src, "play")) if f.endswith(".html") and os.path.getsize(os.path.join(src, "play", f)))
    write(layouts(read("index.html"), read("play/" + games[0])), src)


def write(pages, src):
    for name, s in pages.items(): open(os.path.join(OUT, name), "w").write(s)
    os.makedirs(os.path.join(OUT, "css"), exist_ok=True)
    for f in os.listdir(os.path.join(src, "css")):
        a, b = os.path.join(src, "css", f), os.path.join(OUT, "css", f)
        if os.path.abspath(a) != os.path.abspath(b): shutil.copy(a, b)
    ads = open(os.path.join(src, "js", "ads.js")).read().replace("BiteArcade Ad Management Script v2", "Ad management script (pop-up filter)")
    open(os.path.join(OUT, "js", "ads.js"), "w").write(ads)


if __name__ == "__main__":
    src = sys.argv[1] if len(sys.argv) > 1 else None
    if not src:
        src = tempfile.mkdtemp(prefix="bite-arcade-"); mirror(src)
    build(src)
    for f in ("LICENSE", "NOTICE"):  # MIT: the licence goes with the copy (not shown on any page)
        shutil.copy(os.path.join(ROOT, "projects", "bite-arcade", f), OUT)
    print("built", OUT)
