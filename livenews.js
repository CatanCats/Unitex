// Live news for the home page, read straight from the news engines and the news websites in your
// browser every time the page opens (and every few minutes after): Google News, Bing News and
// Yahoo News, plus each section's news websites' own feeds (listed in scripts/feeds.json). The same
// story from several places becomes one tile that says which ones found it.
// These feeds don't let other websites read them, so they come through Unitex Helper, or through a
// public feed relay when the helper can't. GDELT, Reddit and Hacker News are read directly.

const NEWS_REFRESH_MS = 3 * 60 * 1000;
const GN = { AU: ["en-AU", "AU"], NZ: ["en-NZ", "NZ"], UK: ["en-GB", "GB"], US: ["en-US", "US"], CA: ["en-CA", "CA"], "*": ["en-US", "US"] };
const gnParams = () => { const [hl, gl] = GN[regionId] || GN["*"]; return `hl=${hl}&gl=${gl}&ceid=${gl}:${hl.split("-")[0]}`; };

// Each section: Google News topic, Bing News search, Yahoo News feed, and words for GDELT / Reddit.
const NEWS_SECTIONS = [
  { id: "top", name: "Top", google: "", bing: "top stories", yahoo: "https://www.yahoo.com/news/rss", gdelt: "(world OR breaking OR news)", reddit: "worldnews+news", feeds: "top" },
  { id: "world", name: "World", google: "WORLD", bing: "world news", yahoo: "https://www.yahoo.com/news/rss/world", gdelt: "(world OR international)", reddit: "worldnews", feeds: "world" },
  // Corruption, leaks and press freedom, only from the websites that dig them up (no news engines). They publish
  // slowly, so their stories stay for 90 days and every website's newest comes before anyone's second.
  { id: "corruption", name: "Corruption", feeds: "corruption", only: true, days: 90 },
  { id: "business", name: "Business", google: "BUSINESS", bing: "business news", yahoo: "https://finance.yahoo.com/news/rssindex", gdelt: "(business OR economy OR markets)", reddit: "business+economics", feeds: "business" },
  { id: "tech", name: "Tech", google: "TECHNOLOGY", bing: "technology news", yahoo: "https://www.yahoo.com/tech/rss", gdelt: "technology", reddit: "technology", hn: true, feeds: "tech" },
  { id: "science", name: "Science", google: "SCIENCE", bing: "science news", yahoo: "https://www.yahoo.com/news/rss/science", gdelt: "science", reddit: "science", feeds: "science" },
  { id: "sport", name: "Sport", google: "SPORTS", bing: "sports news", yahoo: "https://sports.yahoo.com/rss/", gdelt: "(sport OR football OR cricket OR basketball)", reddit: "sports", feeds: "sport" },
  { id: "culture", name: "Culture", google: "ENTERTAINMENT", bing: "entertainment news", yahoo: "https://www.yahoo.com/entertainment/rss", gdelt: "(film OR music OR entertainment)", reddit: "entertainment+movies+music", feeds: "culture" },
  { id: "opensource", name: "Open source", googleSearch: "open source software", bing: "open source software", gdelt: "\"open source\"", reddit: "opensource+linux", hn: true, feeds: "opensource" },
];

// ---------- reading feeds ----------

const xmlText = (node, ...names) => { for (const n of names) { const e = node.getElementsByTagName(n)[0]; if (e?.textContent.trim()) return e.textContent.trim(); } return ""; };
const stripTags = s => new DOMParser().parseFromString(s || "", "text/html").body.textContent.replace(/\s+/g, " ").trim();
const cut = (s, n) => s.length > n ? s.slice(0, n).replace(/\s+\S*$/, "") + "…" : s;
// Logos, tracking pixels and avatars are not story pictures.
const BAD_IMG = /logo|favicon|placeholder|default[-_.]|pixel|feedburner|emoji|gravatar|spacer|avatar|1x1|blank\.(gif|png)/i;
const hostOf = u => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return ""; } };

function parseFeed(xml, via, fallbackSource) {
  const doc = new DOMParser().parseFromString(xml, "text/xml");
  if (doc.getElementsByTagName("parsererror").length && !doc.getElementsByTagName("item").length) throw new Error("not a news feed (maybe a bot check)");
  const nodes = [...doc.getElementsByTagName("item"), ...doc.getElementsByTagName("entry")];
  return nodes.slice(0, 25).map(n => {
    let title = stripTags(xmlText(n, "title"));
    let link = xmlText(n, "link") || n.getElementsByTagName("link")[0]?.getAttribute("href") || "";
    // Mastodon posts have no title: the post's words are the title, and the link is the article it shares.
    if (!title) {
      const html = xmlText(n, "description", "content");
      title = cut(stripTags(html).replace(/#\w+/g, "").replace(/https?:\/\/\S+/g, "").replace(/\s+/g, " ").trim(), 140);
      const out = [...html.matchAll(/href="(https?:\/\/[^"]+)"/g)].map(m => m[1]).find(u => hostOf(u) !== hostOf(link) && !/\/tags?\/|\/@/.test(u));
      if (out) link = out;
    }
    // Bing wraps links: bing.com/news/apiclick.aspx?url=<the article>
    try { const u = new URL(link); if (u.hostname.endsWith("bing.com") && u.searchParams.get("url")) link = u.searchParams.get("url"); } catch {}
    // The Juice Media's titles share their first half, which would read as one story (storyKey drops what's after "|").
    title = title.replace(/^(Honest Government Ad)\s*\|\s*/i, "$1: ");
    const srcEl = n.getElementsByTagName("source")[0];
    const outlet = xmlText(n, "News:Source") || srcEl?.textContent.trim() || fallbackSource;
    if (outlet && title.endsWith(" - " + outlet)) title = title.slice(0, -outlet.length - 3);
    const descHtml = xmlText(n, "description", "summary", "content", "content:encoded");
    // The biggest picture the feed offers (The Guardian lists 140px and 460px), not just the first.
    const media = [...n.getElementsByTagName("media:content"), ...n.getElementsByTagName("media:thumbnail")].filter(e => e.getAttribute("url") && !/video|audio/.test(e.getAttribute("medium") || e.getAttribute("type") || ""))
      .sort((a, b) => (+b.getAttribute("width") || 0) - (+a.getAttribute("width") || 0));
    const img = media[0]?.getAttribute("url")
      || [...n.getElementsByTagName("enclosure")].find(e => /^image\//.test(e.getAttribute("type") || ""))?.getAttribute("url")
      || n.getElementsByTagName("News:Image")[0]?.textContent.trim() || descHtml.match(/<img[^>]+src="([^"]+)"/)?.[1];
    const goodImg = img && !BAD_IMG.test(img) ? img.replace(/^(https:\/\/[^/]*bing\.(?:com|net)\/th\?id=[^&]+).*$/, "$1&w=640&h=360") : null;
    const when = Math.min(Date.parse(xmlText(n, "pubDate", "published", "updated", "dc:date")), Date.now()); // a wrong time zone can't put a story in the future
    let domain = hostOf(link);
    if (domain.endsWith("news.google.com")) domain = hostOf(srcEl?.getAttribute("url") || "") || domain;
    const summary = via === "Google News" ? "" : cut(stripTags(descHtml), 220);
    return title && /^https?:/.test(link) && { title, url: link, source: outlet || domain, domain, via: [via], published: when ? Math.floor(when / 1000) : null, image: goodImg && /^https?:|^\/\//.test(goodImg) ? biggerImage(goodImg.replace(/^\/\//, "https://")) : null, summary: summary.length > 25 ? summary : "" };
  }).filter(Boolean);
}

// Every read gives up after 10 seconds, so one slow website never holds the rest back.
const SOURCE_TIMEOUT_MS = 10000;
async function fetchT(url, init = {}, ms = SOURCE_TIMEOUT_MS) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try { return await fetch(url, { ...init, signal: ctrl.signal }); }
  catch (e) { throw new Error(e.name === "AbortError" ? "took too long" : "blocked or offline"); }
  finally { clearTimeout(t); }
}
const withTimeout = (p, ms = SOURCE_TIMEOUT_MS) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error("took too long")), ms))]);

// Feeds are read through Unitex Helper. If it isn't installed, is too old for news, or the read fails,
// public feed relays that let websites read RSS are tried instead (they only ever see the feed address).
// Feeds are read through Unitex Helper when it's installed. Without it (or if that fails): the feed itself, for news
// sites that let other websites read them, and public feed relays, all at once; the first good answer wins.
// The relays turn away sites that ask too often, so only a few reads go through them at a time.
const isFeed = t => /<(rss|feed|rdf)[\s>:]/i.test(t.slice(0, 3000));
const escXml = s => String(s || "").replace(/[<>&"]/g, c => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" })[c]);
const RELAYS = [
  async u => { const r = await fetchT(u); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.text(); }, // the site itself
  async u => { const r = await fetchT(`https://api.allorigins.win/raw?url=${encodeURIComponent(u)}`); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.text(); },
  async u => { const r = await fetchT(`https://api.codetabs.com/v1/proxy/?quest=${encodeURIComponent(u)}`); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.text(); },
  async u => { const r = await fetchT(`https://corsproxy.io/?url=${encodeURIComponent(u)}`); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.text(); },
  // rss2json answers in JSON: turned back into a small feed for the same reader.
  async u => {
    const r = await fetchT(`https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(u)}`); if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const d = await r.json(); if (d.status !== "ok") throw new Error(d.message || "not a feed");
    return `<rss><channel>${(d.items || []).map(i => `<item><title>${escXml(i.title)}</title><link>${escXml(i.link)}</link><pubDate>${escXml(i.pubDate && new Date(i.pubDate.replace(" ", "T") + "Z").toUTCString())}</pubDate><description>${escXml(i.description)}</description>${i.thumbnail || i.enclosure?.link ? `<enclosure type="image/jpeg" url="${escXml(i.thumbnail || i.enclosure.link)}"/>` : ""}</item>`).join("")}</channel></rss>`;
  },
];
let relayBusy = 0;
const relayQueue = [];
const relaySlot = () => relayBusy < 6 ? (relayBusy++, Promise.resolve()) : new Promise(r => relayQueue.push(r));
const relayDone = () => { const next = relayQueue.shift(); if (next) next(); else relayBusy--; };
async function readFeed(url) {
  let last;
  if (helperVersion()) {
    try { return (await withTimeout(helperFetch(url, SOURCE_TIMEOUT_MS))).html; } catch (e) { last = e; }
  }
  await relaySlot();
  try {
    return await Promise.any(RELAYS.map(read => read(url).then(t => { if (!isFeed(t)) throw new Error("not a feed"); return t; })));
  } catch { throw last || new Error("couldn't be read without Unitex Helper"); }
  finally { relayDone(); }
}
const viaHelper = (url, via, source) => readFeed(url).then(xml => parseFeed(xml, via, source));

let feedConfig = null;
async function outletFeeds(section) {
  if (!feedConfig) {
    try { feedConfig = await (await fetchT("scripts/feeds.json", { cache: "no-cache" })).json(); } catch { feedConfig = null; return []; }
  }
  const pick = cid => (feedConfig[cid]?.feeds || []).filter(f => !f.aggregator);
  // Top takes a few websites from every section.
  const cap = helperVersion() ? Infinity : 14; // without the helper every read goes through the relays
  if (section.feeds === "top") return Object.keys(feedConfig).flatMap(cid => pick(cid).slice(0, cid === "world" ? 8 : cid === "corruption" && helperVersion() ? 20 : 2)).slice(0, cap);
  return pick(section.feeds).slice(0, cap);
}

let gdeltNext = 0;
const gdeltTurn = () => { const wait = Math.max(0, gdeltNext - Date.now()); gdeltNext = Math.max(Date.now(), gdeltNext) + 5200; return new Promise(r => setTimeout(r, wait)); };

// Every source for a section: { name, run() → stories }.
async function newsSourcesFor(section) {
  const out = [];
  {
    if (!section.only) {
    const g = section.googleSearch ? `https://news.google.com/rss/search?q=${encodeURIComponent(section.googleSearch)}&${gnParams()}`
      : section.google ? `https://news.google.com/rss/headlines/section/topic/${section.google}?${gnParams()}` : `https://news.google.com/rss?${gnParams()}`;
    out.push({ name: "Google News", run: () => viaHelper(g, "Google News") });
    out.push({ name: "Bing News", run: () => viaHelper(`https://www.bing.com/news/search?q=${encodeURIComponent(section.bing)}&format=rss`, "Bing News") });
    if (section.yahoo) out.push({ name: "Yahoo News", run: () => viaHelper(section.yahoo, "Yahoo News") });
    }
    for (const f of await outletFeeds(section)) {
      if (f.region === "Community") {
        // Lemmy, Tildes, Mastodon, Slashdot…: the story is the article they link to, found by the community.
        const home = hostOf(f.url).split(".").slice(-2).join(".");
        out.push({ name: f.source, outlet: true, run: () => viaHelper(f.url, f.source).then(list => list
          .filter(i => !hostOf(i.url).endsWith(home) && !/(^|\.)(reddit\.com|x\.com|twitter\.com|ycombinator\.com)$/.test(hostOf(i.url)))
          .map(i => ({ ...i, source: hostOf(i.url), domain: hostOf(i.url), via: [f.source], summary: "" }))) });
        continue;
      }
      out.push({ name: f.source, outlet: true, run: () => viaHelper(f.url, f.source, f.source).then(list => list.map(i => ({ ...i, source: f.source, region: f.region, own: [f.source] }))) });
    }
  }
  if (section.only) return out;
  // These let other websites read them, so they work with or without the helper.
  out.push({ name: "GDELT", run: async () => {
    await gdeltTurn();
    const r = await fetchT(`https://api.gdeltproject.org/api/v2/doc/doc?query=${encodeURIComponent(section.gdelt + " sourcelang:english")}&mode=artlist&maxrecords=40&format=json&sort=datedesc&timespan=6h`);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const d = await r.json();
    return (d.articles || []).map(a => ({ title: a.title, url: a.url, source: a.domain, domain: hostOf(a.url), via: ["GDELT"], region: a.sourcecountry, image: a.socialimage && !BAD_IMG.test(a.socialimage) ? a.socialimage : null, summary: "",
      published: a.seendate ? Date.parse(a.seendate.replace(/(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z/, "$1-$2-$3T$4:$5:$6Z")) / 1000 : null }));
  }});
  out.push({ name: "Reddit", run: async () => {
    const r = await fetchT(`https://www.reddit.com/r/${section.reddit}/hot.json?limit=30&raw_json=1`);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const d = await r.json();
    return d.data.children.map(c => c.data).filter(p => !p.is_self && !p.stickied && !p.over_18 && !/(^|\.)(x\.com|twitter\.com)\//.test(p.url.replace(/^https?:\/\//, "")) && /^https?:/.test(p.url) && !/reddit\.com|redd\.it|imgur|youtube/.test(p.url))
      .map(p => ({ title: p.title, url: p.url, source: hostOf(p.url), domain: hostOf(p.url), via: [`Reddit (${p.subreddit_name_prefixed})`], published: p.created_utc, summary: "",
        image: p.preview?.images?.[0]?.source?.url || null }));
  }});
  if (section.hn) out.push({ name: "Hacker News", run: async () => {
    const r = await fetchT("https://hn.algolia.com/api/v1/search_by_date?tags=front_page&hitsPerPage=30");
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return (await r.json()).hits.filter(h => h.url && h.title).map(h => ({ title: h.title, url: h.url, source: hostOf(h.url), domain: hostOf(h.url), via: ["Hacker News"], published: h.created_at_i, summary: "", image: null }));
  }});
  return out;
}

// ---------- merging ----------

// Same story, any language: letters and numbers only, without " | Outlet" or " - Live updates" endings.
const storyKey = t => t.replace(/\s+[|–—-]\s+[^|–—-]{2,40}$/, "").toLowerCase().replace(/[^\p{L}\p{N} ]/gu, "").replace(/\s+/g, " ").trim().slice(0, 70);
function mergeStories(lists, section = {}) {
  const byKey = new Map();
  for (const s of lists.flat()) {
    if (!s?.title) continue;
    const k = storyKey(s.title);
    if (k.length < 8) { byKey.set(Symbol(), { ...s, via: [...s.via], own: [...(s.own || [])] }); continue; }
    const have = byKey.get(k);
    if (!have) { byKey.set(k, { ...s, via: [...s.via], own: [...(s.own || [])] }); continue; }
    for (const v of s.via) if (!have.via.includes(v)) have.via.push(v);
    for (const v of s.own || []) if (!have.own.includes(v)) have.own.push(v);
    have.image ||= s.image;
    if ((s.summary || "").length > (have.summary || "").length) have.summary = s.summary;
    if (/news\.google\.com/.test(have.url) && !/news\.google\.com/.test(s.url)) { have.url = s.url; have.domain = s.domain; }
    if (have.source === have.domain && s.source !== s.domain) have.source = s.source;
    have.published = Math.max(have.published || 0, s.published || 0) || null;
  }
  // Newest first, but no website gets more than 4 of the top stories in a row.
  // Fresh first; a story many sources carry rises, but a day-old one doesn't beat this hour's news.
  const now = Date.now() / 1000;
  const score = s => Math.exp(-(now - (s.published || now - 6 * 3600)) / (12 * 3600)) * (1 + 0.3 * (s.via.length - 1));
  const all = [...byKey.values()].filter(s => (!s.published || now - s.published < (section.days || 2) * 86400) && !newsBlocked(s)).sort((a, b) => score(b) - score(a));
  if (section.only) {
    const nth = {}, round = new Map();
    all.sort((a, b) => (b.published || 0) - (a.published || 0));
    for (const s of all) round.set(s, nth[s.source] = (nth[s.source] || 0) + 1);
    return all.sort((a, b) => round.get(a) - round.get(b)); // (each round stays newest first)
  }
  const per = {}, first = [], later = [];
  for (const s of all) ((per[s.source] = (per[s.source] || 0) + 1) <= 4 ? first : later).push(s);
  return [...first, ...later];
}

// ---------- loading a section ----------

const liveCache = new Map(); // section id → { at, stories, report }
// Unitex News: Unitex's own articles (news/), shown first in the sections listed, for a week after they're published.
const UNITEX_NEWS = [
  { title: "Australia's news bargaining tax charges Google for sending readers to publishers, while MSN pays nothing",
    summary: "Critics say the News Media Bargaining Incentive taxes the platforms that send readers to publishers, while Microsoft's news business is left alone.",
    path: "news/australia-news-bargaining-incentive.html", published: Date.UTC(2026, 11, 14, 0, 0) / 1000, sections: ["top", "business", "tech"] },
];
function unitexStories(section) {
  const base = location.href.replace(/[^/]*([?#].*)?$/, ""), now = Date.now() / 1000;
  return UNITEX_NEWS.filter(a => a.sections.includes(section.id) && now - a.published < 7 * 86400)
    .map(a => ({ title: a.title, summary: a.summary, url: new URL(a.path, base).href, source: "Unitex News", domain: "Unitex News", via: ["Unitex News"], own: [], published: a.published, image: null }));
}
const withUnitex = (section, stories) => { const own = unitexStories(section); return own.length ? [...own, ...stories.filter(s => !own.some(o => o.url === s.url))] : stories; };

async function loadSection(section, onPartial) {
  const sources = await newsSourcesFor(section);
  const lists = [], report = [];
  let pending = sources.length;
  await Promise.all(sources.map(src => withTimeout(Promise.resolve().then(() => src.run()), SOURCE_TIMEOUT_MS + 2000).then(list => {
    lists.push(list);
    report.push({ name: src.name, outlet: src.outlet, n: list.length });
  }, err => report.push({ name: src.name, outlet: src.outlet, err: err.message })).finally(() => {
    pending--;
    // Show stories as they arrive instead of waiting for the slowest website.
    onPartial?.(withUnitex(section, mergeStories(lists, section)), report, pending);
  })));
  const result = { at: Date.now(), stories: withUnitex(section, mergeStories(lists, section)), report };
  const had = liveCache.get(section.id);
  if (!result.stories.length && had?.stories.length) return had; // offline or every source failed: keep what was there
  liveCache.set(section.id, result);
  return result;
}
