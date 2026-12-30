// Every area opens like the Unitex home page: a big two-line headline, the site's own navigation (realestate.com.au's Buy / Rent /
// Sold / Share / New homes / Find agents / Address, SEEK's Jobs / Companies / Salary / Advice, carsales' Used / New / Reviews / Compare /
// Finance, IMDb's Top rated / Coming soon / Awards, the app stores' Top charts / Kids / New …), one big search with the area's Filters
// button, and big picture tiles for its categories. The live shelves, your recent searches and saved items follow underneath.
// While you are on a start page the small search in the header is hidden, so there is only ever one search box.

// Out of the area: a plain web search (or the News tab) for things like "real estate agents in Brunswick" or "salary guide".
function goWeb(q, t = "all", s = "") {
  tab = t; sub = s; userPicked = true; wholeWebFor = q; query = q;
  go(); window.scrollTo({ top: 0 });
}
const looksLikeAddress = s => /^\d+[a-z]?(\/\d+)?\s+\S/i.test(String(s || "").trim());
const placeIn = v => (v.where || v.address || "").trim() || (typeof homePlace === "function" ? homePlace() : "");
const inP = (s, v) => { const p = placeIn(v); return p ? `${s} in ${p}` : s; };
const sp = (...p) => p.filter(Boolean).join(" ").replace(/\s+/g, " ").trim();

// nav: false hides the sections row (the first mode is used); cats: "side" puts the categories in a menu down the side
// (startPage(...).side, placed by the caller beside what follows), "none" leaves them out.
// mode = [id, label, icon, instant?]. An instant mode searches as soon as it is picked (Top charts, Free, This weekend…); the others
// wait for you to type (Buy, Rent, Sold, Find agents, Address…). tile colours: [background, accent].
const START = {
  houses: { h1: "Find your next home.", h2: "Buy, rent, sold, agents and addresses.", colour: ["#fff", "#e4002b"], cats: "side",
    modes: [["buy", "Buy", "🏠"], ["rent", "Rent", "🔑"], ["new", "Build", "🏗️"], ["sold", "Sold", "🏷️"], ["address", "Address", "📍"], ["agents", "Agents", "🤝"]],
    inputs: m => m === "address" ? [["address", "Street address, e.g. 12 Smith Street, Brunswick"]] : [["where", m === "agents" ? "Suburb or postcode to find agents in" : "Suburb, postcode or street address"]],
    go(m, v) {
      const where = looksLikeAddress(v.where) ? "" : v.where, address = v.address || (looksLikeAddress(v.where) ? v.where : "");
      if (m === "agents") return goWeb(sp("real estate agents", placeIn(v) && `in ${placeIn(v)}`));
      if (m === "new") return searchFor(inP("new house and land packages off the plan for sale", v));
      if (m === "address") return heroSubmit("houses", { deal: "sold", address: v.address || v.where });
      heroSubmit("houses", { deal: m, where, address });
    } },
  jobs: { h1: "Find work you'll love.", h2: "SEEK, Indeed, LinkedIn and Jora at once.", colour: ["#0d3880", "#e60278"], nav: false, cats: "side",
    modes: [["jobs", "Jobs", "💼"], ["remote", "Remote", "🏡", true], ["casual", "Casual", "🕐", true], ["companies", "Companies", "🏢"], ["salary", "Salary guide", "💰"], ["advice", "Career advice", "🎓"]],
    inputs: () => [["what", "Job title or keywords"], ["where", "Suburb, city or region"]],
    go(m, v) {
      if (m === "companies") return goWeb(sp(v.what || "best companies to work for", "company reviews", v.where && `in ${v.where}`));
      if (m === "salary") return goWeb(sp(v.what || "average", "salary", v.where && `in ${v.where}`));
      if (m === "advice") return goWeb(sp("career advice", v.what));
      heroSubmit("jobs", { what: v.what, where: v.where, ...(m === "remote" ? { extras: ["Remote"] } : m === "casual" ? { worktype: ["Casual"] } : {}) });
    } },
  cars: { h1: "Find your next car.", h2: "Used, new, electric, reviews and finance.", colour: ["#0b2341", "#2368c4"], nav: false, cats: "none",
    modes: [["used", "Used", "🚗"], ["new", "New", "✨"], ["electric", "Electric", "⚡", true], ["reviews", "Reviews", "⭐"], ["compare", "Compare", "⚖️"], ["finance", "Finance", "💳", true], ["news", "News", "📰", true]],
    inputs: () => [["what", "Make, model or body type, e.g. Toyota Corolla"], ["where", "City or state"]],
    go(m, v) {
      if (m === "reviews") return goWeb(sp(v.what || "best cars", "review"));
      if (m === "compare") return goWeb(sp(v.what || "best cars", "vs comparison"));
      if (m === "finance") return goWeb(sp("car loan calculator", v.where && `in ${v.where}`));
      if (m === "news") return goWeb(v.what ? `${v.what} news` : "car news", "news");
      const g = guessForm("cars", sp(v.what, "for sale"));
      if (!g.make && !g.body && !g.model && v.what) g.model = v.what;
      heroSubmit("cars", { ...g, deal: m === "new" ? "new" : "used", where: v.where || g.where, ...(m === "electric" ? { fuel: "Electric", deal: "any" } : {}) });
    } },
  shopping: { h1: "Shop every store at once.", h2: "Amazon, eBay and the big stores side by side.", colour: ["#131921", "#febd69"], nav: false, cats: "side",
    modes: [["all", "All", "🛍️"], ["deals", "Deals", "🏷️", true], ["best", "Best sellers", "🏆", true], ["new", "New releases", "🆕", true], ["gifts", "Gift ideas", "🎁", true], ["reviews", "Reviews", "★"]],
    inputs: () => [["what", "Search every store, e.g. noise cancelling headphones"]],
    go(m, v) {
      if (m === "reviews") return goWeb(sp("best", v.what || "products", "review"));
      const w = { deals: "deals discount", best: "best selling", new: "new release", gifts: "gift ideas" }[m];
      if (w) return searchFor(m === "deals" ? sp(v.what, w) : sp(w, v.what || "popular products"));
      heroSubmit("shopping", { what: v.what });
    } },
  recipes: { h1: "What's for dinner?", h2: "Recipes from the best food sites.", colour: ["#fff", "#c8102e"], cats: "side",
    modes: [["all", "All recipes", "🍳"], ["quick", "Quick dinners", "⏱️", true], ["healthy", "Healthy", "🥗", true], ["veg", "Vegetarian", "🌱", true], ["bake", "Baking", "🍰", true], ["slow", "Slow cooker", "🥘", true], ["plan", "Meal planner", "📅"]],
    inputs: () => [["what", "Dish, ingredient or keyword"]],
    go(m, v) {
      if (m === "plan") return goWeb(sp("weekly meal plan", v.what));
      const w = { quick: "quick 30 minute dinner", healthy: "healthy", veg: "vegetarian", bake: "baking", slow: "slow cooker" }[m];
      // A section on its own (Vegetarian, Baking…) opens that category's page, read from the recipe sites' own
      // category pages (CATEGORY_PAGES in landing.js); with words typed, it searches inside it.
      const label = { quick: "Quick dinners", healthy: "Healthy", veg: "Vegetarian", bake: "Baking", slow: "Slow cooker" }[m];
      if (w && !v.what && window.openAreaCategory?.(label, sp(w, "recipe"))) return;
      if (w) return searchFor(sp(w, v.what, "recipe"));
      heroSubmit("recipes", { what: v.what });
    } },
  movies: { h1: "Find something to watch.", h2: "Top rated, popular, coming soon and where to stream.", colour: ["#121212", "#f5c518"], cats: "side",
    modes: [["all", "Everything", "🎬"], ["rated", "Top rated", "⭐", true], ["popular", "Popular", "🔥", true], ["coming", "Coming soon", "🗓️", true], ["tv", "TV shows", "📺", true], ["awards", "Awards", "🏆", true], ["news", "News", "📰", true]],
    inputs: () => [["what", "Title, actor or vibe, e.g. Severance"]],
    go(m, v) {
      if (m === "news") return goWeb(v.what ? `${v.what} news` : "movie and TV news", "news");
      const w = { rated: "top rated", popular: "popular", coming: "coming soon", tv: "tv show", awards: "award winning" }[m];
      if (w) return searchFor(sp(w, v.what || (m === "tv" ? "" : "movies")));
      heroSubmit("movies", { what: v.what });
    } },
  events: { h1: "See what's on.", h2: "Music, comedy, markets and more near you.", colour: ["#fff", "#d1410c"], cats: "side",
    modes: [["all", "All events", "🎟️"], ["today", "Today", "☀️", true], ["weekend", "This weekend", "🎉", true], ["free", "Free", "🆓", true], ["online", "Online", "💻", true], ["music", "Music", "🎸", true], ["family", "Family", "👨‍👩‍👧", true]],
    inputs: () => [["what", "What, e.g. live music"], ["where", "City or suburb"]],
    go(m, v) {
      const x = { today: { when: "Today" }, weekend: { when: "This weekend" }, free: { price: "free" }, online: { format: "online" }, music: { category: "Music" }, family: { category: "Family" } }[m] || {};
      heroSubmit("events", { what: v.what, where: v.where, ...x });
    } },
  apps: { h1: "Apps, found anywhere.", h2: "Google Play, the App Store, Steam, F-Droid and more.", colour: ["#fff", "#01875f"],
    modes: [["all", "For you", "📱"], ["top", "Top charts", "🏆", true], ["new", "New & updated", "🆕", true], ["kids", "Kids", "🧸", true], ["free", "Free", "🆓", true], ["paid", "Paid", "💳", true], ["oss", "Open source", "🧩", true]],
    inputs: () => [["what", "App or game, e.g. photo editor, or VLC"]],
    go(m, v) {
      if (m === "top") { document.getElementById("apps-chart")?.scrollIntoView({ behavior: "smooth", block: "start" }); return; }
      if (m === "new") return searchFor(sp("new", v.what || "apps"));
      if (m === "kids") return searchFor(sp("kids", v.what || "apps"));
      heroSubmit("apps", { what: v.what, license: m === "free" ? "free" : m === "paid" ? "paid" : m === "oss" ? "open" : "" });
    } },
  // Books: the shop's start like the other areas, with only the search (no sections bar) and the ☰ sidebar.
  // (Videos has no start of its own: Materialious's home with the area tiles in it, bridge.js.)
  books: { h1: "Find your next read.", h2: "Open Library, Google Books, Apple Books and free classics.", colour: ["#fff", "#8a5a2b"], nav: false, cats: "side",
    modes: [["all", "Books", "📚"]],
    inputs: () => [["what", "Title, author or subject, e.g. Dune"]],
    go(m, v) { if (v.what) searchFor(v.what); } },
  // Games: the sections are the games site's own categories; picking one shows it in the page below (arcade/).
  games: { h1: "Find your next game.", h2: "CrazyGames, Poki, Y8 and many more, all at once.", colour: ["#1b1464", "#7c4dff"], cats: "side",
    modes: [["home", "Home", "🏠", true], ["action", "Action", "⚔️", true], ["adventure", "Adventure", "🗺️", true], ["arcade", "Arcade", "🕹️", true], ["hypercasual", "Hypercasual", "👆", true], ["io", "Io", "🌐", true],
      ["multiplayer", "Multiplayer", "👥", true], ["puzzle", "Puzzle", "🧩", true], ["racing", "Racing", "🏁", true], ["shooting", "Shooting", "🎯", true]],
    inputs: () => [["what", "Game or kind of game, e.g. chess"]],
    go(m, v) { if (v.what) return heroSubmit("games", { ...currentForm("games"), what: v.what, genre: m === "home" ? "" : m }); query = ""; go(); } },
  opensource: { h1: "Find a free alternative.", h2: "Open-source replacements for the apps you pay for.", colour: ["#0f3d2e", "#2ea043"],
    modes: [["alt", "Alternatives", "🧩"], ["self", "Self-hosted", "🏠", true], ["mobile", "Android", "📱", true], ["dev", "Developer tools", "🛠️", true], ["privacy", "Privacy", "🔒", true]],
    inputs: () => [["replaces", "The app you want to replace, e.g. Photoshop, Notion, Spotify"]],
    go(m, v) {
      const w = { self: "self-hosted", mobile: "open source android apps", dev: "open source developer tools", privacy: "open source privacy tools" }[m];
      if (w) return searchFor(sp(w, v.replaces));
      heroSubmit("opensource", { replaces: v.replaces });
    } },
};

// The start page of one area. tiles = [emoji, label, search].
function startPage(topic, tiles) {
  const cfg = START[topic.id];
  if (!cfg) return null;
  let mode = store.get("unitex.startmode." + topic.id, cfg.modes[0][0]);
  if (!cfg.modes.some(m => m[0] === mode)) mode = cfg.modes[0][0];
  const values = {};
  const form = el("form", { className: "searchbar start-search", role: "search", autocomplete: "off", onsubmit(e) { e.preventDefault(); run(); } });
  const navEl = el("nav", { className: "start-modes", ariaLabel: `${topic.name} sections` });
  const run = () => { for (const i of form.querySelectorAll("input[name]")) values[i.name] = i.value.trim(); store.set("unitex.startmode." + topic.id, mode); cfg.go(mode, values); };
  const drawForm = () => {
    for (const i of form.querySelectorAll("input[name]")) values[i.name] = i.value.trim();
    const inputs = cfg.inputs(mode).map(([key, ph], n) => {
      const inp = el("input", { type: "search", name: key, className: "start-input" + (n ? " second" : ""), placeholder: ph, ariaLabel: ph, value: values[key] || "", autocomplete: "off" });
      if (key === "where" || key === "address") placeSuggest(inp, place => { inp.value = place; values[key] = place; });
      return key === "where" || key === "address" ? el("span", { className: "hero-where-wrap start-where" }, inp) : inp;
    });
    const icon = el("span", { className: "start-icon", ariaHidden: "true" });
    icon.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20"><path fill="currentColor" d="M15.5 14h-.8l-.3-.3A6.5 6.5 0 1 0 14 15.5l.3.3v.8l5 5 1.5-1.5-5-5zm-6 0a4.5 4.5 0 1 1 0-9 4.5 4.5 0 0 1 0 9z"/></svg>';
    form.replaceChildren(icon, ...inputs, ...[filterButton(topic.id, "start-filters")].filter(Boolean), el("button", { className: "start-go", type: "submit", textContent: "Search" }));
  };
  const drawNav = () => navEl.replaceChildren(...cfg.modes.map(([id, label, icon, instant]) => el("button", { type: "button", className: "start-mode" + (id === mode ? " on" : ""), ariaPressed: String(id === mode), onclick() {
    mode = id; store.set("unitex.startmode." + topic.id, mode); drawNav(); drawForm();
    if (instant) run(); else form.querySelector("input")?.focus();
  } }, el("span", { ariaHidden: "true", textContent: icon }), label)));
  drawNav(); drawForm();
  const [bg, accent] = cfg.colour;
  const tileEls = (tiles || []).map(([emoji, label, q]) => {
    const a = el("button", { type: "button", className: "area-card", title: label, onclick: () => searchFor(q) },
      el("span", { className: "area-art", ariaHidden: "true" }, el("span", { className: "area-emoji", textContent: emoji })), el("span", { className: "area-name", textContent: label }));
    a.style.cssText = `--area-bg:${bg};--area-fg:#fff;--area-accent:${accent}`;
    return a;
  });
  // Laid out like the area's own site: a wide picture banner with the title, and on it a white search card with
  // the site's sections as tabs (realestate.com.au's Buy / Rent / Sold / Address / Agents), the search box,
  // Filters and a Search button in the site's colour. The categories are the first row under it.
  const banner = el("div", { className: "start-banner", style: `--banner:${START_BANNERS[topic.id] || START_BANNERS.default}` },
    el("h1", { textContent: cfg.h1.replace(/\.$/, "") }), el("p", { className: "start-sub", textContent: cfg.h2 }),
    el("div", { className: "start-card" + (cfg.nav === false ? " no-modes" : "") }, cfg.nav !== false && navEl, form));
  const pic = startPicture(topic.id);
  if (pic) banner.style.backgroundImage = `linear-gradient(rgb(0 0 0 / .25), rgb(0 0 0 / .35)), url("${pic.replace(/"/g, "%22")}")`;
  const row = !cfg.cats && tileEls.length > 0 && el("div", { className: "quick start-tiles", ariaLabel: "Categories" }, ...tileEls);
  // Just below the search: the area tiles (Shopping, Houses, Jobs…: the way to the other areas; search.js makes
  // them), then this area's categories.
  const areas = document.getElementById("area-tiles-wrap");
  const sec = el("section", { className: `start start-site site-${topic.id}`, style: `--site:${accent}` }, banner, areas, row && viewAll(row, "Categories"));
  // The categories in a sidebar (Amazon's "Shop by department"): a ☰ button in the top left corner of the banner
  // picture slides it in over the left of the page.
  dropSideMenu();
  if (cfg.cats === "side" && tiles?.length) banner.prepend(sideMenu(topic, tiles));
  return sec;
}
// Only on a start page that has one (search.js drops it once you search).
function dropSideMenu() { for (const x of document.querySelectorAll(".burger-row, #side-drawer, #side-shade")) x.remove(); }
// The ☰ button (on the banner picture, top left) and the sidebar it opens (one at a time, on <body>, over the page; closes on ✕, the shade, Esc or a pick).
function sideMenu(topic, tiles) {
  const close = () => { drawer.classList.remove("open"); shade.classList.remove("open"); btn.setAttribute("aria-expanded", "false"); };
  const shade = el("div", { id: "side-shade", className: "side-shade", onclick: close });
  const drawer = el("aside", { id: "side-drawer", className: "side-drawer", ariaLabel: `${topic.name} menu` },
    el("div", { className: "side-drawer-head" }, el("b", { textContent: `${topic.name}: Categories` }), el("button", { type: "button", className: "side-close", ariaLabel: "Close menu", textContent: "✕", onclick: close })),
    el("div", { className: "side-list" }));
  // Like Amazon's: a category with more in it opens its own list in the menu (‹ back, "See all …", then its
  // categories, which can open further); one without opens its page.
  const open = (label, q) => { close(); if (!window.openAreaCategory?.(label, q)) searchFor(q); };
  const item = ([emoji, label, q], kids) => el("button", { type: "button", className: "side-item" + (kids ? " has-kids" : ""), onclick() { kids ? show(kids, [emoji, label, q]) : open(label, q); } },
    el("span", { ariaHidden: "true", textContent: emoji }), label);
  const trail = [];
  const show = (list, parent, back) => {
    if (parent && !back) trail.push([list, parent]);
    const up = trail.length > 1 ? trail[trail.length - 2] : null;
    drawer.querySelector(".side-list").replaceChildren(
      ...(parent ? [el("button", { type: "button", className: "side-back", onclick() { trail.pop(); up ? show(up[0], up[1], true) : show(tiles, null, true); } }, `‹ ${up ? up[1][1] : "Main menu"}`),
        el("div", { className: "side-title", textContent: parent[1] }),
        el("button", { type: "button", className: "side-item side-all", onclick: () => open(parent[1], parent[2]) }, el("span", { ariaHidden: "true", textContent: parent[0] }), `See all ${parent[1]}`)] : []),
      ...list.map(t => item(t, typeof catKids === "function" ? catKids(topic.id, t) : null)));
    drawer.scrollTop = 0; drawer.querySelector(".side-list button")?.focus();
  };
  show(tiles);
  document.body.append(shade, drawer);
  const btn = el("button", { type: "button", className: "burger", ariaLabel: "Menu", title: "Menu", ariaExpanded: "false", ariaControls: "side-drawer", onclick() {
    if (trail.length) { trail.length = 0; show(tiles); }
    drawer.classList.add("open"); shade.classList.add("open"); btn.setAttribute("aria-expanded", "true"); drawer.querySelector(".side-item")?.focus();
  } });
  btn.innerHTML = '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path fill="currentColor" d="M3 6h18v2H3zm0 5h18v2H3zm0 5h18v2H3z"/></svg>';
  if (!window.sideEsc) { window.sideEsc = true; addEventListener("keydown", e => { if (e.key === "Escape") document.querySelector(".side-drawer.open .side-close")?.click(); }); }
  return el("div", { className: "burger-row" }, btn);
}
// What follows a start page (kept for callers; the sidebar is now a drawer).
function withSide(start, ...rest) { return [start, ...rest]; }
// Each area's banner: its own colours (a photo from its shelves replaces it once one has been read).
const START_BANNERS = {
  houses: "linear-gradient(120deg, #23402f, #4f7a55 55%, #2c5d73)", cars: "linear-gradient(120deg, #0b2341, #2368c4)", shopping: "linear-gradient(120deg, #131921, #232f3e 60%, #37475a)",
  recipes: "linear-gradient(120deg, #7a1020, #c8102e)", movies: "linear-gradient(120deg, #000, #2b2b2b)",
  events: "linear-gradient(120deg, #1e0a3c, #d1410c)", jobs: "linear-gradient(120deg, #0d3880, #1c4fb0 60%, #e60278)", apps: "linear-gradient(120deg, #01875f, #34a853)",
  opensource: "linear-gradient(120deg, #0f3d2e, #2ea043)", games: "linear-gradient(120deg, #1b1464, #4527a0 55%, #7c4dff)", books: "linear-gradient(120deg, #3b2412, #8a5a2b 60%, #c08a4a)", videos: "linear-gradient(120deg, #1a1a1a, #7a0000 60%, #cc0000)", default: "linear-gradient(120deg, #2a2a40, #5b5bd6)",
};
// A picture from the area's shelves (left by the shop's start page in this tab) for the banner.
function startPicture(id) {
  try {
    for (let i = 0; i < sessionStorage.length; i++) {
      const k = sessionStorage.key(i);
      if (!k.startsWith(`unitex.shop.home.${id}.`)) continue;
      const it = (JSON.parse(sessionStorage.getItem(k)).items || []).find(x => x.image && /^https:/.test(x.image));
      if (it) return it.image;
    }
  } catch {}
  return "";
}
