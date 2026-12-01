// Port of PriceBuddy (github.com/jez500/pricebuddy, GPL-3.0) to Unitex.
// Price tracking that lives in your browser: products, each with one or more store pages, and every price
// seen on them. Prices are read again through Unitex Helper while Unitex is open (each page about every 6
// hours). Alerts follow PriceBuddy's rules: every change, a target price, a % drop from the first price,
// the lowest price in N days, and back in stock.
(() => {
  const KEY = "unitex.pricetrack", ALERTS_KEY = "unitex.pricetrack.alerts", LOCK_KEY = "unitex.pricetrack.lock";
  const CHECK_EVERY = 6 * 3600e3, DAY = 864e5, MAX_POINTS = 500;
  const CHANGE_EVENT = "unitex-pricetrack-change";

  // ---------- storage ----------
  const load = () => { const d = store.get(KEY, null); return d && Array.isArray(d.products) ? d : { products: [] }; };
  const save = d => { store.set(KEY, d); window.dispatchEvent(new CustomEvent(CHANGE_EVENT)); };
  const mutate = fn => { const d = load(); const r = fn(d); save(d); return r; };
  const alerts = () => store.get(ALERTS_KEY, []);
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  // Another tab changed the list: show it here too.
  window.addEventListener("storage", e => { if (e.key === KEY || e.key === ALERTS_KEY) window.dispatchEvent(new CustomEvent(CHANGE_EVENT)); });

  // ---------- addresses, stores, money ----------
  const hostOf = u => { try { return new URL(u).hostname.toLowerCase(); } catch { return ""; } };
  const bareHost = u => hostOf(u).replace(/^www\./, "");
  const TRACKING_PARAM = /^(utm_|ref$|ref_|refRID|tag$|gclid|gbraid|wbraid|fbclid|msclkid|srsltid|_trk|_from|hash$|amdata|mkevt|mkcid|mkrid|campid|toolid|customid|psc$|th$|pd_rd_|pf_rd_|content-id|qid$|sr$|keywords$|crid$|sprefix$|dib|dib_tag|epid$)/i;
  function normUrl(u) {
    try {
      const x = new URL(u);
      x.hash = "";
      for (const k of [...x.searchParams.keys()]) if (TRACKING_PARAM.test(k)) x.searchParams.delete(k);
      const asin = /(^|\.)amazon\./.test(x.hostname) && x.pathname.match(/\/(?:dp|gp\/product|gp\/aw\/d)\/([A-Z0-9]{10})/i);
      if (asin) return `https://${x.hostname}/dp/${asin[1].toUpperCase()}`;
      const itm = /(^|\.)ebay\./.test(x.hostname) && x.pathname.match(/\/itm\/(?:[^/]+\/)?(\d{9,})/);
      if (itm) return `https://${x.hostname}/itm/${itm[1]}`;
      return x.href;
    } catch { return u; }
  }

  // PriceBuddy's store list (database/seeders/Stores/*.php): each store's own way to read title, price and
  // picture, tried before the general ways. [type, value]: "sel" is a CSS selector (|attr reads an attribute),
  // "re" a pattern whose first group is the value, "schema" the page's Schema.org product data.
  const OG_TITLE = ["sel", "meta[property='og:title']|content"], OG_PRICE = ["sel", "meta[property='og:price:amount']|content"], OG_IMAGE = ["sel", "meta[property='og:image']|content"];
  const AMAZON = { name: "Amazon", title: [["sel", "#productTitle"], ["sel", "title"]],
    price: [["sel", "#corePrice_feature_div .a-offscreen, #corePriceDisplay_desktop_feature_div .a-price .a-offscreen, #apex_desktop .a-price .a-offscreen"], ["sel", ".a-price > .a-offscreen"]],
    image: [["re", /"hiRes":"(.+?)"/], ["sel", "#landingImage|data-old-hires"], ["sel", "#landingImage|src"]] };
  const OG_STORE = name => ({ name, title: [OG_TITLE], price: [OG_PRICE], image: [OG_IMAGE] });
  const EBAY = { name: "eBay", title: [OG_TITLE], price: [["sel", ".x-price-primary"]], image: [OG_IMAGE] };
  const STORE_RULES = [
    [/(^|\.)(amazon\.(com|com\.au|co\.uk|ca|in|de|fr|it|es|co\.jp)|amzn\.asia)$/, AMAZON],
    [/(^|\.)ebay\.(com|com\.au|co\.uk|ca|de|fr|it|es)$/, EBAY],
    [/(^|\.)thegoodguys\.com\.au$/, OG_STORE("The Good Guys")],
    [/(^|\.)jbhifi\.com\.au$/, OG_STORE("JB Hi-Fi")],
    [/(^|\.)thetechgeeks\.com$/, OG_STORE("The Tech Geeks")],
    [/(^|\.)kmart\.com\.au$/, { name: "Kmart", title: [["sel", "title"]], price: [["sel", ".product-price-large"]], image: [["re", /"image":"(http[^"]*?\.jpg)/]] }],
    [/(^|\.)officeworks\.com\.au$/, { name: "Officeworks", title: [["sel", "title"]], price: [["re", /"edlpPrice":"(.*?)"/]], image: [["re", /"image":"(.*?)"/]] }],
    [/(^|\.)target\.com\.au$/, { name: "Target", title: [OG_TITLE], price: [["re", /"valueString":"(.*?)"/]], image: [OG_IMAGE] }],
    [/(^|\.)bunnings\.com\.au$/, { name: "Bunnings", title: [OG_TITLE], price: [["sel", "[data-locator='product-price']"]], image: [OG_IMAGE] }],
    [/(^|\.)bigw\.com\.au$/, { name: "Big W", title: [OG_TITLE], price: [["sel", "[data-testid='price-value']"]], image: [OG_IMAGE] }],
    [/(^|\.)coles\.com\.au$/, { name: "Coles", title: [OG_TITLE], price: [["sel", ".price__value"]], image: [OG_IMAGE] }],
    [/(^|\.)woolworths\.com\.au$/, { name: "Woolworths", title: [OG_TITLE], price: [["re", /"price":(\d+\.?\d*),"priceCurrency":"AUD"/]], image: [["re", /"image":"(https:\/\/cdn0\.woolworths\.media\/content\/wowproductimages\/large\/[^"]+)"/]] }],
    [/(^|\.)harveynorman\.com\.au$/, { name: "Harvey Norman", title: [["sel", "h1.title"]], price: [["sel", "[class^='PriceCard_sf-price-card__price']"]], image: [["sel", ".img|src"]] }],
    [/(^|\.)bws\.com\.au$/, { name: "BWS", title: [["sel", ".detail-item_brand"]], price: [["sel", ".trolley-controls_volume_price--dollars"]], image: [["sel", ".product-image|src"]] }],
    [/(^|\.)liquorland\.com\.au$/, { name: "Liquorland", title: [OG_TITLE], price: [["sel", ".FormattedAmount"]], image: [OG_IMAGE] }],
    [/(^|\.)danmurphys\.com\.au$/, { name: "Dan Murphy's", title: [OG_TITLE], price: [["sel", ".pack__price-info"]], image: [OG_IMAGE] }],
    [/(^|\.)flipkart\.com$/, { name: "Flipkart", title: [["sel", "meta[property='og:title']|content"]], price: [["schema"]], image: [["sel", "meta[property='og:image']|content"]] }],
    [/(^|\.)takealot\.com$/, { name: "Takealot", title: [["sel", "[data-ref='product-title'] h1"]], price: [["sel", "[data-ref='buybox-offer'] [data-ref='price'] > .currency"]], image: [["sel", "img[data-ref='main-gallery-photo-0'], img[data-ref='main-gallery-photo-single']|src"]] }],
    [/(^|\.)bestbuy\.com$/, { name: "Best Buy", title: [OG_TITLE], price: [["re", />\$((?:\d{1,3}(?:,\d{3})+|\d+)(\.\d{2})?)</], ["schema"]], image: [["re", /"primaryImage":\{"__typename":"ProductImage","piscesHref":"([^"]{1,2048})"\}/], OG_IMAGE] }],
  ];
  const storeRule = host => STORE_RULES.find(([re]) => re.test(host))?.[1];
  // PriceBuddy's auto-create strategies (config/price_buddy.php), for stores it has no rule for.
  const AUTO = {
    title: [["sel", "meta[property='og:title']|content"], ["sel", "title"], ["sel", "h1"]],
    price: [["sel", "meta[property='product:price:amount']|content"], ["sel", "meta[property='og:price:amount']|content"], ["sel", ".a-price .a-offscreen"],
      ["sel", "[itemprop='price']|content"], ["sel", "[itemprop='price']"], ["sel", ".price"], ["sel", ".product-price, .product-price-value"], ["sel", "[class^='price']"], ["sel", "[class*='price']"],
      ["re", /"price":\s?"(.*?)"/], ["re", /"price":\s?(\d[\d,]*(?:\.\d{1,2})?)/], ["re", />\$([\d,]+(\.\d{2})?)</], ["re", /\$([\d,]+(\.\d{2})?)/],
      ["re", /₹\s*(\d[\d,]*(?:\.\d{2})?)/], ["re", /(?<![A-Za-z0-9])Rs\.?\s*(\d[\d,]*(?:\.\d{2})?)/], ["re", /\bINR\s*(\d[\d,]*(?:\.\d{2})?)/]],
    image: [["sel", "meta[property='og:image']|content"], ["sel", "meta[property='og:image:secure_url']|content"], ["re", /"hiRes":"(.+?)"/], ["re", /"image":\s?"(.*?\.jpg)"/], ["re", /"image":\s?"(.*?\.png)"/]],
  };

  // The store's name: Unitex's own store list first, then PriceBuddy's, then the website's name.
  function storeName(url) {
    const host = hostOf(url);
    try {
      if (typeof STORES === "object") for (const list of Object.values(STORES)) for (const [, name, u] of list) if (hostOf(u.replace(/\{d?q\}/g, "x")) === host) return name;
    } catch {}
    const rule = storeRule(host);
    if (rule) return rule.name;
    const p = host.replace(/^www\./, "").split(".");
    const r = p.length >= 3 && p[p.length - 2].length <= 3 ? p[p.length - 3] : p[p.length - 2] || host;
    return r ? r.charAt(0).toUpperCase() + r.slice(1) : "Store";
  }

  const CUR_BY_HOST = [[/\.au$/, "AUD"], [/\.nz$/, "NZD"], [/\.uk$/, "GBP"], [/\.ca$/, "CAD"], [/\.in$/, "INR"], [/\.za$/, "ZAR"], [/\.jp$/, "JPY"], [/\.(de|fr|it|es|nl|ie|at|be|fi|pt)$/, "EUR"]];
  function currencyOf(text, host) {
    const t = String(text || "");
    const iso = t.match(/\b(AUD|NZD|USD|GBP|CAD|EUR|INR|ZAR|JPY)\b/);
    if (iso) return iso[1];
    if (/A\$|AU\$/.test(t)) return "AUD";
    if (/NZ\$/.test(t)) return "NZD";
    if (/C\$|CA\$/.test(t)) return "CAD";
    if (/US\$/.test(t)) return "USD";
    if (/£/.test(t)) return "GBP";
    if (/€/.test(t)) return "EUR";
    if (/₹|Rs\.?\s*\d/.test(t)) return "INR";
    if (/¥/.test(t)) return "JPY";
    return CUR_BY_HOST.find(([re]) => re.test(host || ""))?.[1] || "USD";
  }
  const money = (n, cur) => {
    if (n == null || !isFinite(n)) return "—";
    const cents = Math.round(n * 100) % 100 !== 0;
    try { return new Intl.NumberFormat(undefined, { style: "currency", currency: cur || "USD", minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: 2 }).format(n); }
    catch { return `$${n.toFixed(cents ? 2 : 0)}`; }
  };

  // CurrencyHelper::toFloat and parseBySeparators: the last separator is the decimal point, except that a single
  // kind of separator followed by exactly three digits is a thousands group.
  function toFloat(value) {
    if (typeof value === "number") return isFinite(value) ? value : null;
    const v = String(value ?? "").replace(/[^\d.,]/g, "");
    if (!/\d/.test(v)) return null;
    if (!v.includes(".") && !v.includes(",")) return parseFloat(v);
    const last = Math.max(v.lastIndexOf("."), v.lastIndexOf(","));
    const integer = v.slice(0, last).replace(/\D/g, ""), fraction = v.slice(last + 1).replace(/\D/g, "");
    const mixed = v.includes(".") && v.includes(",");
    if (!mixed && fraction.length === 3 && integer.replace(/^0+/, "") !== "") return parseFloat(integer + fraction);
    return parseFloat(`${integer || "0"}.${fraction || "0"}`);
  }
  // The first thing that looks like a price in a piece of text ("Was $1,299 Now $999" → "$1,299"; the
  // store-specific selectors point at the current price).
  const PRICE_TOKEN = /(?:[A-Z]{1,3}\s?)?(?:[$£€₹¥]|Rs\.?|INR|R)?\s?\d{1,3}(?:[,.\s]\d{3})*(?:[.,]\d{1,2})?(?!\d)|\d+(?:[.,]\d{1,2})?/;
  const priceToken = t => { const s = String(t || "").replace(/\s+/g, " ").trim(); if (s.length < 40) return s; return s.match(PRICE_TOKEN)?.[0] || s.slice(0, 40); };

  // ---------- reading a store page ----------
  const unescapeJson = s => String(s).replace(/\\u002[fF]/g, "/").replace(/\\u0026/g, "&").replace(/\\\//g, "/").replace(/&amp;/g, "&");
  function runStrategy(doc, html, [type, value]) {
    if (type === "sel") {
      const cut = value.lastIndexOf("|");
      const sel = cut > 0 ? value.slice(0, cut) : value, attr = cut > 0 ? value.slice(cut + 1) : "";
      let n;
      try { n = doc.querySelector(sel); } catch { return null; }
      if (!n) return null;
      const v = attr ? n.getAttribute(attr) : n.textContent;
      return v && v.trim() ? v.replace(/\s+/g, " ").trim() : null;
    }
    if (type === "re") { const m = html.match(value); return m ? (m[1] ?? m[0]).trim() || null : null; }
    return null;
  }
  // SchemaOrgService::parseSchemaOrg: the JSON-LD node whose @type is Product (any case, or in a list).
  function schemaProduct(doc) {
    const nodes = [];
    const visit = v => {
      if (Array.isArray(v)) { v.forEach(visit); return; }
      if (!v || typeof v !== "object") return;
      nodes.push(v);
      if (Array.isArray(v["@graph"])) v["@graph"].forEach(visit);
      // ProductGroup → hasVariant; ItemPage → mainEntity
      if (v.mainEntity) visit(v.mainEntity);
      if (Array.isArray(v.hasVariant)) v.hasVariant.forEach(visit);
    };
    for (const sc of doc.querySelectorAll("script[type='application/ld+json']")) {
      try { visit(JSON.parse(sc.textContent.trim().replace(/^\s*<!--|-->\s*$/g, ""))); } catch {}
    }
    return nodes.find(n => [].concat(n["@type"] || []).some(t => String(t).toLowerCase() === "product"));
  }
  const first = v => Array.isArray(v) ? v[0] : v;
  function schemaField(p, field) {
    if (!p) return null;
    const offers = first(p.offers) || {};
    const spec = first(offers.priceSpecification) || {};
    const pick = (...v) => v.find(x => x != null && x !== "" && typeof x !== "object");
    switch (field) {
      case "title": return pick(p.name);
      case "price": return pick(offers.lowPrice, offers.price, spec.price, first(offers.offers)?.price);
      case "currency": return pick(offers.priceCurrency, spec.priceCurrency, first(offers.offers)?.priceCurrency);
      case "image": { const i = first(p.image); return typeof i === "string" ? i : i?.url || i?.contentUrl || null; }
      case "availability": { const a = first(offers.availability) ?? first(first(offers.offers)?.availability); return typeof a === "string" ? a : null; }
    }
    return null;
  }
  // SchemaOrgService::parseMicrodata: itemprop inside an itemscope of schema.org/Product.
  function microdata(doc, prop) {
    const scope = doc.querySelector("[itemscope][itemtype*='schema.org/Product' i]");
    const n = scope?.querySelector(`[itemprop='${prop}']`);
    if (!n) return null;
    const c = n.getAttribute("content");
    if (c && c.trim()) return c.trim();
    const tag = n.tagName.toLowerCase();
    if (tag === "data" && n.getAttribute("value")) return n.getAttribute("value").trim();
    if (/^(img|source|video|audio)$/.test(tag) && n.getAttribute("src")) return n.getAttribute("src").trim();
    if (/^(a|link)$/.test(tag) && n.getAttribute("href")) return n.getAttribute("href").trim();
    return n.textContent.replace(/\s+/g, " ").trim() || null;
  }
  const cleanTitle = (t, host) => {
    let s = String(t || "").replace(/\s+/g, " ").trim();
    s = s.replace(/^Amazon\.[a-z.]+\s*:\s*/i, "").replace(/\s*:\s*Amazon\.[a-z.]+.*$/i, "").replace(/\s*\|\s*eBay$/i, "");
    // "Product name | Store" / "Product name - Store": drop the store's name at the end.
    const site = storeName(`https://${host}/`).toLowerCase();
    const parts = s.split(/\s[|–-]\s/);
    if (parts.length > 1 && parts[parts.length - 1].toLowerCase().replace(/[^a-z]/g, "").includes(site.replace(/[^a-z]/g, "").slice(0, 5))) s = parts.slice(0, -1).join(" - ");
    return s.slice(0, 240);
  };
  const AVAILABILITY = a => {
    const s = String(a || "").replace(/^https?:\/\/schema\.org\//i, "").toLowerCase();
    if (!s) return null;
    if (/outofstock|soldout|discontinued|out of stock|oos/.test(s)) return "out";
    if (/instock|in stock|limitedavailability|onlineonly|instoreonly|preorder|backorder/.test(s)) return "in";
    return null;
  };

  // parse(html, url) → { title, price, priceText, currency, image, availability, how }:
  // the store's own rule, then Schema.org JSON-LD, then microdata, then PriceBuddy's general selectors and patterns.
  function parse(html, url) {
    html = String(html || "");
    const doc = new DOMParser().parseFromString(html, "text/html");
    const host = hostOf(url);
    const rule = storeRule(host);
    const ld = schemaProduct(doc);
    const out = { title: null, price: null, priceText: null, currency: null, image: null, availability: null, how: {} };
    const tryList = (field, list, how) => {
      for (const s of list || []) {
        let v = s[0] === "schema" ? schemaField(ld, field) : runStrategy(doc, html, s);
        if (v == null || v === "") continue;
        if (field === "price") { v = priceToken(v); const n = toFloat(v); if (n == null || n <= 0) continue; out.priceText = String(v); out.price = n; }
        else out[field] = v;
        out.how[field] = how; return true;
      }
      return false;
    };
    for (const field of ["title", "price", "image"]) {
      if (rule && tryList(field, rule[field], "store")) continue;
      if (tryList(field, [["schema"]], "schema.org")) continue;
      const md = microdata(doc, field === "title" ? "name" : field);
      if (md) {
        if (field !== "price") { out[field] = md; out.how[field] = "microdata"; continue; }
        const n = toFloat(priceToken(md));
        if (n > 0) { out.price = n; out.priceText = md; out.how.price = "microdata"; continue; }
      }
      tryList(field, AUTO[field], "auto");
    }
    out.title = out.title ? cleanTitle(out.title, host) : null;
    if (out.image) {
      try { out.image = new URL(unescapeJson(out.image).replace(/^\/\//, "https://"), url).href; } catch { out.image = null; }
    }
    const metaCur = runStrategy(doc, html, ["sel", "meta[property='product:price:currency']|content"]) || runStrategy(doc, html, ["sel", "meta[property='og:price:currency']|content"]) || microdata(doc, "priceCurrency");
    const isoCur = schemaField(ld, "currency") || metaCur;
    out.currency = isoCur && /^[A-Z]{3}$/.test(isoCur.trim()) ? isoCur.trim() : currencyOf(out.priceText, host);
    out.availability = AVAILABILITY(schemaField(ld, "availability") || runStrategy(doc, html, ["sel", "meta[property='product:availability']|content"]) || runStrategy(doc, html, ["sel", "meta[property='og:availability']|content"]) || microdata(doc, "availability"));
    if (out.price == null) {
      const text = (doc.body?.textContent || "").slice(0, 20000).toLowerCase();
      if (/captcha|are you a robot|verify you are human|robot check|press & hold|access denied/.test(text)) out.problem = `${storeName(url)} asked for a bot check — open the page once yourself to clear it`;
      else if (/enable javascript|javascript is (disabled|required)/.test(text)) out.problem = `${storeName(url)} only shows its price with JavaScript, so it can't be read in the background`;
    }
    return out;
  }

  // ---------- fetching ----------
  const helperOk = () => typeof helperVersion === "function" && !!helperVersion();
  function friendlyError(e, url) {
    const m = String(e?.message || e || "");
    if (/not installed/i.test(m)) return "Needs Unitex Helper";
    if (/not allowed/i.test(m)) return `Unitex Helper can't read ${bareHost(url)} yet`;
    if (/timeout/i.test(m)) return `${storeName(url)} took too long to answer`;
    return m || "Couldn't read the page";
  }
  async function readPage(url) {
    if (typeof helperFetch !== "function" || !helperOk()) throw new Error("Unitex Helper not installed");
    // Straight from the store each time (helperFetch keeps pages for a minute, so "Check now" would see the old price).
    const res = typeof helperFetchNow === "function" ? await helperFetchNow(url, 15000) : await helperFetch(url, 15000);
    const r = parse(res.html, res.url || url);
    if (r.price == null) throw new Error(r.problem || `Couldn't find a price on ${storeName(url)}'s page`);
    return r;
  }

  // ---------- products and prices ----------
  const findProduct = (d, id) => d.products.find(p => p.id === id);
  const findByUrl = (d, url) => { const n = normUrl(url); for (const p of d.products) { const u = p.urls.find(x => x.url === n); if (u) return { p, u }; } return null; };
  const words = t => new Set(String(t || "").toLowerCase().replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter(w => w.length > 1 && !/^(the|and|for|with|new|in|of)$/.test(w)));
  const similar = (a, b) => { const x = words(a), y = words(b); if (!x.size || !y.size) return 0; let n = 0; for (const w of x) if (y.has(w)) n++; return n / (x.size + y.size - n); };
  const dayKey = t => new Date(t).toDateString();
  const startOfToday = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); };
  const lastPoint = u => u.prices[u.prices.length - 1];
  const previousDistinct = u => { const last = lastPoint(u); for (let i = u.prices.length - 2; i >= 0; i--) if (u.prices[i].p !== last.p) return u.prices[i]; return null; };
  function recordPrice(u, price, t) {
    const last = lastPoint(u);
    if (last && last.p === price && dayKey(last.t) === dayKey(t)) last.s = t;
    else u.prices.push({ t, p: price });
    if (u.prices.length > MAX_POINTS) u.prices.splice(0, u.prices.length - MAX_POINTS);
  }
  const newUrl = (url, storeLabel, price, cur) => {
    const u = { id: uid(), url: normUrl(url), store: storeLabel || storeName(url), cur: cur || currencyOf("", hostOf(url)), prices: [], added: Date.now(), lastCheck: 0, checks: 0, error: null, availability: null, notified: null };
    if (price > 0) u.prices.push({ t: Date.now(), p: price, from: "search" });
    return u;
  };
  const newProduct = (title, image) => ({ id: uid(), title: title || "Product", image: image || "", tags: [], created: Date.now(), urls: [],
    target: null, percent: null, lowestDays: 0, notifyChange: false, notifyInStock: false, ignoreBelow: null, ignoreAbove: null, paused: false });

  // What a product's numbers are now: best price, the store it's at, change, lowest/highest/average, trend.
  function stats(p) {
    const live = p.urls.filter(u => u.prices.length);
    const inStock = live.filter(u => u.availability !== "out");
    const pool = inStock.length ? inStock : live;
    let bestU = null;
    for (const u of pool) if (!bestU || lastPoint(u).p < lastPoint(bestU).p) bestU = u;
    const all = live.flatMap(u => u.prices.map(x => x.p));
    const best = bestU ? lastPoint(bestU).p : null;
    const prev = bestU ? previousDistinct(bestU)?.p ?? null : null;
    const lowest = all.length ? Math.min(...all) : null, highest = all.length ? Math.max(...all) : null;
    const avg = all.length ? all.reduce((a, b) => a + b, 0) / all.length : null;
    // Trend::calculateTrend: lowest recorded, below average, above average.
    const trend = best == null || all.length < 2 ? "none" : best <= lowest ? "lowest" : best < avg - 0.005 ? "down" : best > avg + 0.005 ? "up" : "none";
    const lastCheck = Math.max(0, ...p.urls.map(u => u.lastCheck || 0));
    return { best, bestU, prev, change: best != null && prev != null ? best - prev : null, lowest, highest, avg, trend, cur: bestU?.cur || p.urls[0]?.cur || "USD",
      stores: p.urls.length, errors: p.urls.filter(u => u.error).length, lastCheck };
  }
  // The best price over time across the product's stores (a step series).
  function bestSeries(p, since = 0) {
    const ev = p.urls.flatMap(u => u.prices.map(x => ({ t: x.t, u: u.id, p: x.p }))).sort((a, b) => a.t - b.t);
    const now = {}, out = [];
    for (const e of ev) {
      now[e.u] = e.p;
      const b = Math.min(...Object.values(now));
      if (e.t < since) { out[0] = { t: since, p: b }; continue; }
      if (out.length && out[out.length - 1].p === b) continue;
      out.push({ t: e.t, p: b });
    }
    return out;
  }
  // Product::scopeLowestPriceInDays: the current price is below a price seen in the N days before today.
  function lowestInDays(p, days) {
    const s = stats(p);
    if (s.best == null) return false;
    const from = startOfToday() - days * DAY, to = startOfToday();
    const prior = p.urls.flatMap(u => u.prices).filter(x => x.t >= from && x.t < to && x.p > 0);
    return prior.length > 0 && prior.some(x => s.best < x.p);
  }

  // ---------- PriceBuddy's alert rules (PriceCreatedListener, Product::shouldNotifyOnPrice, Url::shouldNotifyOnPrice) ----------
  const shortTitle = t => { const s = String(t || ""); return s.length > 60 ? s.slice(0, 57).trimEnd() + "…" : s; };
  function rulesFor(p, u, price, prevPrice, wasOut) {
    const out = [];
    const now = Date.now();
    const base = { t: now, pid: p.id, title: p.title, image: p.image, store: u.store, url: u.url, price, cur: u.cur, prev: prevPrice };
    if (p.notifyInStock && wasOut && u.availability !== "out") out.push({ ...base, kind: "stock", head: `Back in stock: ${shortTitle(p.title)} (${money(price, u.cur)})`, body: `${u.store} has ${shortTitle(p.title)} in stock again - ${money(price, u.cur)}` });
    if (u.availability === "out") return out; // PriceBuddy doesn't send price alerts for a listing that's out of stock
    const kindOf = prev => prev != null && price > prev ? "increase" : "drop";
    // Every change, up or down, from this store's previous price.
    if (p.notifyChange && prevPrice != null && Math.round(prevPrice * 100) !== Math.round(price * 100)) {
      const k = kindOf(prevPrice);
      out.push({ ...base, kind: k, head: `Price ${k}: ${shortTitle(p.title)} (${money(price, u.cur)})`, body: `${u.store} has had a price ${k} for ${shortTitle(p.title)} - ${money(price, u.cur)} (was ${money(prevPrice, u.cur)})` });
      return out;
    }
    let why = null;
    if (p.target > 0 && price <= p.target) why = `at or below your target of ${money(p.target, u.cur)}`;
    else if (p.percent > 0) {
      const firstPrice = p.urls.flatMap(x => x.prices).sort((a, b) => a.t - b.t)[0]?.p;
      if (firstPrice && price <= firstPrice - firstPrice * (p.percent / 100)) why = `${p.percent}% or more below the first price of ${money(firstPrice, u.cur)}`;
    }
    if (!why && p.lowestDays > 0) {
      const from = startOfToday() - p.lowestDays * DAY, to = startOfToday();
      const prior = p.urls.flatMap(x => x.prices).filter(x => x.t >= from && x.t < to && x.p > 0).map(x => x.p);
      if (prior.length && price < Math.min(...prior)) why = `the lowest price in ${periodName(p.lowestDays)}`;
    }
    // Only once per price: not again until the price has moved since the last alert.
    if (why && u.notified !== price) out.push({ ...base, kind: "drop", head: `Price drop: ${shortTitle(p.title)} (${money(price, u.cur)})`, body: `${u.store} has had a price drop for ${shortTitle(p.title)} - ${money(price, u.cur)}, ${why}` });
    return out;
  }
  const PERIODS = [[7, "Last week"], [30, "Last month"], [90, "Last 90 days"], [365, "Last year"]];
  const periodName = d => ({ 7: "a week", 30: "a month", 90: "90 days", 365: "a year" }[d] || `${d} days`);

  function sendAlert(a) {
    store.set(ALERTS_KEY, [a, ...alerts()].slice(0, 60));
    if (!("Notification" in window) || Notification.permission !== "granted") return;
    try {
      const n = new Notification(a.head, { body: a.body, icon: a.image || undefined, tag: `pb-${a.pid}` });
      n.onclick = () => { window.focus(); window.dispatchEvent(new CustomEvent("unitex-pricetrack-open", { detail: { id: a.pid } })); n.close(); };
    } catch {}
  }
  // Notifications are only asked for from a click (browsers ignore, or penalise, asking otherwise).
  const askNotifications = () => ("Notification" in window && Notification.permission === "default") ? Notification.requestPermission().catch(() => "default") : Promise.resolve(window.Notification?.permission);

  // Read one store page and record what it says.
  async function checkUrl(pid, urlId) {
    const d0 = load(), p0 = findProduct(d0, pid), u0 = p0?.urls.find(u => u.id === urlId);
    if (!u0) return null;
    let r, err = null;
    try { r = await readPage(u0.url); } catch (e) { err = friendlyError(e, u0.url); }
    let fired = [];
    mutate(d => {
      const p = findProduct(d, pid), u = p?.urls.find(x => x.id === urlId);
      if (!u) return;
      u.lastCheck = Date.now();
      if (err) { u.error = err; return; }
      u.error = null;
      const prev = lastPoint(u)?.p ?? null, wasOut = u.availability === "out";
      if (r.currency) u.cur = r.currency;
      u.availability = r.availability;
      if (!p.image && r.image) p.image = r.image;
      if ((!p.title || p.title === "Product") && r.title) p.title = r.title;
      // Product's "ignore prices below/above": a price outside them is a misread, not a real price.
      if ((p.ignoreBelow > 0 && r.price < p.ignoreBelow) || (p.ignoreAbove > 0 && r.price > p.ignoreAbove)) { u.error = `Ignored ${money(r.price, u.cur)} (outside the range you set)`; return; }
      const firstRead = !u.checks;
      u.checks = (u.checks || 0) + 1;
      recordPrice(u, r.price, u.lastCheck);
      // The first read of a page only sets the starting point (the search result's price may differ from the page's).
      if (firstRead || p.paused) return;
      fired = rulesFor(p, u, r.price, prev, wasOut);
      if (fired.some(a => a.kind !== "stock")) u.notified = r.price;
    });
    fired.forEach(sendAlert);
    return { error: err, price: r?.price, alerts: fired };
  }

  // ---------- background re-check ----------
  let running = null;
  async function checkTrackedPrices(opts = {}) {
    if (running) return running;
    if (!helperOk()) return { checked: 0, failed: 0, alerts: [], skipped: "Needs Unitex Helper" };
    const now = Date.now();
    // One tab at a time: another open Unitex tab checking within the last 2 minutes does it for all.
    if (!opts.force && now - (store.get(LOCK_KEY, 0) || 0) < 120000) return { checked: 0, failed: 0, alerts: [], skipped: "Another tab is checking" };
    store.set(LOCK_KEY, now);
    const due = [];
    for (const p of load().products) {
      if (p.paused && !opts.force) continue;
      if (opts.id && p.id !== opts.id) continue;
      for (const u of p.urls) if (opts.force || now - (u.lastCheck || 0) >= CHECK_EVERY) due.push([p.id, u.id]);
    }
    running = (async () => {
      const result = { checked: 0, failed: 0, alerts: [] };
      const queue = due.slice();
      const worker = async () => {
        while (queue.length) {
          const [pid, id] = queue.shift();
          const r = await checkUrl(pid, id).catch(e => ({ error: String(e) }));
          if (!r) continue;
          result.checked++;
          if (r.error) result.failed++;
          result.alerts.push(...(r.alerts || []));
          store.set(LOCK_KEY, Date.now());
        }
      };
      await Promise.all([worker(), worker()]);
      return result;
    })();
    try { return await running; } finally { running = null; }
  }
  // While Unitex is open: a check shortly after it opens, then every half hour (each page only once it's 6 hours old).
  const autoCheck = () => { if (load().products.length && helperOk()) checkTrackedPrices().catch(() => {}); };
  setTimeout(autoCheck, 8000);
  setInterval(autoCheck, 30 * 60000);

  // ---------- tracking a Unitex shopping card ----------
  function cardInfo(card) {
    const c = card || {}, inner = c.card || {};
    const url = c.url || inner.url;
    const priceText = c.price ?? inner.price;
    return { url, title: c.title || inner.name || "", image: c.image || c.thumb || inner.image || "", priceText,
      price: toFloat(priceText), store: c.store || inner.site || (c.via && !/Shopping$/.test(c.via) ? c.via : "") || "" };
  }
  async function trackPrice(card) {
    const info = cardInfo(card);
    if (!info.url || !/^https?:/.test(info.url)) throw new Error("This result has no store page to track");
    const host = hostOf(info.url);
    const res = mutate(d => {
      const hit = findByUrl(d, info.url);
      if (hit) return { status: "exists", id: hit.p.id, urlId: hit.u.id };
      const u = newUrl(info.url, info.store && !/^(Google|Bing) Shopping$/.test(info.store) ? info.store : storeName(info.url), info.price, currencyOf(info.priceText, host));
      // The same product at another store (a close title): its page joins that product.
      let best = null, score = 0;
      for (const p of d.products) {
        if (p.urls.some(x => hostOf(x.url) === host)) continue;
        const s = similar(p.title, info.title);
        if (s > score) { score = s; best = p; }
      }
      if (best && score >= 0.7) { best.urls.push(u); if (!best.image && info.image) best.image = info.image; return { status: "added-url", id: best.id, urlId: u.id }; }
      const p = newProduct(info.title, info.image);
      p.urls.push(u);
      d.products.unshift(p);
      return { status: "new", id: p.id, urlId: u.id };
    });
    if (res.status !== "exists" && helperOk()) checkUrl(res.id, res.urlId).catch(() => {});
    const product = findProduct(load(), res.id);
    return { status: res.status, id: res.id, title: product?.title };
  }
  function untrackUrl(url) {
    mutate(d => {
      const hit = findByUrl(d, url);
      if (!hit) return;
      hit.p.urls = hit.p.urls.filter(u => u !== hit.u);
      if (!hit.p.urls.length) d.products = d.products.filter(p => p !== hit.p);
    });
  }

  function trackButton(card) {
    const info = cardInfo(card);
    const b = el("button", { type: "button", className: "pb-track" });
    b.dataset.pbUrl = info.url || "";
    b._pbCard = card;
    paintTrack(b);
    b.addEventListener("click", async e => {
      e.preventDefault(); e.stopPropagation();
      if (b.disabled) return;
      const hit = findByUrl(load(), info.url || "");
      if (hit) {
        if (hit.u.prices.length > 1 && !confirm(`Stop tracking ${hit.u.store}'s price for “${shortTitle(hit.p.title)}”? Its price history goes too.`)) return;
        untrackUrl(info.url);
        return;
      }
      b.disabled = true;
      askNotifications();
      try { await trackPrice(card); } catch (err) { b.textContent = "Can't track"; b.title = String(err.message || err); setTimeout(() => paintTrack(b), 2500); }
      b.disabled = false;
      paintTrack(b);
    });
    return b;
  }
  function paintTrack(b) {
    const on = !!(b.dataset.pbUrl && findByUrl(load(), b.dataset.pbUrl));
    b.classList.toggle("pb-on", on);
    b.textContent = on ? "Tracking ✓" : "Track price";
    b.title = on ? "Unitex checks this price every few hours. Click to stop tracking." : "Watch this price and get an alert when it drops";
    b.setAttribute("aria-pressed", String(on));
  }
  window.addEventListener(CHANGE_EVENT, () => document.querySelectorAll(".pb-track").forEach(paintTrack));

  // ---------- drawing: inline SVG ----------
  const NS = "http://www.w3.org/2000/svg";
  const svg = (tag, attrs = {}, ...kids) => { const n = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) if (v != null) n.setAttribute(k, v); n.append(...kids.filter(Boolean)); return n; };
  const stepPath = (pts, x, y, endT) => {
    if (!pts.length) return "";
    let d = `M${x(pts[0].t).toFixed(1)},${y(pts[0].p).toFixed(1)}`;
    for (let i = 1; i < pts.length; i++) d += `H${x(pts[i].t).toFixed(1)}V${y(pts[i].p).toFixed(1)}`;
    return d + `H${x(endT).toFixed(1)}`;
  };
  function sparkline(p) {
    const since = Date.now() - 90 * DAY;
    const pts = bestSeries(p, since);
    const W = 120, H = 34;
    const box = svg("svg", { viewBox: `0 0 ${W} ${H}`, class: "pb-spark", role: "img", ariaLabel: "Best price, last 90 days", preserveAspectRatio: "none" });
    if (pts.length < 1) return box;
    const t0 = Math.min(pts[0].t, Date.now() - DAY), t1 = Date.now();
    const lo = Math.min(...pts.map(x => x.p)), hi = Math.max(...pts.map(x => x.p));
    const x = t => 2 + (W - 4) * (t - t0) / Math.max(1, t1 - t0);
    const y = v => hi === lo ? H / 2 : 3 + (H - 6) * (1 - (v - lo) / (hi - lo));
    box.append(svg("path", { d: stepPath(pts, x, y, t1), class: "pb-spark-line", "vector-effect": "non-scaling-stroke" }));
    return box;
  }
  // The product's price history: one step line per store, a target line, and a hover readout.
  function historyChart(p, width) {
    const series = p.urls.filter(u => u.prices.length).map((u, i) => ({ u, i: Math.min(i, 7), pts: u.prices }));
    const wrap = el("div", { className: "pb-chart" });
    if (!series.length) { wrap.append(el("p", { className: "pb-muted", textContent: "No prices yet. They show here after the first check." })); return wrap; }
    // Drawn at the width it gets, so its text stays readable on a phone.
    const W = Math.round(Math.max(300, Math.min(760, (width || 640) - 30))), H = W < 480 ? 200 : 230, L = 62, R = 12, T = 14, B = 26;
    const all = series.flatMap(s => s.pts);
    const t1 = Date.now(), t0 = Math.min(...all.map(x => x.t), t1 - DAY);
    let lo = Math.min(...all.map(x => x.p)), hi = Math.max(...all.map(x => x.p));
    if (p.target > 0) { lo = Math.min(lo, p.target); hi = Math.max(hi, p.target); }
    if (hi === lo) { lo = lo * 0.95; hi = hi * 1.05 || 1; }
    const pad = (hi - lo) * 0.08; lo = Math.max(0, lo - pad); hi += pad;
    const x = t => L + (W - L - R) * (t - t0) / Math.max(1, t1 - t0);
    const y = v => T + (H - T - B) * (1 - (v - lo) / (hi - lo));
    const cur = series[0].u.cur;
    const g = svg("svg", { viewBox: `0 0 ${W} ${H}`, class: "pb-chart-svg", role: "img", ariaLabel: `Price history for ${p.title}` });
    for (let k = 0; k <= 3; k++) {
      const v = lo + (hi - lo) * k / 3;
      g.append(svg("line", { x1: L, x2: W - R, y1: y(v), y2: y(v), class: "pb-grid" }), svg("text", { x: L - 6, y: y(v) + 4, class: "pb-axis", "text-anchor": "end" }, document.createTextNode(money(v, cur))));
    }
    const dateText = t => new Date(t).toLocaleDateString(undefined, { day: "numeric", month: "short" });
    g.append(svg("text", { x: L, y: H - 6, class: "pb-axis" }, document.createTextNode(dateText(t0))), svg("text", { x: W - R, y: H - 6, class: "pb-axis", "text-anchor": "end" }, document.createTextNode("Today")));
    if (p.target > 0) g.append(svg("line", { x1: L, x2: W - R, y1: y(p.target), y2: y(p.target), class: "pb-target-line" }), svg("text", { x: W - R, y: y(p.target) - 5, class: "pb-axis", "text-anchor": "end" }, document.createTextNode(`Target ${money(p.target, cur)}`)));
    for (const s of series) {
      g.append(svg("path", { d: stepPath(s.pts, x, y, t1), class: `pb-line pb-s${s.i + 1}` }));
      const last = s.pts[s.pts.length - 1];
      g.append(svg("circle", { cx: x(t1), cy: y(last.p), r: 4, class: `pb-dot pb-s${s.i + 1}` }));
    }
    const cross = svg("line", { y1: T, y2: H - B, class: "pb-cross", visibility: "hidden" });
    g.append(cross);
    const tip = el("div", { className: "pb-tip", hidden: true });
    const priceAt = (pts, t) => { let v = null; for (const q of pts) { if (q.t <= t) v = q.p; else break; } return v; };
    const move = e => {
      const r = g.getBoundingClientRect();
      const px = (e.clientX - r.left) * W / r.width;
      if (px < L || px > W - R) { leave(); return; }
      const t = t0 + (px - L) / (W - L - R) * (t1 - t0);
      cross.setAttribute("x1", px); cross.setAttribute("x2", px); cross.setAttribute("visibility", "visible");
      fill(tip, el("strong", { textContent: new Date(t).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) }),
        ...series.map(s => { const v = priceAt(s.pts, t); return el("div", { className: "pb-tip-row" }, el("i", { className: `pb-key pb-s${s.i + 1}` }), el("span", { textContent: s.u.store }), el("b", { textContent: v == null ? "—" : money(v, s.u.cur) })); }));
      tip.hidden = false;
      const left = (e.clientX - r.left);
      tip.style.left = `${Math.min(Math.max(left + 12, 0), r.width - 180)}px`;
      tip.style.top = `${Math.max(0, e.clientY - r.top - 20)}px`;
    };
    const leave = () => { cross.setAttribute("visibility", "hidden"); tip.hidden = true; };
    g.addEventListener("pointermove", move);
    g.addEventListener("pointerleave", leave);
    const legend = series.length > 1 ? el("div", { className: "pb-legend" }, ...series.map(s => el("span", {}, el("i", { className: `pb-key pb-s${s.i + 1}` }), s.u.store))) : null;
    wrap.append(g, tip);
    return el("div", {}, legend, wrap);
  }

  // ---------- the dashboard ----------
  const ago = t => {
    if (!t) return "never";
    const s = (Date.now() - t) / 1000;
    if (s < 60) return "just now";
    if (s < 3600) return `${Math.floor(s / 60)} min ago`;
    if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
    return `${Math.floor(s / 86400)} d ago`;
  };
  const btn = (text, onclick, cls = "") => el("button", { type: "button", className: `pb-btn ${cls}`.trim(), textContent: text, onclick });
  const changeBadge = (change, cur) => change == null || Math.abs(change) < 0.005 ? null
    : el("span", { className: `pb-badge ${change < 0 ? "pb-down" : "pb-up"}`, textContent: `${change < 0 ? "▼" : "▲"} ${money(Math.abs(change), cur)}`, title: "Change since the previous price" });
  const TREND = { lowest: ["Lowest recorded", "pb-good"], down: ["Below average", "pb-warn"], up: ["Above average", "pb-bad"] };
  const trendBadge = s => {
    const t = TREND[s.trend];
    if (t) return el("span", { className: `pb-badge ${t[1]}`, textContent: s.trend === "lowest" ? "★ " + t[0] : t[0] });
    return null;
  };
  const vsLowest = s => s.best != null && s.lowest != null && s.best > s.lowest + 0.005 ? el("span", { className: "pb-badge pb-plain", textContent: `+${Math.round((s.best - s.lowest) / s.lowest * 100)}% vs lowest`, title: `Lowest ever ${money(s.lowest, s.cur)}` }) : null;
  const pic = (src, cls) => src ? el("img", { className: cls, src, alt: "", loading: "lazy", referrerPolicy: "no-referrer", onerror() { this.replaceWith(el("div", { className: cls + " pb-noimg", textContent: "🛍" })); } }) : el("div", { className: cls + " pb-noimg", textContent: "🛍" });

  function helperNotice() {
    if (helperOk()) return null;
    return el("div", { className: "pb-notice" }, el("span", { textContent: "Price checks need Unitex Helper. Your tracked products and their price history stay here, and prices update once it's installed. " }), el("a", { href: "install.html", textContent: "Install" }));
  }
  function notifyControl() {
    if (!("Notification" in window)) return el("span", { className: "pb-muted", textContent: "This browser can't show alerts; they're listed below instead." });
    const perm = Notification.permission;
    if (perm === "granted") return el("span", { className: "pb-pill pb-good", textContent: "🔔 Alerts on" });
    if (perm === "denied") return el("span", { className: "pb-muted", textContent: "🔕 Alerts are blocked in this browser's site settings; they're listed below instead." });
    return btn("🔔 Turn on alerts", async function () { await askNotifications(); window.dispatchEvent(new CustomEvent(CHANGE_EVENT)); });
  }

  // Adding a product (or another store) by pasting a store page's address.
  function urlAdder(label, onAdd, setNote) {
    const input = el("input", { type: "url", className: "pb-input", placeholder: "Paste a store page address (https://…)", inputMode: "url", ariaLabel: label });
    const msg = el("div", { className: "pb-msg", role: "status" });
    const go = btn(label, null, "pb-primary");
    const form = el("form", { className: "pb-adder", onsubmit: async e => {
      e.preventDefault();
      const url = input.value.trim();
      if (!/^https?:\/\/[^\s]+\.[^\s]+/.test(url)) { msg.textContent = "That doesn't look like a web address."; return; }
      if (findByUrl(load(), url)) { msg.textContent = "You're already tracking that page."; return; }
      if (!helperOk()) { fill(msg, "Reading a store page needs Unitex Helper — ", el("a", { href: "install.html", textContent: "Install" })); return; }
      go.disabled = true; msg.textContent = `Reading ${storeName(url)}'s page…`;
      askNotifications();
      try {
        const r = await readPage(url);
        input.value = "";
        setNote(`Added: ${money(r.price, r.currency)} at ${storeName(url)}.`);
        onAdd(url, r);
      } catch (err) { msg.textContent = friendlyError(err, url); }
      go.disabled = false;
    } }, input, go);
    go.type = "submit";
    return el("div", {}, form, msg);
  }

  function renderPriceTracker(host) {
    if (!host) return;
    host.classList.add("pb-root");
    const ui = { view: "list", pid: null, q: "", tag: "", lowest: 0, sort: "added", busy: false, note: "" };
    try { Object.assign(ui, JSON.parse(sessionStorage.getItem("unitex.pricetrack.ui") || "{}"), { busy: false, note: "" }); } catch {}
    const remember = () => { try { sessionStorage.setItem("unitex.pricetrack.ui", JSON.stringify({ q: ui.q, tag: ui.tag, lowest: ui.lowest, sort: ui.sort, view: ui.view, pid: ui.pid })); } catch {} };
    const draw = () => {
      const d = load();
      const p = ui.view === "product" && findProduct(d, ui.pid);
      // Keep focus and typing in the search box across redraws.
      const typing = document.activeElement?.classList?.contains("pb-search") ? document.activeElement.selectionStart : null;
      fill(host, p ? productPage(p) : listPage(d));
      if (typing != null) { const s = host.querySelector(".pb-search"); s?.focus(); try { s?.setSelectionRange(typing, typing); } catch {} }
      remember();
    };
    const open = e => { ui.view = "product"; ui.pid = e.detail?.id; draw(); host.scrollIntoView?.({ block: "start" }); };
    const checkNow = async id => {
      if (!helperOk()) { ui.note = "Price checks need Unitex Helper."; draw(); return; }
      ui.busy = true; ui.note = "Checking prices…"; draw();
      const r = await checkTrackedPrices({ force: true, id }).catch(e => ({ checked: 0, failed: 0, alerts: [], skipped: String(e) }));
      ui.busy = false;
      ui.note = r.skipped ? r.skipped : `Checked ${r.checked} page${r.checked === 1 ? "" : "s"}${r.failed ? `, ${r.failed} couldn't be read` : ""}${r.alerts.length ? `, ${r.alerts.length} alert${r.alerts.length === 1 ? "" : "s"}` : ""}.`;
      draw();
    };

    function listPage(d) {
      const all = d.products;
      const tags = [...new Set(all.flatMap(p => p.tags || []))].sort();
      if (ui.tag && !tags.includes(ui.tag)) ui.tag = "";
      const q = ui.q.trim().toLowerCase();
      let list = all.filter(p => (!ui.tag || (p.tags || []).includes(ui.tag)) && (!q || p.title.toLowerCase().includes(q) || p.urls.some(u => u.store.toLowerCase().includes(q))) && (!ui.lowest || lowestInDays(p, ui.lowest)));
      const st = new Map(list.map(p => [p.id, stats(p)]));
      const by = {
        added: (a, b) => b.created - a.created,
        price: (a, b) => (st.get(a.id).best ?? Infinity) - (st.get(b.id).best ?? Infinity),
        drop: (a, b) => (st.get(a.id).change ?? 0) - (st.get(b.id).change ?? 0),
        name: (a, b) => a.title.localeCompare(b.title),
      };
      list = list.slice().sort(by[ui.sort] || by.added);
      const totalStores = all.reduce((n, p) => n + p.urls.length, 0);
      const lastCheck = Math.max(0, ...all.flatMap(p => p.urls.map(u => u.lastCheck || 0)));
      const head = el("div", { className: "pb-head" },
        el("div", {}, el("h2", { className: "pb-h", textContent: "Price tracker" }),
          el("p", { className: "pb-muted", textContent: all.length ? `${all.length} product${all.length === 1 ? "" : "s"} · ${totalStores} store page${totalStores === 1 ? "" : "s"} · checked ${ago(lastCheck)}` : "Track a product's price across stores and get an alert when it drops." })),
        el("div", { className: "pb-actions" }, all.length ? btn(ui.busy ? "Checking…" : "↻ Check prices now", () => checkNow(), ui.busy ? "pb-busy" : "") : null, notifyControl()));
      const adder = urlAdder("Track", (url, r) => mutate(dd => {
        const p = newProduct(r.title, r.image);
        const u = newUrl(url, storeName(url), 0, r.currency);
        u.availability = r.availability; u.lastCheck = Date.now(); u.checks = 1;
        recordPrice(u, r.price, u.lastCheck);
        p.urls.push(u); dd.products.unshift(p);
      }), t => { ui.note = t; });
      const filters = all.length ? el("div", { className: "pb-filters" },
        el("input", { type: "search", className: "pb-input pb-search", placeholder: "Search your products", value: ui.q, ariaLabel: "Search your products", oninput: e => { ui.q = e.target.value; draw(); } }),
        el("label", { className: "pb-select" }, el("span", { textContent: "Current price is lowest in" }),
          el("select", { onchange: e => { ui.lowest = +e.target.value; draw(); } }, el("option", { value: "0", textContent: "All time", selected: !ui.lowest }), ...PERIODS.map(([v, t]) => el("option", { value: v, textContent: t, selected: ui.lowest === v })))),
        el("label", { className: "pb-select" }, el("span", { textContent: "Sort" }),
          el("select", { onchange: e => { ui.sort = e.target.value; draw(); } }, ...[["added", "Recently added"], ["price", "Best price"], ["drop", "Biggest drop"], ["name", "Name"]].map(([v, t]) => el("option", { value: v, textContent: t, selected: ui.sort === v }))))) : null;
      const tagRow = tags.length ? el("div", { className: "pb-tags" }, ...["", ...tags].map(t => el("button", { type: "button", className: `pb-chip${ui.tag === t ? " pb-active" : ""}`, textContent: t || "All", onclick: () => { ui.tag = t; draw(); } }))) : null;
      const rows = list.map(p => productRow(p, st.get(p.id)));
      const empty = !all.length ? el("div", { className: "pb-empty" }, el("p", { textContent: "No tracked products yet." }), el("p", { className: "pb-muted", textContent: "Press “Track price” on a Shopping result, or paste a store page's address above." }))
        : !list.length ? el("p", { className: "pb-empty pb-muted", textContent: "Nothing matches these filters." }) : null;
      return el("div", { className: "pb-page" }, head, helperNotice(), ui.note && el("p", { className: "pb-msg", role: "status", textContent: ui.note }), adder, filters, tagRow, empty, el("div", { className: "pb-list" }, ...rows), alertsBox());
    }

    function productRow(p, s) {
      return el("button", { type: "button", className: "pb-row", onclick: () => { ui.view = "product"; ui.pid = p.id; draw(); host.scrollIntoView?.({ block: "start" }); } },
        pic(p.image, "pb-thumb"),
        el("div", { className: "pb-row-main" },
          el("div", { className: "pb-row-store", textContent: s.bestU ? `${s.bestU.store}${s.stores > 1 ? ` · ${s.stores} stores` : ""}` : `${s.stores} store${s.stores === 1 ? "" : "s"}` }),
          el("div", { className: "pb-row-title", textContent: p.title }),
          el("div", { className: "pb-badges" }, changeBadge(s.change, s.cur), trendBadge(s), vsLowest(s),
            p.target > 0 && el("span", { className: `pb-badge ${s.best != null && s.best <= p.target ? "pb-good" : "pb-plain"}`, textContent: `Target ${money(p.target, s.cur)}` }),
            s.bestU?.availability === "out" && el("span", { className: "pb-badge pb-bad", textContent: "Out of stock" }),
            s.errors > 0 && el("span", { className: "pb-badge pb-warn", textContent: `⚠ ${s.errors} couldn't be read` }),
            p.paused && el("span", { className: "pb-badge pb-plain", textContent: "Paused" }),
            ...(p.tags || []).map(t => el("span", { className: "pb-badge pb-tag", textContent: t })))),
        el("div", { className: "pb-row-side" }, el("div", { className: "pb-price", textContent: money(s.best, s.cur) }), sparkline(p)));
    }

    function alertsBox() {
      const list = alerts();
      if (!list.length) return null;
      return el("details", { className: "pb-alerts" }, el("summary", { textContent: `Alerts (${list.length})` }),
        el("ul", {}, ...list.slice(0, 30).map(a => el("li", {}, el("button", { type: "button", className: "pb-link", textContent: a.head, onclick: () => { ui.view = "product"; ui.pid = a.pid; draw(); } }), el("span", { className: "pb-muted", textContent: ` · ${ago(a.t)}` })))),
        btn("Clear alerts", () => { store.set(ALERTS_KEY, []); draw(); }, "pb-small"));
    }

    function productPage(p) {
      const s = stats(p);
      const back = btn("← All products", () => { ui.view = "list"; ui.pid = null; draw(); }, "pb-small");
      const top = el("div", { className: "pb-prod-head" }, pic(p.image, "pb-hero-img"),
        el("div", { className: "pb-prod-info" },
          el("h2", { className: "pb-h", textContent: p.title }),
          el("div", { className: "pb-best" }, el("span", { className: "pb-price pb-big", textContent: money(s.best, s.cur) }), s.bestU && el("span", { className: "pb-muted", textContent: ` at ${s.bestU.store}` })),
          el("div", { className: "pb-badges" }, changeBadge(s.change, s.cur), trendBadge(s), vsLowest(s)),
          el("div", { className: "pb-actions" }, s.bestU && el("a", { className: "pb-btn pb-primary", href: s.bestU.url, target: "_blank", rel: "noopener", textContent: `Buy at ${s.bestU.store}` }), btn(ui.busy ? "Checking…" : "↻ Check now", () => checkNow(p.id), ui.busy ? "pb-busy" : ""))));
      const statsRow = el("div", { className: "pb-stats" }, ...[["Lowest", s.lowest], ["Average", s.avg], ["Highest", s.highest]].map(([k, v]) => el("div", { className: "pb-stat" }, el("span", { textContent: k }), el("b", { textContent: money(v, s.cur) }))),
        el("div", { className: "pb-stat" }, el("span", { textContent: "Tracking since" }), el("b", { textContent: new Date(p.created).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) })));
      const storesTable = el("div", { className: "pb-stores" }, ...p.urls.map((u, i) => {
        const last = lastPoint(u), prev = u.prices.length ? previousDistinct(u) : null;
        const lo = u.prices.length ? Math.min(...u.prices.map(x => x.p)) : null;
        return el("div", { className: "pb-store" },
          el("div", { className: "pb-store-main" },
            el("div", { className: "pb-store-name" }, el("i", { className: `pb-key pb-s${Math.min(i, 7) + 1}` }), el("a", { href: u.url, target: "_blank", rel: "noopener", textContent: u.store })),
            el("div", { className: "pb-muted pb-small-text", textContent: `${bareHost(u.url)} · checked ${ago(u.lastCheck)}${lo != null ? ` · lowest ${money(lo, u.cur)}` : ""}` }),
            u.error && (/^Needs Unitex Helper/.test(u.error) ? el("div", { className: "pb-err" }, "⚠ Needs Unitex Helper — ", el("a", { href: "install.html", textContent: "Install" })) : el("div", { className: "pb-err", textContent: `⚠ ${u.error}` })),
            u.availability === "out" && el("div", { className: "pb-err", textContent: "Out of stock" })),
          el("div", { className: "pb-store-side" }, el("b", { className: "pb-price", textContent: last ? money(last.p, u.cur) : "—" }), changeBadge(last && prev ? last.p - prev.p : null, u.cur),
            btn("Remove", () => { if (!confirm(`Remove ${u.store} from this product?`)) return; mutate(d => { const pp = findProduct(d, p.id); if (pp) pp.urls = pp.urls.filter(x => x.id !== u.id); }); }, "pb-small pb-quiet")));
      }));
      const adder = urlAdder("Add store", (url, r) => mutate(d => {
        const pp = findProduct(d, p.id);
        if (!pp) return;
        const u = newUrl(url, storeName(url), 0, r.currency);
        u.availability = r.availability; u.lastCheck = Date.now(); u.checks = 1;
        recordPrice(u, r.price, u.lastCheck);
        pp.urls.push(u);
        if (!pp.image && r.image) pp.image = r.image;
      }), t => { ui.note = t; });
      return el("div", { className: "pb-page" }, back, helperNotice(), ui.note && el("p", { className: "pb-msg", role: "status", textContent: ui.note }), top, statsRow,
        el("section", { className: "pb-section" }, el("h3", { textContent: "Price history" }), historyChart(p, host.clientWidth)),
        el("section", { className: "pb-section" }, el("h3", { textContent: `Stores (${p.urls.length})` }), storesTable, el("p", { className: "pb-muted pb-small-text", textContent: "Add the same product at another store:" }), adder),
        el("section", { className: "pb-section" }, el("h3", { textContent: "Alerts and settings" }), settingsForm(p)));
    }

    function settingsForm(p) {
      const num = v => { const n = toFloat(v); return n > 0 ? n : null; };
      const f = { title: p.title, tags: (p.tags || []).join(", "), target: p.target ?? "", percent: p.percent ?? "", lowestDays: p.lowestDays || 0, notifyChange: !!p.notifyChange, notifyInStock: !!p.notifyInStock, ignoreBelow: p.ignoreBelow ?? "", ignoreAbove: p.ignoreAbove ?? "", paused: !!p.paused };
      const field = (label, input, help) => el("label", { className: "pb-field" }, el("span", { className: "pb-label", textContent: label }), input, help && el("span", { className: "pb-help", textContent: help }));
      const text = (k, props = {}) => el("input", { className: "pb-input", value: f[k], oninput: e => { f[k] = e.target.value; }, ...props });
      const check = (k, label) => el("label", { className: "pb-check" }, el("input", { type: "checkbox", checked: f[k], onchange: e => { f[k] = e.target.checked; } }), el("span", { textContent: label }));
      const saved = el("span", { className: "pb-muted", role: "status" });
      return el("form", { className: "pb-form", onsubmit: e => {
        e.preventDefault();
        mutate(d => {
          const pp = findProduct(d, p.id);
          if (!pp) return;
          pp.title = f.title.trim() || pp.title;
          pp.tags = [...new Set(f.tags.split(",").map(t => t.trim()).filter(Boolean))].slice(0, 12);
          pp.target = num(f.target); pp.percent = num(f.percent) && Math.min(99, num(f.percent));
          pp.lowestDays = +f.lowestDays || 0; pp.notifyChange = f.notifyChange; pp.notifyInStock = f.notifyInStock;
          pp.ignoreBelow = num(f.ignoreBelow); pp.ignoreAbove = num(f.ignoreAbove); pp.paused = f.paused;
        });
        askNotifications();
        ui.note = "Saved ✓"; draw();
      } },
        field("Name", text("title", { maxLength: 240 })),
        field("Tags", text("tags", { placeholder: "e.g. Christmas, Kitchen" }), "Separate tags with commas."),
        el("div", { className: "pb-grid2" },
          field("Target price", text("target", { inputMode: "decimal", placeholder: "e.g. 199" }), "Alert when any store is at or below this."),
          field("Drop from first price (%)", text("percent", { inputMode: "decimal", placeholder: "e.g. 10" }), "Alert when the price is this much below the first price seen.")),
        field("Alert when it's the lowest price in", el("select", { className: "pb-input", onchange: e => { f.lowestDays = +e.target.value; } }, el("option", { value: "0", textContent: "Off", selected: !f.lowestDays }), ...PERIODS.map(([v, t]) => el("option", { value: v, textContent: t.replace(/^Last /, "the last ").replace(/^the last week$/, "the last week"), selected: f.lowestDays === v })))),
        check("notifyChange", "Alert on every price change, up or down"),
        check("notifyInStock", "Alert when it's back in stock"),
        el("div", { className: "pb-grid2" },
          field("Ignore prices below", text("ignoreBelow", { inputMode: "decimal" }), "A price outside this range is treated as a misread."),
          field("Ignore prices above", text("ignoreAbove", { inputMode: "decimal" }))),
        check("paused", "Pause checking this product"),
        el("div", { className: "pb-actions" }, el("button", { type: "submit", className: "pb-btn pb-primary", textContent: "Save" }), saved,
          btn("Delete product", () => { if (!confirm(`Delete “${shortTitle(p.title)}” and its price history?`)) return; mutate(d => { d.products = d.products.filter(x => x.id !== p.id); }); ui.view = "list"; ui.pid = null; draw(); }, "pb-danger")));
    }

    // A change from elsewhere (a background check, another tab) waits while you're typing in a form.
    const editing = () => { const a = document.activeElement; return a && host.contains(a) && !!a.closest(".pb-form, .pb-adder"); };
    const changed = () => { if (!host.isConnected) { window.removeEventListener(CHANGE_EVENT, changed); window.removeEventListener("unitex-pricetrack-open", open); return; } if (editing()) host._pbPending = true; else draw(); };
    if (!host._pbFocus) { host._pbFocus = true; host.addEventListener("focusout", () => setTimeout(() => { if (host._pbPending) { host._pbPending = false; host._pbDraw?.(); } }, 0)); }
    if (host._pbDraw) { window.removeEventListener(CHANGE_EVENT, host._pbDraw); window.removeEventListener("unitex-pricetrack-open", host._pbOpen); }
    host._pbDraw = changed; host._pbOpen = open;
    window.addEventListener(CHANGE_EVENT, changed);
    window.addEventListener("unitex-pricetrack-open", open);
    draw();
  }

  window.renderPriceTracker = renderPriceTracker;
  window.trackPrice = trackPrice;
  window.trackButton = trackButton;
  window.checkTrackedPrices = checkTrackedPrices;
  // For tests and for Unitex's own use: the page reader (not a global name of its own).
  renderPriceTracker.parse = parse;
})();
