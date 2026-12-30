// The games themselves: read live from many game sites, in the page design of Bite Arcade (scripts/build-arcade.py).
//   Made to be embedded (publishers that hand their games out to other sites): they play right here, in play.html.
//   Direct: big game sites that only run on their own site; a card opens the game there, in a new tab.
// cors: any website may read the list. The others are read through the Unitex app or extension.
(() => {
  "use strict";
  // Our categories, and what each source calls them (missing = the source has nothing like it).
  const NAMES = { action: "Action", adventure: "Adventure", arcade: "Arcade", hypercasual: "Hypercasual", io: "Io", multiplayer: "Multiplayer", puzzle: "Puzzle", racing: "Racing", shooting: "Shooting", sports: "Sports", horror: "Horror",
    strategy: "Strategy", cards: "Card", "2-player": "2 Player", girls: "Dress up", cooking: "Cooking", mahjong: "Mahjong", "match-3": "Match 3", "bubble-shooter": "Bubble shooter", simulation: "Simulation", idle: "Idle", football: "Football", quiz: "Quiz" };
  const WORDS = { hypercasual: /hyper.?casual|casual|skill/i, io: /(^|\W)io(\W|$)|\.io/i, racing: /racing|driving|\bcars?\b|drift/i, shooting: /shoot|gun|sniper|fps|war/i, cards: /card|solitaire|klondike|freecell|spider|tripeaks/i, "2-player": /2.?player|two.?player/i,
    girls: /girl|dress|make.?up/i, "match-3": /match.?3|bejewel/i, "bubble-shooter": /bubble/i, puzzle: /puzzle|logic|brain|sudoku|word|jigsaw/i, sports: /sport|soccer|football|basketball|golf|tennis/i, multiplayer: /multiplayer|\.io|2.?player/i, football: /football|soccer/i,
    simulation: /simulat/i, action: /action|battle|fight|stickman|3d/i, arcade: /arcade|retro|skill|classic/i, idle: /idle|clicker/i };
  const fits = (cat, s) => !cat || (WORDS[cat] || new RegExp("\\b" + cat, "i")).test(s);
  const has = (q, s) => { s = s.toLowerCase(); return q.toLowerCase().split(/\s+/).filter(Boolean).every(w => s.includes(w)); };

  // ---------- reading ----------
  const version = () => document.documentElement.dataset.unitexHelper || "";
  const newEnough = () => { const [a, b, c] = version().split(".").map(Number); return a > 1 || (a === 1 && (b > 25 || (b === 25 && c >= 3))); };
  let seq = 0;
  const viaHelper = url => new Promise((ok, no) => {
    if (!newEnough()) return no(new Error("no helper"));
    const id = "game" + ++seq, t = setTimeout(() => { removeEventListener("message", got); no(new Error("timeout")); }, 15000);
    function got(e) { if (e.source !== window || e.data?.type !== "unitex-helper-result" || e.data.id !== id) return; clearTimeout(t); removeEventListener("message", got); e.data.html && e.data.status < 400 ? ok(e.data.html) : no(new Error(e.data.error || `HTTP ${e.data.status}`)); }
    addEventListener("message", got);
    postMessage({ type: "unitex-helper-fetch", id, url, anon: true }, location.origin);
  });
  const direct = url => fetch(url, { credentials: "omit", signal: AbortSignal.timeout(15000) }).then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.text(); });
  // Each list is read once per visit (kept 30 minutes in this tab).
  const kept = new Map();
  function read(url, cors) {
    if (!kept.has(url)) { const p = (cors ? direct : viaHelper)(url); kept.set(url, p); p.catch(() => kept.delete(url)); }
    return kept.get(url);
  }
  const json = (url, cors) => read(url, cors).then(JSON.parse);
  const page = url => read(url).then(h => new DOMParser().parseFromString(h, "text/html"));
  const slice = (list, p, n = 48) => list.slice((p - 1) * n, p * n);
  const txt = n => (n?.textContent || "").replace(/\s+/g, " ").trim();
  const enc = encodeURIComponent;

  // Each source: list({ cat, q, page }) → [{ title, img, url, about, how, tags }].
  const SOURCES = [
    { id: "crazygames", name: "CrazyGames", cors: true, async list({ cat, q, page }) {
      const at = { cards: "card", girls: "dress-up", football: "soccer", idle: "clicker", hypercasual: "casual", quiz: "trivia" }, api = "https://api.crazygames.com/v4/en_US/";
      if (q && page > 1) return [];
      const d = await json(q ? `${api}search?q=${enc(q)}&limit=40` : `${api}page/tagCategory/${at[cat] || cat || "action"}?paginationPage=${page}&paginationSize=30`, true);
      return (q ? d.result.filter(x => x.recordType === "game") : d.games?.items || []).map(x => ({ title: x.name, img: x.cover && `https://imgs.crazygames.com/${x.cover}?metadata=none&quality=70&width=400&fit=crop`, url: `https://www.crazygames.com/game/${x.slug}` }));
    } },
    { id: "gamemonetize", name: "GameMonetize", embed: true, cors: true, async list({ cat, q, page }) {
      const all = await json(`https://gamemonetize.com/feed.php?format=0&num=500&page=${page}`, true);
      return all.filter(x => fits(cat, `${x.category} ${cat === "action" || cat === "arcade" ? "" : x.tags}`) && has(q, `${x.title} ${x.tags}`)).map(x => ({ title: x.title, img: x.thumb, url: x.url, about: x.description, how: x.instructions, tags: x.tags }));
    } },
    { id: "gamedistribution", name: "GameDistribution", embed: true, cors: true, async list({ cat, q, page }) {
      const at = { action: "Battle", adventure: "Adventure", arcade: "Agility", hypercasual: "Casual", io: ".IO", puzzle: "Puzzle", racing: "Racing & Driving", shooting: "Shooter", sports: "Sports", strategy: "Strategy", cards: "Cards", girls: "Dress-up", cooking: "Cooking", mahjong: "Mahjong & Connect", "match-3": "Match-3", "bubble-shooter": "Bubble Shooter", simulation: "Simulation", football: "Football", quiz: "Quiz" };
      const tag = { multiplayer: "multiplayer", horror: "horror", "2-player": "2 players", idle: "idle" }[cat] || (q ? q.toLowerCase() : "");
      const all = await json(`https://catalog.api.gamedistribution.com/api/v2.0/rss/All/?collection=all&type=html5&amount=40&format=json&page=${page}&categories=${enc(at[cat] || "All")}${tag ? `&tags=${enc(tag)}` : ""}`, true);
      return all.map(x => ({ title: x.Title, img: x.Asset?.find(a => /512x384/.test(a)) || x.Asset?.[0], url: `${x.Url}?gd_sdk_referrer_url=${enc(location.origin + location.pathname)}`, about: x.Description, how: x.Instructions, tags: [...x.Category, ...x.Tag].join(",") }));
    } },
    { id: "gamepix", name: "GamePix", embed: true, cors: true, async list({ cat, q, page }) {
      const at = { hypercasual: "hyper-casual", shooting: "shooter", cards: "card", girls: "dress-up", "2-player": "two-player" };
      const d = await json(`https://feeds.gamepix.com/v2/json?pagination=96&page=${page}&order=quality${cat ? `&category=${at[cat] || cat}` : ""}`, true);
      return (d.items || []).filter(x => has(q, `${x.title} ${x.category}`)).map(x => ({ title: x.title, img: x.banner_image, url: x.url, about: x.description, tags: x.category }));
    } },
    { id: "playgama", name: "Playgama", embed: true, async list({ cat, q, page: p }) {
      const at = { hypercasual: "skill", cards: "solitaire", "2-player": "two-player", adventure: "obby" };
      const d = await page(q ? `https://playgama.com/search?q=${enc(q)}` : `https://playgama.com/category/${at[cat] || cat || "trending_now"}${p > 1 ? `?page=${p}` : ""}`);
      if (q && p > 1) return [];
      return [...d.querySelectorAll('a[href^="/game/"]')].map(a => ({ title: a.querySelector("img")?.alt, img: a.querySelector("img")?.getAttribute("src"), url: "https://playgama.com/export/game/" + a.getAttribute("href").slice(6).split("?")[0] })).filter(x => !q || has(q, x.title || ""));
    } },
    { id: "htmlgames", name: "HTMLGames", embed: true, async list({ cat, q, page }) {
      const all = await json("https://www.htmlgames.com/rss/games.php?json");
      return slice(all.filter(x => fits(cat, x.category) && has(q, `${x.name} ${x.category}`)), page).map(x => ({ title: x.name, img: x.thumb3 || x.thumb2, url: x.url, about: x.description, tags: x.category }));
    } },
    { id: "onlinegames", name: "OnlineGames.io", embed: true, async list({ cat, q, page }) {
      const all = await json("https://www.onlinegames.io/media/plugins/genGames/embed.json");
      return slice(all.filter(x => fits(cat, x.tags.replace(/,/g, ", ")) && has(q, `${x.title} ${x.tags}`)), page).map(x => ({ title: x.title, img: x.image, url: x.embed, about: x.description, tags: x.tags }));
    } },
    { id: "famobi", name: "Famobi", embed: true, async list({ cat, q, page }) {
      const all = (await json("https://api.famobi.com/feed?n=700&sort=top_games")).games;
      return slice(all.filter(x => fits(cat, x.categories.join(", ")) && has(q, `${x.name} ${x.categories.join(" ")}`)), page).map(x => ({ title: x.name, img: x.thumb_180 || x.thumb, url: x.link, about: x.description, tags: x.categories.join(",") }));
    } },
    { id: "poki", name: "Poki", async list({ cat, q, page: p }) {
      const at = { hypercasual: "skill", "2-player": "two-player", girls: "dress-up", cards: "card", idle: "clicker", football: "soccer" };
      if (p > 1) return [];
      const d = await page(`https://poki.com/en/${q ? `search?q=${enc(q)}` : at[cat] || cat || "all-games"}`);
      return [...d.querySelectorAll('a[href^="/en/g/"]:not([data-tile-list="popularWeekGames"])')].map(a => { const i = a.querySelector("img"); return { title: (i?.alt || txt(a)).trim() || a.getAttribute("href").slice(6).replace(/-/g, " ").replace(/\b\w/g, c => c.toUpperCase()), img: i?.srcset?.split(/\s+\dx,?\s*/).filter(Boolean).pop() || i?.getAttribute("src"), url: "https://poki.com" + a.getAttribute("href") }; }).filter(x => !q || has(q, x.title));
    } },
    { id: "y8", name: "Y8", async list({ cat, q, page: p }) {
      if (["hypercasual", "io"].includes(cat) && !q) return [];
      const at = { cards: "card", "2-player": "2_players", girls: "dress_up", "match-3": "match_3", "bubble-shooter": "bubble_shooter", football: "soccer" };
      const d = await page(q ? `https://www.y8.com/search?q=${enc(q)}&page=${p}` : `https://www.y8.com/tags/${at[cat] || cat || "action"}?page=${p}`);
      return [...d.querySelectorAll('a[href*="/games/"]')].filter(a => a.querySelector("img.thumb")).map(a => { const i = a.querySelector("img.thumb"); return { title: i.alt || a.getAttribute("aria-label"), img: i.dataset.src || i.getAttribute("src"), url: new URL(a.getAttribute("href"), "https://www.y8.com").href }; });
    } },
    { id: "lagged", name: "Lagged", async list({ cat, q, page: p }) {
      if (p > 1) return [];
      const at = { hypercasual: "skill", cards: "card", "2-player": "2-player", girls: "dress-up", football: "soccer" };
      const d = await page(`https://lagged.com/en/${at[cat] || cat || "arcade"}`);
      return [...d.querySelectorAll(".thumbWrapper")].map(b => ({ title: txt(b.querySelector(".thumbname")), img: b.querySelector("img")?.getAttribute("src"), url: b.querySelector('a[href*="/g/"]')?.href })).filter(x => x.url && (!q || has(q, x.title)));
    } },
    { id: "kongregate", name: "Kongregate", async list({ cat, q, page: p }) {
      if (p > 1) return [];
      const d = await page(cat || q ? `https://www.kongregate.com/en/search?q=${enc(q || NAMES[cat])}` : "https://www.kongregate.com/en/games");
      return [...d.querySelectorAll('a[href^="/en/games/"]')].filter(a => a.querySelector("img[alt]")).map(a => ({ title: a.querySelector("img").alt, img: a.querySelector("img").getAttribute("src"), url: "https://www.kongregate.com" + a.getAttribute("href") }));
    } },
    // Bigger online games: the card goes straight to the game's own site.
    { id: "freetogame", name: "Game's own site", cors: true, async list({ cat, q, page }) {
      if (cat && !["multiplayer", "strategy", "shooting", "cards", "io"].includes(cat)) return [];
      const all = await json("https://www.freetogame.com/api/games?platform=browser", true);
      return slice(all.filter(x => (!["strategy", "shooting", "cards"].includes(cat) || fits(cat, x.genre)) && has(q, `${x.title} ${x.genre}`)), page).map(x => ({ title: x.title, img: x.thumbnail, url: x.game_url, about: x.short_description }));
    } },
  ];

  // Only the embed publishers' own addresses are ever opened in the player.
  const PLAYERS = /^https:\/\/((html5\.)?gamemonetize\.(co|com|games)|[a-z0-9.-]+\.gamemonetize\.(co|com|games)|html5\.gamedistribution\.com|play\.gamepix\.com|playgama\.com\/export|cdn\.htmlgames\.com|(www|cloud)\.onlinegames\.io\/games|play\.famobi\.com)\//;

  // ---------- several sources as one list ----------
  const norm = t => t.toLowerCase().replace(/[^a-z0-9]/g, "");
  // Asks the sources together; draws once they've answered (or after 2.5 s), late ones are added at the end.
  // One from each site in turn; a game on several sites shows once, the one that plays here if there is one.
  function gather(sources, want, draw) {
    const got = new Map(), shown = new Set(); let open = false;
    const flush = () => {
      open = true;
      const lists = sources.filter(s => got.has(s)).map(s => { const l = got.get(s); got.delete(s); return l; }), out = [], at = new Map();
      for (let i = 0; lists.some(l => l[i]); i++) for (const l of lists) {
        const g = l[i]; if (!g) continue; const k = norm(g.title);
        if (shown.has(k)) continue;
        if (at.has(k)) { if (g.embed && !out[at.get(k)].embed) out[at.get(k)] = g; continue; }
        at.set(k, out.length); out.push(g);
      }
      for (const k of at.keys()) shown.add(k);
      if (out.length) draw(out);
    };
    const t = setTimeout(flush, 2500);
    return Promise.allSettled(sources.map(s => s.list(want).then(l => {
      got.set(s, l.filter(g => g.title && g.url && (s.embed ? PLAYERS : /^https:/).test(g.url)).map(g => ({ ...g, title: g.title.trim(), img: /^https:/.test(g.img || "") ? g.img : "", source: s.name, embed: !!s.embed })));
      if (open) flush();
    }))).then(r => { clearTimeout(t); if (!open) flush(); return r.filter(x => x.status === "fulfilled").length; });
  }

  // ---------- drawing ----------
  const mk = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids.filter(Boolean)); return n; };
  const HERE = "/Unitex/arcade/";
  function card(g) {
    const a = mk("a", { className: "game-card", title: g.embed ? g.title : `${g.title}: opens on ${g.source}` },
      mk("div", { className: "game-card__img-wrap" }, g.img && mk("img", { className: "game-card__cover", alt: "", loading: "lazy", decoding: "async", referrerPolicy: "no-referrer", src: g.img, onerror() { this.remove(); } })),
      mk("h3", { className: "game-card__title", textContent: g.title }), mk("span", { className: "game-card__category", textContent: g.embed ? g.source : `${g.source} ↗` }));
    if (g.embed) {
      a.href = `${HERE}play.html?${new URLSearchParams({ u: g.url, t: g.title, s: g.source, i: g.img })}`;
      a.onclick = () => { try { sessionStorage.setItem("unitex.game", JSON.stringify(g)); } catch {} };
    } else { a.href = g.url; a.target = "_blank"; a.rel = "noopener"; }
    return a;
  }
  const on = f => document.readyState === "loading" ? addEventListener("DOMContentLoaded", f) : f();
  const none = grid => grid.replaceChildren(mk("p", { style: "grid-column:1/-1;color:var(--text-dim);padding:20px 0", textContent: newEnough() ? "No games found here. Try other words or another category." : "No games found here. The Unitex app or extension adds more game sites." }));

  // Home: the rows, each from a few sites (different ones per row), read when it's nearly in view.
  function home() {
    const first = SOURCES.filter(s => s.cors && s.id !== "freetogame"), more = SOURCES.filter(s => !s.cors);
    document.querySelectorAll(".game-grid[data-cat]").forEach((grid, n) => {
      const pick = [...first, more[n % more.length], more[(n + 3) % more.length], more[(n + 5) % more.length]];
      const load = () => gather(pick, { cat: grid.dataset.cat, q: "", page: 1 }, list => grid.append(...list.slice(0, 12 - grid.children.length).map(card))).then(() => { if (!grid.children.length) none(grid); });
      const eye = new IntersectionObserver(e => { if (e.some(x => x.isIntersecting)) { eye.disconnect(); load(); } }, { rootMargin: "600px" });
      eye.observe(grid);
    });
  }
  // A category or a search, from every site, with "Show more".
  function browse() {
    const p = new URLSearchParams(location.search), cat = NAMES[p.get("c")] ? p.get("c") : "", q = (p.get("q") || "").trim(), play = p.get("play") || "", sites = (p.get("site") || "").split(",").filter(Boolean);
    document.getElementById("cat-title").textContent = q ? `${cat ? NAMES[cat] + " games: " : "Games: "}${q}` : cat ? `${NAMES[cat]} Games` : "All Games";
    const grid = document.getElementById("live-grid"), more = document.getElementById("live-more"), bar = document.getElementById("live-sites");
    const pool = SOURCES.filter(s => (play === "here" ? s.embed : play === "direct" ? !s.embed : true) && (!sites.length || sites.includes(s.id)) && (s.cors || newEnough()));
    let only = "", n = 0, run = 0;
    const load = async () => {
      const id = run, from = only ? pool.filter(s => s.id === only) : pool; n++;
      more.disabled = true; more.textContent = "Loading…";
      const before = grid.querySelectorAll(".game-card").length;
      await gather(from, { cat, q, page: n }, list => { if (id !== run) return; const seen = new Set([...grid.querySelectorAll(".game-card__title")].map(x => norm(x.textContent))); grid.append(...list.filter(g => !seen.has(norm(g.title))).map(card)); });
      if (id !== run) return;
      const now = grid.querySelectorAll(".game-card").length;
      more.disabled = false; more.textContent = "Show more games"; more.hidden = now === before;
      if (!now) none(grid);
    };
    const chips = () => bar.replaceChildren(mk("span", { className: "sort-label", textContent: "From:" }), ...[["", "All sites"], ...pool.map(s => [s.id, s.name])].map(([id, name]) => mk("button", { type: "button", className: "sort-btn" + (id === only ? " active" : ""), textContent: name, onclick() { only = id; n = 0; run++; grid.replaceChildren(); chips(); load(); } })));
    chips(); more.onclick = load; load();
  }
  // One game, in the player.
  function play() {
    const p = new URLSearchParams(location.search), url = p.get("u") || "", title = p.get("t") || "Game", source = p.get("s") || "";
    let g = {}; try { g = JSON.parse(sessionStorage.getItem("unitex.game") || "{}"); } catch {} if (g.url !== url) g = {};
    document.title = title;
    for (const n of document.querySelectorAll("[data-game=title]")) n.textContent = title;
    document.getElementById("game-source").textContent = source;
    const frame = document.getElementById("gameIframe");
    if (!PLAYERS.test(url)) { document.querySelector(".game-player-wrap").replaceChildren(mk("p", { textContent: "This game can't be opened here." })); return; }
    frame.title = title; frame.setAttribute("data-src", url);
    window.gameSlug = url; window.gameTitle = title;
    const say = (id, t) => { const n = document.getElementById(id); if (t) n.querySelector("p").textContent = t; else n.remove(); };
    say("game-about", (g.about || "").slice(0, 1500)); say("game-how", (g.how || "").slice(0, 800));
    if (!g.about && !g.how) document.querySelector(".game-description").remove();
    const tags = (g.tags || "").split(",").map(t => t.trim()).filter(Boolean).slice(0, 12), box = document.getElementById("game-tags");
    if (tags.length) box.append(...tags.map(t => mk("a", { className: "tag-link", href: `${HERE}category.html?q=${enc(t)}`, textContent: t }))); else box.parentElement.remove();
    const cat = Object.keys(NAMES).find(c => fits(c, g.tags || "")) || "action", grid = document.getElementById("live-grid");
    gather(SOURCES.filter(s => s.embed && (s.cors || newEnough())), { cat, q: "", page: 1 }, list => grid.append(...list.filter(x => x.url !== url).slice(0, 12 - grid.children.length).map(card)));
  }
  on(() => ({ home, browse, play })[document.body.dataset.live]?.());
})();
