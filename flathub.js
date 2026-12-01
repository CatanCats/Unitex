// Port of the Flathub website front end (github.com/flathub-infra/website, Apache-2.0) to Unitex.
// Flathub's own pages inside Unitex: the home page (app of the day, apps of the week, Popular, Trending, New, Updated,
// Verified, categories), an app's page like flathub.org/apps/ID, and category / developer grids with paging.
// Everything is read from Flathub's API (https://flathub.org/api/v2) through Unitex Helper, or straight from the API
// when it answers websites itself. The safety summary is Flathub's getSafetyRating() (itself GNOME Software's rules).
(() => {
  const API = "https://flathub.org/api/v2";
  const DL = "https://dl.flathub.org";
  const PER_PAGE = 24;
  const ROW = 12;

  // ---------- small helpers ----------
  const mk = (tag, props, ...kids) => el(tag, props || {}, ...kids);
  const attr = (node, a) => { for (const [k, v] of Object.entries(a)) if (v != null && v !== false) node.setAttribute(k, v === true ? "" : v); return node; };
  const nf = n => Number(n || 0).toLocaleString("en");
  const compact = n => { n = +n || 0; return n >= 1e6 ? `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(n >= 1e4 ? 0 : 1)}K` : String(n); };
  // Flathub's size.ts: bytes → "12.3 MB".
  const bytes = b => { b = +b; if (!b) return ""; const u = ["B", "KB", "MB", "GB", "TB"]; let i = 0; while (b >= 1000 && i < u.length - 1) { b /= 1000; i++; } return `${b.toFixed(i ? 1 : 0)} ${u[i]}`; };
  const toDate = t => { if (t == null || t === "") return null; const n = Number(t); const d = Number.isFinite(n) ? new Date(n < 1e11 ? n * 1000 : n) : new Date(t); return isNaN(d) ? null : d; };
  const fmtDate = t => { const d = toDate(t); return d ? d.toLocaleDateString("en", { year: "numeric", month: "short", day: "numeric" }) : ""; };
  const ago = t => {
    const d = toDate(t); if (!d) return "";
    const s = (Date.now() - d) / 1000;
    if (s < 3600) return "just now";
    if (s < 86400) return `${Math.round(s / 3600)} h ago`;
    if (s < 86400 * 45) return `${Math.round(s / 86400)} days ago`;
    if (s < 86400 * 365) return `${Math.round(s / (86400 * 30))} months ago`;
    return `${Math.round(s / (86400 * 365))} years ago`;
  };
  const utcDay = () => new Date().toISOString().slice(0, 10);
  const safeUrl = (v, mail) => { try { const u = new URL(v); return u.protocol === "https:" || u.protocol === "http:" || (mail && u.protocol === "mailto:") ? u.href : ""; } catch { return ""; } };
  const extLink = (href, text, cls) => { const a = mk("a", { href, textContent: text, className: cls || "", target: "_blank" }); a.rel = "noopener noreferrer"; return a; };

  // ---------- reading the API ----------
  const hasHelper = () => typeof helperVersion === "function" && !!helperVersion();
  const cache = new Map();
  async function direct(url) {
    const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), 12000);
    try {
      const r = await fetch(url, { signal: ctrl.signal, headers: { Accept: "application/json" } });
      if (r.status === 404) throw Object.assign(new Error("not on Flathub"), { notFound: true });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return await r.json();
    } finally { clearTimeout(t); }
  }
  async function viaHelper(url) {
    let res;
    try { res = await helperFetch(url, 15000); } catch (e) { if (/HTTP 404\b/.test(e && e.message)) e.notFound = true; throw e; }
    if (res.status === 404) throw Object.assign(new Error("not on Flathub"), { notFound: true });
    try { return JSON.parse(res.html); } catch { throw new Error("Flathub answered with something that isn't app data"); }
  }
  function api(path) {
    const url = API + path;
    const hit = cache.get(url);
    if (hit && Date.now() - hit.t < 5 * 60000) return hit.p;
    const p = (async () => {
      if (hasHelper()) {
        try { return await viaHelper(url); } catch (e) { if (e.notFound) throw e; try { return await direct(url); } catch { throw e; } }
      }
      try { return await direct(url); } catch (e) { if (e.notFound) throw e; throw Object.assign(new Error("needs Unitex Helper"), { needHelper: true }); }
    })();
    cache.set(url, { t: Date.now(), p });
    p.catch(() => cache.delete(url));
    return p;
  }
  const soft = p => p.catch(() => null);
  const q = o => "?" + new URLSearchParams(Object.entries(o).filter(([, v]) => v != null && v !== "")).toString();

  // ---------- navigation inside the host ----------
  const states = new WeakMap();
  const stateOf = host => { let s = states.get(host); if (!s) { s = { stack: [], token: 0 }; states.set(host, s); } return s; };
  function go(host, view, { reset = false, replace = false } = {}) {
    const s = stateOf(host);
    if (reset) s.stack = [];
    if (replace && s.stack.length) s.stack[s.stack.length - 1] = view; else s.stack.push(view);
    return show(host);
  }
  function back(host) {
    const s = stateOf(host);
    if (s.stack.length > 1) s.stack.pop();
    return show(host);
  }
  async function show(host) {
    const s = stateOf(host), view = s.stack[s.stack.length - 1], token = ++s.token;
    host.classList.add("fh-host");
    const body = mk("div", { className: "fh-body" });
    fill(host, bar(host, view), body);
    const top = host.getBoundingClientRect().top;
    if (top < 0) host.scrollIntoView({ block: "start" });
    body.append(mk("div", { className: "fh-loading", textContent: "Loading from Flathub…" }));
    try {
      await view.render(body, () => token === s.token);
    } catch (e) {
      if (token !== s.token) return;
      fill(body, problem(e, () => show(host)));
    }
    host.dispatchEvent(new CustomEvent("fh-navigate", { detail: { kind: view.kind, id: view.id, title: view.title, depth: s.stack.length } }));
  }
  function bar(host, view) {
    const s = stateOf(host);
    return mk("nav", { className: "fh-bar" },
      s.stack.length > 1 && mk("button", { className: "fh-back", type: "button", textContent: "← Back", onclick: () => back(host) }),
      mk("button", { className: "fh-brand", type: "button", onclick: () => go(host, homeView(host), { reset: true }) },
        mk("span", { className: "fh-brand-mark", textContent: "F" }), "Flathub"),
      view.kind !== "home" && mk("span", { className: "fh-crumb", textContent: view.title || "" }));
  }
  function problem(e, retry) {
    const box = mk("div", { className: "fh-problem" });
    if (e && e.notFound) box.append(mk("p", { textContent: "This isn't on Flathub (any more)." }));
    else if (e && e.needHelper) box.append(mk("p", { textContent: "Flathub can't be read from this page on its own. Unitex Helper reads it for you." }),
      mk("a", { className: "fh-btn fh-btn-primary", href: "install.html", textContent: "Install Unitex Helper" }));
    else box.append(mk("p", { textContent: `Flathub didn't answer (${(e && e.message) || "unknown problem"}).` }),
      mk("button", { className: "fh-btn", type: "button", textContent: "Try again", onclick: retry }));
    return box;
  }

  // ---------- app cards ----------
  function appIcon(src, name, size) {
    if (!src) return mk("span", { className: "fh-icon fh-icon-letter", textContent: (name || "?")[0] }, );
    const img = attr(mk("img", { className: "fh-icon", src, alt: "", loading: "lazy" }), { width: size || 64, height: size || 64 });
    img.onerror = () => img.replaceWith(mk("span", { className: "fh-icon fh-icon-letter", textContent: (name || "?")[0] }));
    return img;
  }
  const verifiedMark = () => attr(mk("span", { className: "fh-verified", textContent: "✓" }), { title: "Verified", "aria-label": "Verified" });
  function card(host, a) {
    const id = a.app_id || a.id;
    const b = mk("button", { className: "fh-card", type: "button", onclick: () => go(host, appView(host, id)) },
      appIcon(a.icon, a.name),
      mk("span", { className: "fh-card-text" },
        mk("span", { className: "fh-card-name" }, a.name || id, a.verification_verified && verifiedMark()),
        a.developer_name && mk("span", { className: "fh-card-dev", textContent: a.developer_name }),
        a.summary && mk("span", { className: "fh-card-sum", textContent: a.summary }),
        a.installs_last_month ? mk("span", { className: "fh-card-meta", textContent: `${compact(a.installs_last_month)} installs last month` }) : null));
    attr(b, { title: a.name || id });
    return b;
  }
  const grid = (host, hits) => mk("div", { className: "fh-grid" }, ...(hits || []).map(a => card(host, a)));

  // ---------- categories (Flathub's MainCategory + categoryToName) ----------
  const CATEGORIES = [
    ["office", "Productivity", "📝"], ["graphics", "Graphics & Photography", "🎨"], ["audiovideo", "Audio & Video", "🎧"],
    ["education", "Education", "🎓"], ["game", "Games", "🎮"], ["network", "Networking", "🌐"], ["development", "Developer Tools", "🛠️"],
    ["science", "Science", "🔬"], ["healthfitness", "Health & Fitness", "💪"], ["system", "System", "⚙️"], ["utility", "Utilities", "🧰"],
  ];
  const catName = c => (CATEGORIES.find(x => x[0] === String(c).toLowerCase()) || [, c])[1];

  const COLLECTIONS = {
    popular: "Popular", trending: "Trending", "recently-added": "New Apps", "recently-updated": "Recently Updated", verified: "Verified Apps",
  };

  // ---------- views ----------
  function homeView(host) {
    return { kind: "home", title: "Flathub", async render(body, live) {
      const day = utcDay(), page = { page: 1, per_page: ROW, locale: "en" };
      const [aotd, aotw, ...rows] = await Promise.all([
        soft(api(`/app-picks/app-of-the-day/${day}`)), soft(api(`/app-picks/apps-of-the-week/${day}`)),
        ...Object.keys(COLLECTIONS).map(c => soft(api(`/collection/${c}${q(page)}`))),
      ]);
      if (!live()) return;
      if (!rows.some(r => r && r.hits && r.hits.length)) {
        // Every row failed: say why, using the first real error.
        await api(`/collection/popular${q(page)}`);
        throw new Error("no apps came back");
      }
      const heroIds = [...((aotw && aotw.apps) || []).sort((a, b) => a.position - b.position).map(a => a.app_id), aotd && aotd.app_id].filter(Boolean);
      const heroApps = (await Promise.all(heroIds.map(id => soft(api(`/appstream/${encodeURIComponent(id)}?locale=en`))))).filter(a => a && a.name);
      if (!live()) return;
      fill(body,
        mk("header", { className: "fh-home-head" },
          mk("h2", { className: "fh-h1", textContent: "Apps for Linux" }),
          mk("p", { className: "fh-sub", textContent: "Find and install apps and games from Flathub, the Linux app store." })),
        heroApps.length && hero(host, heroApps, aotd && aotd.app_id),
        ...Object.keys(COLLECTIONS).map((c, i) => rows[i] && rows[i].hits && rows[i].hits.length && section(COLLECTIONS[c],
          mk("div", { className: "fh-row" }, ...rows[i].hits.map(a => card(host, a))),
          () => go(host, listView(host, { kind: "collection", id: c, title: COLLECTIONS[c], path: `/collection/${c}` })))),
        section("Categories", mk("div", { className: "fh-cats" }, ...CATEGORIES.map(([id, name, emoji]) =>
          mk("button", { className: `fh-cat fh-cat-${id}`, type: "button", onclick: () => go(host, categoryView(host, id)) },
            mk("span", { className: "fh-cat-emoji", textContent: emoji }), mk("span", { textContent: name }))))));
    } };
  }
  function section(title, content, more) {
    return mk("section", { className: "fh-section" },
      mk("div", { className: "fh-section-head" }, mk("h3", { textContent: title }),
        more && mk("button", { className: "fh-more", type: "button", textContent: "See all →", onclick: more })),
      content);
  }
  // Flathub's HeroBanner: each app in its brand colour, with its first screenshot.
  function hero(host, apps, dayId) {
    const brand = a => { const b = (a.branding || []).filter(x => x && x.value); return (b.find(x => x.scheme_preference === "light") || b[0] || {}).value || ""; };
    const dark = hex => { const m = /^#?([\da-f]{6})$/i.exec(hex || ""); if (!m) return true; const n = parseInt(m[1], 16); const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255].map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.4; };
    const strip = mk("div", { className: "fh-hero-strip" });
    for (const a of apps) {
      const colour = brand(a), shot = pickShot((a.screenshots || [])[0], 700);
      const slide = mk("button", { className: "fh-hero-slide" + (colour && !dark(colour) ? " fh-hero-light" : ""), type: "button", onclick: () => go(host, appView(host, a.id)) },
        mk("span", { className: "fh-hero-text" },
          mk("span", { className: "fh-hero-kicker", textContent: a.id === dayId ? "App of the Day" : "App of the Week" }),
          appIcon(a.icon, a.name, 96),
          mk("span", { className: "fh-hero-name", textContent: a.name }),
          a.developer_name && mk("span", { className: "fh-hero-dev", textContent: a.developer_name }),
          mk("span", { className: "fh-hero-sum", textContent: a.summary || "" })),
        shot && attr(mk("img", { className: "fh-hero-shot", src: shot.src, alt: "", loading: "lazy" }), { width: shot.w || null, height: shot.h || null }));
      if (colour) slide.style.background = colour;
      strip.append(slide);
    }
    return carousel(strip, "fh-hero");
  }
  // A horizontal strip that snaps, with ‹ › buttons and dots.
  function carousel(strip, cls) {
    const wrap = mk("div", { className: `fh-carousel ${cls || ""}` });
    const n = strip.children.length;
    const dots = mk("div", { className: "fh-dots" });
    const at = () => Math.round(strip.scrollLeft / Math.max(1, strip.clientWidth));
    const to = i => strip.scrollTo({ left: Math.max(0, Math.min(n - 1, i)) * strip.clientWidth, behavior: "smooth" });
    for (let i = 0; i < n && n > 1; i++) dots.append(attr(mk("button", { className: "fh-dot", type: "button", onclick: () => to(i) }), { "aria-label": `Show ${i + 1} of ${n}` }));
    const mark = () => [...dots.children].forEach((d, i) => d.classList.toggle("fh-dot-on", i === at()));
    strip.addEventListener("scroll", () => requestAnimationFrame(mark), { passive: true });
    wrap.append(strip);
    if (n > 1) {
      wrap.append(attr(mk("button", { className: "fh-arrow fh-prev", type: "button", textContent: "‹", onclick: () => to(at() - 1) }), { "aria-label": "Previous" }),
        attr(mk("button", { className: "fh-arrow fh-next", type: "button", textContent: "›", onclick: () => to(at() + 1) }), { "aria-label": "Next" }), dots);
      setTimeout(mark);
    }
    return wrap;
  }

  // Grids: a collection, a category or a developer, PER_PAGE apps a page.
  function listView(host, o) {
    const v = { kind: o.kind, id: o.id, title: o.title, page: o.page || 1, sort: o.sort || "", async render(body, live) {
      const params = { page: v.page, per_page: PER_PAGE, locale: "en" };
      if (o.sortable && v.sort) params.sort_by = v.sort;
      const d = await api(o.path + q(params));
      if (!live()) return;
      const hits = (d && d.hits) || [], pages = Math.max(1, d.totalPages || Math.ceil((d.totalHits || hits.length) / PER_PAGE));
      const redo = patch => { Object.assign(v, patch); show(host); };
      fill(body,
        mk("header", { className: "fh-list-head" },
          mk("h2", { className: "fh-h1", textContent: o.heading || o.title }),
          d.totalHits ? mk("p", { className: "fh-sub", textContent: `${nf(d.totalHits)} apps` }) : null,
          o.sortable && mk("div", { className: "fh-seg" }, ...[["trending", "Trending"], ["installs_last_month", "Most installed"]].map(([k, t]) =>
            mk("button", { className: "fh-seg-btn" + (v.sort === k ? " fh-seg-on" : ""), type: "button", textContent: t, onclick: () => redo({ sort: k, page: 1 }) })))),
        hits.length ? grid(host, hits) : mk("p", { className: "fh-empty", textContent: "No apps here yet." }),
        pages > 1 && mk("div", { className: "fh-pager" },
          mk("button", { className: "fh-btn", type: "button", textContent: "← Previous", disabled: v.page <= 1, onclick: () => redo({ page: v.page - 1 }) }),
          mk("span", { textContent: `Page ${v.page} of ${pages}` }),
          mk("button", { className: "fh-btn", type: "button", textContent: "Next →", disabled: v.page >= pages, onclick: () => redo({ page: v.page + 1 }) })));
    } };
    return v;
  }
  const categoryView = (host, name) => {
    const id = String(name || "").toLowerCase().replace(/[^a-z]/g, "");
    return listView(host, { kind: "category", id, title: catName(id), path: `/collection/category/${encodeURIComponent(id)}`, sortable: true, sort: "trending" });
  };
  const developerView = (host, name) => listView(host, { kind: "developer", id: name, title: name, heading: `Apps by ${name}`, path: `/collection/developer/${encodeURIComponent(name)}` });

  // ---------- the app page ----------
  // Flathub's findBiggestScreenshotSize, but stopping at a sensible width for the page.
  function pickShot(s, want) {
    if (!s || !s.sizes || !s.sizes.length) return null;
    const sizes = s.sizes.map(x => ({ src: x.src, w: parseInt(x.width) || 0, h: parseInt(x.height) || 0 })).filter(x => x.src).sort((a, b) => a.w - b.w);
    return sizes.find(x => x.w >= (want || 1000)) || sizes[sizes.length - 1] || null;
  }
  // Appstream description → safe HTML: only Flathub's description tags, https/mailto links (format-description.ts).
  const ALLOWED = new Set(["P", "UL", "OL", "LI", "EM", "CODE", "B", "STRONG", "A", "BR"]);
  function cleanHtml(html) {
    const src = new DOMParser().parseFromString(`<body>${String(html || "").replace(/<p>\s*\*\*([\s\S]*?)\*\*\s*<\/p>/gi, "<p><b>$1</b></p>")}</body>`, "text/html").body;
    const out = document.createDocumentFragment();
    const walk = (from, to) => {
      for (const n of from.childNodes) {
        if (n.nodeType === 3) { to.append(n.textContent); continue; }
        if (n.nodeType !== 1) continue;
        if (/^(SCRIPT|STYLE|IFRAME|OBJECT|EMBED|TEMPLATE)$/.test(n.tagName)) continue;
        if (!ALLOWED.has(n.tagName)) { walk(n, to); continue; }
        let c;
        if (n.tagName === "A") {
          const href = safeUrl(n.getAttribute("href") || "", true);
          if (!href || /^http:/.test(href)) { walk(n, to); continue; }
          c = extLink(href, "");
        } else c = document.createElement(n.tagName.toLowerCase());
        walk(n, c);
        to.append(c);
      }
    };
    walk(src, out);
    return out;
  }

  // Flathub's safety.ts (getSafetyRating), wording from its English translation.
  const SAFE = 1, PROBABLY = 2, POTENTIALLY = 3;
  const RATING = { 1: ["Safe", "fh-r1"], 2: ["Low Risk", "fh-r2"], 3: ["Medium Risk", "fh-r3"], 4: ["High Risk", "fh-r4"] };
  const FOLDERS = [
    ["/", null, "System folder {folder}"], ["home/", null, "Home subfolder {folder}"], ["~/", null, "Home subfolder {folder}"],
    ["host-os", "Host system folders", null], ["host-etc", "Host system configuration from /etc", null],
    ["xdg-desktop", "Desktop folder", "Desktop subfolder {folder}", PROBABLY], ["xdg-documents", "Documents folder", "Documents subfolder {folder}", PROBABLY],
    ["xdg-music", "Music folder", "Music subfolder {folder}", PROBABLY], ["xdg-pictures", "Pictures folder", "Pictures subfolder {folder}", PROBABLY],
    ["xdg-public-share", "Public share folder", "Public share subfolder {folder}", PROBABLY], ["xdg-videos", "Videos folder", "Videos subfolder {folder}", PROBABLY],
    ["xdg-templates", "Templates folder", "Templates subfolder {folder}", PROBABLY], ["xdg-cache", "User cache folder", "User cache subfolder {folder}"],
    ["xdg-config", "User configuration folder", "User configuration subfolder {folder}"], ["xdg-data", "User data folder", "User data subfolder {folder}"],
    ["xdg-run", "User runtime folder", "User runtime subfolder {folder}"],
  ];
  const fsPrefix = (path, prefix) => new RegExp(`^${prefix.replace(/[/\-\\^$*+?.()|[\]{}]/g, "\\$&")}(?:/.*)?(?::(create|rw|ro))?$`).test(path);
  const isArbitraryBus = (n, session) => /^org\.freedesktop\.(Flatpak|DBus)\./.test(n) ||
    ["org.freedesktop.*", "org.gnome.*", "org.kde.*", "org.freedesktop.DBus", "org.freedesktop.systemd1", "org.freedesktop.login1", "org.kde.KWin", "org.kde.plasmashell"].includes(n) ||
    (session && (n === "org.freedesktop.Flatpak" || n === "org.freedesktop.impl.portal.permissionstore"));
  const hasPortalImpl = n => /^(org\.gnome\.SessionManager|org\.freedesktop\.PowerManagement|org\.gnome\.Mutter\.IdleMonitor)\./.test(n) ||
    ["org.gnome.SessionManager", "org.freedesktop.secrets", "org.freedesktop.Notifications", "org.freedesktop.PowerManagement", "org.freedesktop.ScreenSaver",
      "org.gnome.Mutter.IdleMonitor", "org.kde.knotify", "org.gtk.Notifications", "org.freedesktop.RealtimeKit1", "org.freedesktop.Accounts"].includes(n);
  const MIC = { r: PROBABLY, icon: "🎤", t: "Microphone access and audio playback", d: "Can listen using microphones and play audio without asking permission", on: "both" };
  function fileRatings(p) {
    const out = [], fs = (p.filesystems || []).map(String), lc = fs.map(x => x.toLowerCase()), has = (...v) => v.some(x => lc.includes(x));
    const sb = p["session-bus"] || {};
    const gvfs = ((sb.talk || []).includes("org.gtk.vfs.*") || (sb.own || []).includes("org.gtk.vfs.*")) && fs.some(x => fsPrefix(x, "xdg-run/gvfs") || fsPrefix(x, "xdg-run/gvfsd"));
    if (has("host", "host:rw") || gvfs) out.push({ r: POTENTIALLY, icon: "📁", t: "Full file system read/write access", d: "Can read and write all data on the file system", on: "both" });
    if (has("home", "home:rw", "~", "~:rw")) out.push({ r: POTENTIALLY, icon: "📁", t: "Home folder read/write access", d: "Can read and write all data in your home folder", on: "both" });
    if (has("host:ro")) out.push({ r: POTENTIALLY, icon: "📁", t: "Full file system read access", d: "Can read all data on the file system", on: "both" });
    if (has("home:ro", "~:ro")) out.push({ r: POTENTIALLY, icon: "📁", t: "Home folder read access", d: "Can read all data in your home folder", on: "both" });
    if (has("xdg-download", "xdg-download:rw")) out.push({ r: PROBABLY, icon: "⬇️", t: "Download folder read/write access", d: "Can read and write all data in your downloads folder", on: "both" });
    if (has("xdg-download:ro")) out.push({ r: PROBABLY, icon: "⬇️", t: "Download folder read access", d: "Can read all data in your downloads folder", on: "both" });
    if (fs.some(x => fsPrefix(x, "xdg-run/pipewire-0"))) out.push(MIC, { r: POTENTIALLY, icon: "🖥️", t: "Screen contents access", d: "Can access the contents of the screen or other windows", on: "both" });
    // Specific files and folders.
    const skip = ["home", "home:rw", "~", "~:rw", "host", "host:rw", "home:ro", "~:ro", "host:ro", "xdg-download", "xdg-download:rw", "xdg-download:ro", "xdg-config/kdeglobals:ro"];
    let rest = fs.filter(x => !skip.includes(x.toLowerCase()) && !fsPrefix(x, "xdg-run/pipewire-0"));
    if (rest.length) {
      const rw = x => /:ro$/.test(x) ? "Can read all data in the directory" : "Can read and write all data in the directory";
      const trim = x => x.slice(x.indexOf("/") + 1).replace(/:(ro|rw|create)$/, "");
      for (const [folder, full, partial, r] of FOLDERS) {
        const f = folder.toLowerCase();
        if (full) { const m = rest.filter(x => x.toLowerCase() === f); m.forEach(x => out.push({ r: r || POTENTIALLY, icon: "📁", t: full, d: rw(x), on: "details" })); if (m.length) rest = rest.filter(x => x.toLowerCase() !== f); }
        if (partial) { const m = rest.filter(x => x.toLowerCase().startsWith(f)); m.forEach(x => out.push({ r: r || POTENTIALLY, icon: "📁", t: partial.replace("{folder}", trim(x)), d: rw(x), on: "details" })); if (m.length) rest = rest.filter(x => !x.toLowerCase().startsWith(f)); }
      }
      out.push({ r: out.length ? Math.max(...out.map(x => x.r)) : POTENTIALLY, icon: "📁", t: "Can access some specific files", d: "", on: "summary" });
    }
    if (!out.length) out.push({ r: SAFE, icon: "📁", t: "No file system access", d: "Cannot access the file system at all", on: "details" });
    return out;
  }
  function safetyRating(app, meta) {
    if (!meta) return [];
    const p = meta.permissions || {}, lc = a => (a || []).map(x => String(x).toLowerCase());
    const shared = lc(p.shared), sockets = lc(p.sockets), devices = lc(p.devices), sb = p["session-bus"] || {}, sys = p["system-bus"] || {};
    let out = [];
    out.push(shared.includes("network") ? { r: PROBABLY, icon: "📶", t: "Network access", d: "Has network access", on: "both" }
      : { r: SAFE, icon: "📵", t: "No network access", d: "Cannot access the internet", on: "details" });
    if (sockets.includes("gpg-agent")) out.push({ r: POTENTIALLY, icon: "⚙️", t: "Uses a privileged socket", d: "Uses a socket that allows gaining extra permissions", on: "both" });
    if (sockets.includes("system-bus")) out.push({ r: POTENTIALLY, icon: "⚙️", t: "Uses system services", d: "Can request data from system services", on: "both" });
    if (sockets.includes("session-bus")) out.push({ r: POTENTIALLY, icon: "⚙️", t: "Uses session services", d: "Can request data from session services", on: "both" });
    if (devices.includes("all")) out.push({ r: POTENTIALLY, icon: "📷", t: "User device access", d: "Can access hardware devices such as webcams or gaming controllers", on: "both" });
    else if (devices.includes("input")) out.push({ r: PROBABLY, icon: "🎮", t: "User device access", d: "Can access input devices such as keyboards, mice or gaming controllers", on: "both" });
    else out.push({ r: SAFE, icon: "🚫", t: "No user device access", d: "The app cannot access any user devices such as webcams or gaming controllers", on: "details" });
    if (devices.includes("shm") || devices.includes("kvm")) out.push({ r: POTENTIALLY, icon: "🧠", t: "System device access", d: "Can access system devices which require elevated permissions", on: "both" });
    out.push(...fileRatings(p));
    if (lc(sb.talk).includes("ca.desrt.dconf")) out.push({ r: POTENTIALLY, icon: "🔧", t: "User settings", d: "Can access and change user settings", on: "both" });
    const legacy = { r: POTENTIALLY, icon: "🖥️", t: "Legacy windowing system", d: "Uses a legacy windowing system", on: "both" };
    if (sockets.includes("x11") && !sockets.includes("fallback-x11")) out.push(legacy);
    if (sockets.includes("fallback-x11") && !sockets.includes("wayland")) out.push(legacy);
    if (sockets.includes("pulseaudio")) out.push(MIC);
    if ((sb.talk || []).some(hasPortalImpl) || (sb.own || []).some(hasPortalImpl)) out.push({ r: POTENTIALLY, icon: "⚙️", t: "Uses non-portal services", d: "Can request data from non-portal services and gain additional permissions", on: "both" });
    const arbitrary = (sb.talk || []).some(x => isArbitraryBus(x, true)) || (sb.own || []).some(x => isArbitraryBus(x, true)) ||
      (sys.talk || []).some(x => isArbitraryBus(x, false)) || (sys.own || []).some(x => isArbitraryBus(x, false));
    if ((p.filesystems || []).some(x => ["~/.local/share/flatpak", "home/.local/share/flatpak", "xdg-data/flatpak", "/var/lib/flatpak"].some(pre => fsPrefix(x, pre))) || arbitrary)
      out.push({ r: POTENTIALLY, icon: "⚠️", t: "Arbitrary permissions", d: "Can acquire arbitrary permissions", on: "both" });
    if (out.every(x => x.r === SAFE)) out.push({ r: SAFE, icon: "🛡️", t: "No permissions", d: "App is fully sandboxed", on: "both" });
    if (meta.runtimeIsEol) out.push({ r: POTENTIALLY, icon: "⚠️", t: "Uses an end-of-life runtime", d: "The runtime used by this app is no longer receiving security updates", on: "both" });
    const lic = !app.project_license || String(app.project_license).startsWith("LicenseRef-proprietary") ? "proprietary" : app.is_free_license ? "floss" : "special";
    out.push(lic === "proprietary" ? { r: PROBABLY, icon: "⚠️", t: "Proprietary code", d: "The source code is not public, so it cannot be independently audited and might be unsafe", on: "both" }
      : lic === "floss" ? { r: SAFE, icon: "✅", t: "Auditable code", d: "The source code is public and can be independently audited, which makes the app more likely to be safe", on: "both" }
        : { r: PROBABLY, icon: "⚠️", t: "Special License", d: "This app is developed under a special licence. The source code may or may not be public.", on: "both" });
    if (app.metadata && app.metadata["flathub::verification::verified"]) out.push({ r: SAFE, icon: "☑️", t: "Software developer is verified", d: "The software developer has verified their identity, which makes the app more likely to be safe", on: "both" });
    return [...new Set(out)];
  }

  function copyBox(text) {
    const btn = mk("button", { className: "fh-copy", type: "button", textContent: "Copy" });
    btn.onclick = async () => {
      let ok = false;
      try { await navigator.clipboard.writeText(text); ok = true; } catch {
        const t = mk("textarea", { value: text }); t.style.position = "fixed"; t.style.opacity = "0"; document.body.append(t); t.select();
        try { ok = document.execCommand("copy"); } catch {} t.remove();
      }
      btn.textContent = ok ? "Copied ✓" : "Select & copy"; setTimeout(() => { btn.textContent = "Copy"; }, 1800);
    };
    return mk("div", { className: "fh-code" }, mk("code", { textContent: text }), btn);
  }

  function installsChart(perDay) {
    const days = Object.entries(perDay || {}).sort((a, b) => a[0] < b[0] ? -1 : 1).slice(-90);
    if (days.length < 2) return null;
    const max = Math.max(1, ...days.map(d => +d[1] || 0)), w = 300, h = 60, bw = w / days.length;
    const bars = days.map(([, n], i) => { const bh = Math.max(1, ((+n || 0) / max) * h); return `<rect x="${(i * bw).toFixed(2)}" y="${(h - bh).toFixed(2)}" width="${Math.max(0.5, bw - 0.6).toFixed(2)}" height="${bh.toFixed(2)}" rx="0.6"/>`; }).join("");
    const box = mk("figure", { className: "fh-chart" });
    box.innerHTML = `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" role="img" aria-label="Installs per day">${bars}</svg>`;
    box.append(mk("figcaption", { textContent: `Installs per day, ${fmtDate(days[0][0])} – ${fmtDate(days[days.length - 1][0])}` }));
    return box;
  }

  function appView(host, appId) {
    const id = String(appId || "").trim();
    return { kind: "app", id, title: id, async render(body, live) {
      const enc = encodeURIComponent(id);
      const app = await api(`/appstream/${enc}?locale=en`);
      if (!app || !app.id) throw Object.assign(new Error("not on Flathub"), { notFound: true });
      const [summary, stats, verification, devApps] = await Promise.all([
        soft(api(`/summary/${enc}`)), soft(api(`/stats/${enc}`)), soft(api(`/verification/${enc}/status`)),
        app.developer_name && app.type !== "addon" ? soft(api(`/collection/developer/${encodeURIComponent(app.developer_name)}${q({ page: 1, per_page: 7, locale: "en" })}`)) : null,
      ]);
      if (!live()) return;
      this.title = app.name || id;
      const crumb = host.querySelector(".fh-crumb"); if (crumb) crumb.textContent = this.title;
      const meta = summary && summary.metadata;
      const verified = !!((verification && verification.verified) || (app.metadata && app.metadata["flathub::verification::verified"]));
      const vWhere = verification && (verification.method === "website" || verification.method === "dns" ? verification.website : verification.method === "login_provider" ? verification.login_name : "");

      // Header + install
      const ref = `${DL}/repo/appstream/${id}.flatpakref`;
      const head = mk("header", { className: "fh-app-head" },
        appIcon(app.icon || ((app.icons || [])[0] || {}).url, app.name, 128),
        mk("div", { className: "fh-app-title" },
          mk("h2", { className: "fh-app-name", textContent: app.name || id }),
          mk("div", { className: "fh-app-dev" },
            app.developer_name ? mk("button", { className: "fh-link", type: "button", textContent: app.developer_name, onclick: () => go(host, developerView(host, app.developer_name)) }) : null,
            verified && mk("span", { className: "fh-badge fh-badge-ok" }, "✓ Verified", vWhere ? ` · ${vWhere}` : ""),
            app.is_eol && mk("span", { className: "fh-badge fh-badge-warn", textContent: "End of life" })),
          app.summary && mk("p", { className: "fh-app-sum", textContent: app.summary })),
        mk("div", { className: "fh-install" },
          attr(mk("a", { className: "fh-btn fh-btn-primary fh-btn-big", href: ref, textContent: "Install" }), { download: `${id}.flatpakref` }),
          mk("a", { className: "fh-small", href: `flatpak+https://dl.flathub.org/repo/appstream/${id}.flatpakref`, textContent: "Open in your software centre" })));

      const commands = mk("details", { className: "fh-panel fh-commands" },
        mk("summary", { textContent: "Install from the command line" }),
        mk("p", { className: "fh-muted", textContent: "Make sure Flathub is set up on your computer, then:" }),
        mk("p", { className: "fh-label", textContent: "Install" }), copyBox(`flatpak install flathub ${id}`),
        mk("p", { className: "fh-label", textContent: "Run" }), copyBox(`flatpak run ${id}`));

      // Screenshots
      const shots = (app.screenshots || []).map(s => ({ s: pickShot(s, 1000), cap: s.caption })).filter(x => x.s);
      const gallery = shots.length ? carousel(mk("div", { className: "fh-shots" }, ...shots.map(({ s, cap }) =>
        mk("figure", { className: "fh-shot" }, attr(mk("img", { src: s.src, alt: cap || "", loading: "lazy" }), { width: s.w || null, height: s.h || null }), cap && mk("figcaption", { textContent: cap })))), "fh-shot-carousel") : null;

      // Description
      const desc = app.description ? mk("section", { className: "fh-section fh-desc" }, cleanHtml(app.description)) : null;

      // Releases
      const rel = (app.releases || []).filter(r => r && (r.version || r.timestamp));
      const releases = rel.length ? section("Changes", mk("div", { className: "fh-releases" }, ...rel.slice(0, 5).map((r, i) => {
        const when = r.timestamp || r.date;
        const box = mk(i ? "details" : "div", { className: "fh-release" + (i ? "" : " fh-release-now") },
          mk(i ? "summary" : "div", { className: "fh-release-head" },
            mk("strong", { textContent: r.version ? `Version ${r.version}` : "Release" }),
            when && mk("span", { className: "fh-muted", textContent: ` · ${fmtDate(when)}${i ? "" : ` (${ago(when)})`}` })),
          r.description ? mk("div", { className: "fh-release-notes" }, cleanHtml(r.description)) : mk("p", { className: "fh-muted", textContent: "No changelog provided." }),
          safeUrl(r.url || "") && extLink(safeUrl(r.url), "Release notes", "fh-small"));
        return box;
      }))) : null;

      // Safety
      const ratings = safetyRating(app, meta);
      let safety = null;
      if (ratings.length) {
        const worst = Math.max(...ratings.map(r => r.r)), [label, cls] = RATING[worst];
        const shown = ratings.filter(r => r.on !== "details"), more = ratings.filter(r => r.on !== "summary");
        const item = r => mk("li", { className: `fh-perm ${RATING[r.r][1]}` }, mk("span", { className: "fh-perm-icon", textContent: r.icon || "•" }),
          mk("span", {}, mk("strong", { textContent: r.t }), r.d && mk("span", { className: "fh-muted", textContent: r.d })));
        safety = section("Safety", mk("div", { className: "fh-safety" },
          mk("div", { className: `fh-rating ${cls}`, textContent: label }),
          mk("ul", { className: "fh-perms" }, ...shown.map(item)),
          mk("details", { className: "fh-perm-more" }, mk("summary", { textContent: "All details" }), mk("ul", { className: "fh-perms" }, ...more.map(item)))));
      }

      // Details (licence, size, installs, runtime…)
      const facts = [];
      const fact = (k, v) => v && facts.push(mk("div", { className: "fh-fact" }, mk("dt", { textContent: k }), mk("dd", {}, v)));
      if (stats) { fact("Installs", nf(stats.installs_total)); fact("Last month", nf(stats.installs_last_month)); }
      if (app.project_license) fact("Licence", `${String(app.project_license).replace(/LicenseRef-proprietary(=\S+)?/, "Proprietary")}${app.is_free_license ? " (free and open source)" : ""}`);
      if (summary) { fact("Download size", bytes(summary.download_size)); fact("Installed size", bytes(summary.installed_size)); }
      const updated = summary && summary.timestamp || (rel[0] && rel[0].timestamp);
      if (updated) fact("Updated", fmtDate(updated));
      if (summary && summary.arches && summary.arches.length) fact("Available for", summary.arches.join(", "));
      if (meta && meta.runtime) fact("Runtime", meta.runtime + (meta.runtimeIsEol ? " (end of life)" : ""));
      const cats = (app.categories || []).map(c => CATEGORIES.find(x => x[0] === String(c).toLowerCase())).filter(Boolean);
      if (cats.length) fact("Category", mk("span", {}, ...cats.map(([cid, name]) => mk("button", { className: "fh-link fh-tag", type: "button", textContent: name, onclick: () => go(host, categoryView(host, cid)) }))));
      fact("App ID", mk("code", { textContent: id }));
      const details = section("Details", mk("div", {}, mk("dl", { className: "fh-facts" }, ...facts), stats && installsChart(stats.installs_per_day)));

      // Links (Flathub's Links.tsx)
      const u = app.urls || {}, manifest = safeUrl((app.metadata || {})["flathub::manifest"] || "") || `https://github.com/flathub/${id}`;
      const linkList = [["homepage", "Project website"], ["help", "Help"], ["faq", "Frequently asked questions"], ["bugtracker", "Report an issue"], ["donation", "Donate"],
        ["contact", "Contact"], ["translate", "Contribute translations"], ["contribute", "Contribute"], ["vcs_browser", "Source code"]]
        .map(([k, t]) => [safeUrl(u[k] || "", k === "contact"), t]).filter(([h]) => h);
      linkList.push([manifest, "Flathub manifest"]);
      const links = section("Links", mk("ul", { className: "fh-links" }, ...linkList.map(([h, t]) => mk("li", {}, extLink(h, t), mk("span", { className: "fh-muted", textContent: (() => { try { return new URL(h).hostname.replace(/^www\./, ""); } catch { return ""; } })() })))));

      // Other apps by this developer
      const others = ((devApps && devApps.hits) || []).filter(a => a.app_id !== id).slice(0, 6);
      const more = others.length ? section(`Other apps by ${app.developer_name}`, mk("div", { className: "fh-row" }, ...others.map(a => card(host, a))),
        () => go(host, developerView(host, app.developer_name))) : null;

      fill(body, mk("article", { className: "fh-app" },
        head, gallery, commands,
        mk("div", { className: "fh-app-cols" },
          mk("div", { className: "fh-app-main" }, desc, releases),
          mk("aside", { className: "fh-app-side" }, safety, details, links)),
        more));
    } };
  }

  // ---------- exports ----------
  window.renderFlathubHome = host => go(host, homeView(host), { reset: true });
  window.openFlathubApp = (appId, host) => go(host, appView(host, appId));
  window.openFlathubCategory = (name, host) => go(host, categoryView(host, name));
  window.openFlathubDeveloper = (name, host) => go(host, developerView(host, name));
})();
