// Unitex results page: asks search engines and open sources directly from the browser and merges
// what comes back. Every result is labelled with the engine(s) that found it.
// Without Unitex Helper only sources that let other websites read them are searched.

const params = new URLSearchParams(location.search);
let query = (params.get("q") || "").trim();
let tab = params.get("tab") || "all";
let sub = params.get("sub") || "";
let topicId = "all"; // set from the tab and sub-filter in go()
// Old links: ?topic=houses → Shopping › Houses, ?tab=places → Maps, ?tab=papers → Books › Research papers.
const OLD_TOPICS = { houses: ["shopping", "houses"], cars: ["shopping", "cars"], marketplace: ["shopping", "products"], shopping: ["shopping", "products"], reviews: ["shopping", "products"],
  jobs: ["jobs", ""], apps: ["apps", ""], travel: ["travel", ""], recipes: ["all", "recipes"], events: ["all", "events"], movies: ["all", "movies"], learn: ["all", "learn"], opensource: ["alternatives", ""], games: ["games", ""], academic: ["books", "research"] };
if (params.get("topic") && OLD_TOPICS[params.get("topic")] && !params.get("tab")) [tab, sub] = OLD_TOPICS[params.get("topic")];
if (tab === "places") tab = "maps";
if (tab === "papers") [tab, sub] = ["books", "research"];

const strip = html => new DOMParser().parseFromString(html || "", "text/html").body.textContent.replace(/\s+/g, " ").trim();
const safeUrl = u => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.href : null; } catch { return null; } };
const host = u => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return ""; } };
const short = (s, n = 240) => (s && s.length > n ? s.slice(0, n).replace(/\s+\S*$/, "") + "…" : s || "");
const ago = t => {
  const s = Date.now() / 1000 - t;
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  if (s < 86400 * 365) return `${Math.round(s / 86400)}d ago`;
  return `${Math.round(s / 86400 / 365)}y ago`;
};
// Same page = same host + path + meaningful query (e.g. YouTube's ?v=), ignoring tracking tags.
const TRACKING = /^(utm_\w+|ref|ref_src|fbclid|gclid|msclkid|mc_cid|mc_eid|igshid|si|feature|spm|cmpid|ocid)$/i;
const urlKey = u => {
  try {
    const x = new URL(u);
    const q = [...x.searchParams].filter(([k]) => !TRACKING.test(k)).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}=${v}`).join("&");
    return (x.hostname.replace(/^www\./, "") + x.pathname.replace(/\/$/, "") + (q ? "?" + q : "")).toLowerCase();
  } catch { return u; }
};

// Engines whose answers other websites aren't allowed to read. They're read through Unitex Helper when it's
// installed (1.16+; DuckDuckGo 1.17+); without it, directly if the browser allows, else through public relays.
const VIA_HELPER = /^(api\.qwant\.com|stract\.com|api\.alexandria\.org|wiby\.me|api\.marginalia\.nu|marginalia-search\.com|api\.duckduckgo\.com|html\.duckduckgo\.com)$/;
const helperReads = h => helperVersion() && !versionLess(helperVersion(), /duckduckgo/.test(h) ? "1.17.0" : "1.16.0");
const TEXT_RELAYS = [u => `https://api.allorigins.win/raw?url=${encodeURIComponent(u)}`, u => `https://api.codetabs.com/v1/proxy/?quest=${encodeURIComponent(u)}`, u => `https://corsproxy.io/?url=${encodeURIComponent(u)}`];
async function fetchText(url, ms = 8000, check = () => true) {
  const h = new URL(url).hostname;
  if (VIA_HELPER.test(h) && helperReads(h)) {
    const res = await helperFetch(url, ms);
    if (res.status === 429) throw new Error("too many searches right now (HTTP 429)");
    if (res.status >= 400) throw new Error(`answered with an error (HTTP ${res.status})`);
    return res.html;
  }
  const get = async u => { const r = await fetchT(u, {}, ms); if (!r.ok) throw new Error(`HTTP ${r.status}`); const t = await r.text(); if (!check(t)) throw new Error("not the answer"); return t; };
  try { return await Promise.any([get(url), ...TEXT_RELAYS.map(relay => get(relay(url)))]); }
  catch (e) { throw new Error(e.errors?.some(x => /429/.test(x.message)) ? "too many searches right now (HTTP 429)" : "couldn't be read without Unitex Helper"); }
}
const looksJson = t => /^\s*[[{]/.test(t);
// An engine's ordinary search page, read like the big engines' pages.
const pageResults = async (url, name) => parseResultsPage(await fetchText(url, 9000, t => /<html|<body|<a /i.test(t.slice(0, 20000))), url, name);
async function engineJson(url, ms, init) {
  const res = init.method === "POST" ? await helperFetchNow(url, ms, init.body) : await helperFetch(url, ms);
  if (res.status === 429) throw new Error("too many searches right now (HTTP 429)");
  if (res.status >= 400) throw new Error(`answered with an error (HTTP ${res.status})`);
  try { return JSON.parse(res.html); } catch { throw new Error(/captcha|robot|datadome/i.test(res.html.slice(0, 5000)) ? "asked for a CAPTCHA" : "answered with something that isn't search results"); }
}
// Fetches JSON and turns failures into reasons people can understand.
async function getJson(url, ms = 8000, init = {}) {
  const h = new URL(url).hostname;
  if (VIA_HELPER.test(h)) {
    if (init.method === "POST") { if (helperReads(h)) return engineJson(url, ms, init); throw new Error("couldn't be read without Unitex Helper"); }
    const t = await fetchText(url, ms, looksJson);
    try { return JSON.parse(t); } catch { throw new Error(/captcha|robot|datadome/i.test(t.slice(0, 5000)) ? "asked for a CAPTCHA" : "answered with something that isn't search results"); }
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  let r;
  try {
    r = await fetch(url, { ...init, signal: ctrl.signal });
  } catch (err) {
    throw new Error(err.name === "AbortError" ? "didn't answer in time" : "blocked or offline");
  } finally { clearTimeout(timer); }
  if (r.status === 429) throw new Error("too many searches right now (HTTP 429)");
  if (!r.ok) throw new Error(`answered with an error (HTTP ${r.status})`);
  try { return await r.json(); } catch { throw new Error("answered with something that isn't search results"); }
}

// Joins text that APIs split into highlighted pieces ([{value}], {fragments:[{text}]}, …).
const flatText = v => typeof v === "string" ? v : Array.isArray(v) ? v.map(flatText).join("") : v && typeof v === "object" ? flatText(v.value ?? v.text ?? v.fragments ?? v.content ?? "") : "";

// DuckDuckGo's Instant Answer API only supports JSONP from the browser.
function jsonp(url, ms = 8000) {
  return new Promise((resolve, reject) => {
    const cb = "ddg_" + Math.random().toString(36).slice(2);
    const s = document.createElement("script");
    const done = () => { delete window[cb]; s.remove(); clearTimeout(timer); };
    const timer = setTimeout(() => { done(); reject(new Error("timeout")); }, ms);
    window[cb] = data => { done(); resolve(data); };
    s.onerror = () => { done(); reject(new Error("couldn't be reached")); };
    s.src = url + "&callback=" + cb;
    document.head.append(s);
  });
}

// ---------- sources ----------
// Each web source returns [{ title, url, snippet, via, domain, meta, image }].

// Sites and sources the person switched off.
let offSources = new Set(store.get("unitex.off", []));
// A source switched off on one tab stays on for the others ("images:wikipedia" doesn't touch web results).
const srcOff = n => offSources.has(n) || offSources.has(cur().view + ":" + n);
function toggleSrc(n, off) { offSources.delete(n); const k = cur().view + ":" + n; off ? offSources.add(k) : offSources.delete(k); store.set("unitex.off", [...offSources]); }
let offSites = new Set(store.get("unitex.offsites", []));
const topicDomains = () => topicSites(topicById(topicId)).map(s => s.domain).filter(d => !offSites.has(d)).slice(0, 14);
const siteOff = r => offSites.size && [...offSites].some(d => { const h = host(r.url); return h === d || h.endsWith("." + d) || (h + new URL(r.url).pathname).startsWith(d); });

// "found by Amazon" on an amazon.com page says nothing, so a source that is the site itself isn't shown.
const nameKey = s => String(s || "").toLowerCase().replace(/\b(images?|videos?|news|shopping|books|search page|video library|image library|\(.*\))\b/g, "").replace(/[^a-z0-9]/g, "");
const SELF_ALIAS = { hacker: "ycombinator", wikimediacommons: "wikimedia", internetarchive: "archive", projectgutenberg: "gutenberg", unitex: "", libraryofcongress: "loc" };
function siteRoot(u) {
  const parts = host(u).split(".");
  return parts.length >= 3 && parts[parts.length - 2].length <= 3 ? parts[parts.length - 3] : parts[parts.length - 2] || "";
}
function isSelf(via, url, site) {
  const v = nameKey(via), k = SELF_ALIAS[v] ?? v, root = siteRoot(url), s = nameKey(site);
  return !!k && ((root.length >= 3 && (k === root || k.includes(root) || root.includes(k))) || (s && (s === v || s.includes(k))));
}
const viaLabel = (via, url, site) => viaText([].concat(via).filter(v => !isSelf(v, url, site)));
const withSites = (q, domains) => domains.length ? `${q} (${domains.map(d => "site:" + d).join(" OR ")})` : q;

const SOURCES = {
  wikipedia: { paged: true, name: "Wikipedia", group: "main", async run(q, { page: P = 0 } = {}) {
    const d = await getJson(`https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(q)}&srlimit=5&sroffset=${P * 5}&srinfo=suggestion&format=json&origin=*`);
    const out = d.query.search.map(r => ({
      title: r.title, url: `https://en.wikipedia.org/wiki/${encodeURIComponent(r.title.replace(/ /g, "_"))}`,
      snippet: strip(r.snippet) + "…", via: "Wikipedia", domain: "wikipedia.org",
    }));
    if (!P) out.spell = d.query?.searchinfo?.suggestion || "";
    return out;
  }},
  qwant: { paged: true, name: "Qwant", group: "main", async run(q, { page: P = 0 } = {}) {
    const d = await getJson(`https://api.qwant.com/v3/search/web?q=${encodeURIComponent(q)}&count=10&offset=${P * 10}&locale=en_GB&device=desktop`);
    const main = d.data?.result?.items?.mainline || [];
    return main.filter(b => b.type === "web").flatMap(b => b.items || []).map(r => ({ title: strip(r.title) || host(r.url), url: r.url, snippet: short(strip(r.desc)), via: "Qwant", domain: host(r.url) }));
  }},
  // Independent, open web indexes: actual websites, labelled with the index that found them.
  mwmbl: { name: "Mwmbl", group: "main", async run(q) {
    const d = await getJson(`https://api.mwmbl.org/search?s=${encodeURIComponent(q)}`);
    return (Array.isArray(d) ? d : d.results || []).map(r => ({ title: strip(flatText(r.title)) || host(r.url), url: r.url, snippet: short(strip(flatText(r.extract))), via: "Mwmbl", domain: host(r.url) }));
  }},
  stract: { name: "Stract", group: "main", async run(q) {
    const d = await getJson("https://stract.com/beta/api/search", 9000, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ query: q }) })
      .catch(async e => ({ webpages: await pageResults(`https://stract.com/search?q=${encodeURIComponent(q)}`, "Stract").catch(() => { throw e; }) }));
    if (d.webpages?.[0]?.via === "Stract") return d.webpages;
    return (d.webpages || d.results || []).map(r => ({ title: strip(flatText(r.title)) || host(r.url), url: r.url, snippet: short(strip(flatText(r.snippet?.text ?? r.snippet ?? r.body))), via: "Stract", domain: host(r.url) }));
  }},
  alexandria: { name: "Alexandria", group: "main", async run(q) {
    const d = await getJson(`https://api.alexandria.org/?q=${encodeURIComponent(q)}&a=1&c=a`);
    return (d.results || []).map(r => ({ title: strip(r.title) || host(r.url), url: /^https?:/.test(r.url) ? r.url : "https://" + r.url, snippet: short(strip(r.snippet)), via: "Alexandria", domain: host(/^https?:/.test(r.url) ? r.url : "https://" + r.url) }));
  }},
  wiby: { name: "Wiby", group: "main", async run(q) {
    const d = await getJson(`https://wiby.me/json/?q=${encodeURIComponent(q)}`);
    return (Array.isArray(d) ? d : []).map(r => ({ title: strip(r.Title) || host(r.URL), url: r.URL, snippet: short(strip(r.Snippet)), via: "Wiby", domain: host(r.URL) }));
  }},
  marginalia: { name: "Marginalia", group: "main", async run(q) {
    try {
      const d = await getJson(`https://api.marginalia.nu/public/search/${encodeURIComponent(q)}?count=10`, 6000);
      return (d.results || []).map(r => ({ title: r.title || host(r.url), url: r.url, snippet: short(r.description), via: "Marginalia", domain: host(r.url) }));
    } catch (e) {
      return (await pageResults(`https://marginalia-search.com/search?query=${encodeURIComponent(q)}`, "Marginalia").catch(() => { throw e; }))
        .filter(r => !/marginalia/.test(host(r.url)));
    }
  }},
  duckduckgo: { name: "DuckDuckGo", group: "main", async run(q) {
    // DuckDuckGo's own results page (html.duckduckgo.com) and its instant answer, side by side.
    const web = pageResults(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}`, "DuckDuckGo").catch(e => ({ err: e }));
    const ia = getJson(`https://api.duckduckgo.com/?q=${encodeURIComponent(q)}&format=json&no_html=1&skip_disambig=1&t=unitex`)
      .catch(() => jsonp(`https://api.duckduckgo.com/?q=${encodeURIComponent(q)}&format=json&no_html=1&skip_disambig=1&t=unitex`)).catch(e => ({ err: e }));
    const [w, d] = await Promise.all([web, ia]);
    if (w.err && d.err) throw w.err;
    if (!d.err && q === query) showDuckAnswer(d);
    const pages = Array.isArray(w) ? w : [];
    if (d.err) return pages;
    // Real websites only: the official site, the page the summary came from, and any websites in the
    // infobox. ("Related topics" link back to DuckDuckGo's own pages, so they're left out.)
    const out = (d.Results || []).map(r => ({ title: `${d.Heading || strip(r.Text) || host(r.FirstURL)} – official website`, url: r.FirstURL, snippet: short(strip(d.AbstractText)) || "Official website", via: "DuckDuckGo", domain: host(r.FirstURL) }));
    if (d.AbstractURL && d.AbstractText) out.push({ title: `${d.Heading || q} – ${d.AbstractSource || host(d.AbstractURL)}`, url: d.AbstractURL, snippet: short(strip(d.AbstractText)), via: "DuckDuckGo", domain: host(d.AbstractURL) });
    for (const c of d.Infobox?.content || []) {
      const v = String(c.value || "");
      if (c.data_type === "official_website" || /^https?:\/\//.test(v)) out.push({ title: `${d.Heading || q} – ${c.label || "website"}`, url: /^https?:/.test(v) ? v : "https://" + v, snippet: c.label || "", via: "DuckDuckGo", domain: host(/^https?:/.test(v) ? v : "https://" + v) });
    }
    return [...pages, ...out].filter(r => !/(^|\.)duckduckgo\.com$/.test(host(r.url)));
  }},
  reddit: { name: "Reddit", group: "main", async run(q) {
    const d = await getJson(`https://www.reddit.com/search.json?q=${encodeURIComponent(q)}&limit=8&raw_json=1`);
    return d.data.children.map(({ data: p }) => ({
      title: p.title, url: "https://www.reddit.com" + p.permalink, snippet: short(p.selftext, 200), via: "Reddit", domain: "reddit.com",
      meta: `${p.subreddit_name_prefixed} · ${p.score} points · ${p.num_comments} comments · ${ago(p.created_utc)}`,
    }));
  }},
  hackernews: { paged: true, name: "Hacker News", group: "main", async run(q, { page: P = 0 } = {}) {
    const d = await getJson(`https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(q)}&tags=story&hitsPerPage=6&page=${P}`);
    return d.hits.filter(h => h.title).map(h => ({
      title: h.title, url: `https://news.ycombinator.com/item?id=${h.objectID}`, snippet: h.url ? `Discussion of ${host(h.url)}` : "", via: "Hacker News", domain: "news.ycombinator.com",
      meta: `${h.points} points · ${h.num_comments} comments · ${ago(h.created_at_i)}`,
    }));
  }},
  github: { paged: true, name: "GitHub", group: "code", async run(q, { page: P = 0 } = {}) {
    const d = await getJson(`https://api.github.com/search/repositories?q=${encodeURIComponent(q)}&per_page=5&page=${P + 1}`);
    return d.items.map(r => ({
      title: r.full_name, url: r.html_url, snippet: short(r.description), via: "GitHub", domain: "github.com",
      meta: `★ ${r.stargazers_count.toLocaleString()}${r.language ? " · " + r.language : ""}`,
    }));
  }},
  stackoverflow: { paged: true, name: "Stack Overflow", group: "code", async run(q, { page: P = 0 } = {}) {
    const d = await getJson(`https://api.stackexchange.com/2.3/search/excerpts?order=desc&sort=relevance&q=${encodeURIComponent(q)}&site=stackoverflow&pagesize=5&page=${P + 1}`);
    return d.items.filter(i => i.item_type === "question").map(i => ({
      title: strip(i.title), url: `https://stackoverflow.com/q/${i.question_id}`, snippet: short(strip(i.excerpt)), via: "Stack Overflow", domain: "stackoverflow.com",
      meta: `${i.score} votes${i.is_answered ? " · answered" : ""}`,
    }));
  }},
};

// With Unitex Helper installed, every major engine is searched directly in your browser.
for (const e of HELPER_ENGINES) {
  SOURCES["helper_" + e.id] = { name: e.name, group: "main", paged: true, enabled: () => !!helperVersion(), run: (q, o = {}) => helperSearch(e, withSites(q, topicDomains()), o.page || 0) };
}
SOURCES.duckduckgo.name = "DuckDuckGo";

// Property sites that let other websites read them: searched directly on Houses searches in Australia.
const directSites = () => topicId === "houses" && regionId === "AU" ? Object.keys(LISTING_SITES) : [];
for (const id of Object.keys(LISTING_SITES)) {
  SOURCES["listing_" + id] = { name: LISTING_SITES[id].name, group: "main", enabled: () => directSites().includes(id), run: q => searchListings(id, q) };
}

// Image sources return [{ thumb, url, title, via }].
const IMAGE_SOURCES = {
  commons: { paged: true, name: "Wikimedia Commons", async run(q, { page: P = 0 } = {}) {
    const d = await getJson(`https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrlimit=16&gsroffset=${P * 16}&gsrsearch=${encodeURIComponent(q)}&prop=imageinfo&iiprop=url|size|timestamp|extmetadata&iiextmetadatafilter=LicenseShortName&iiurlwidth=400&format=json&origin=*`);
    return Object.values(d.query?.pages || {}).sort((a, b) => a.index - b.index)
      .filter(p => p.imageinfo?.[0]?.thumburl && !/\.(pdf|djvu|ogg|webm|tif)$/i.test(p.title))
      .map(p => ({ thumb: p.imageinfo[0].thumburl, full: p.imageinfo[0].url, w: p.imageinfo[0].width, h: p.imageinfo[0].height, ts: Date.parse(p.imageinfo[0].timestamp) / 1000, url: p.imageinfo[0].descriptionurl, title: p.title.replace(/^File:/, "").replace(/\.\w+$/, ""), via: "Wikimedia Commons", license: strip(p.imageinfo[0].extmetadata?.LicenseShortName?.value || "") || "Free licence (see page)" }));
  }},
};


// ---------- more tabs: videos, news, books, research, places, code ----------
// Only sources that let other websites read them. Each returns cards: { title, url, via, thumb, meta, snippet }.

const mins = s => s ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}` : "";
const year = d => d ? String(d).slice(0, 4) : "";

const tsOf = d => { const t = typeof d === "number" ? (d > 1e11 ? d / 1000 : d) : Date.parse(d) / 1000; return t > 0 ? Math.round(t) : undefined; };
// PeerTube licence ids: 1 CC BY, 2 CC BY-SA, 3 CC BY-ND, 4 CC BY-NC, 5 CC BY-NC-SA, 6 CC BY-NC-ND, 7 public domain.
const ptLicence = l => l?.id ? ["", "CC BY", "CC BY-SA", "CC BY-ND", "CC BY-NC", "CC BY-NC-SA", "CC BY-NC-ND", "Public domain"][l.id] || l.label : undefined;
const VIDEO_SOURCES = {
  peertube: { paged: true, name: "PeerTube (Sepia Search)", async run(q, { page: P = 0 } = {}) {
    const d = await getJson(`https://sepiasearch.org/api/v1/search/videos?search=${encodeURIComponent(q)}&count=16&start=${P * 16}`);
    return (d.data || []).map(v => ({ title: v.name, url: v.url, thumb: v.thumbnailUrl, via: "PeerTube", secs: v.duration, license: ptLicence(v.licence), ts: tsOf(v.publishedAt), by: v.account?.displayName || v.channel?.displayName,
      embed: v.embedUrl || (v.uuid && v.url ? new URL(v.url).origin + "/videos/embed/" + v.uuid : null), meta: [v.account?.displayName || v.channel?.displayName, mins(v.duration)].filter(Boolean).join(" · ") }));
  }},
  dailymotion: { paged: true, name: "Dailymotion", async run(q, { page: P = 0 } = {}) {
    const d = await getJson(`https://api.dailymotion.com/videos?search=${encodeURIComponent(q)}&limit=16&page=${P + 1}&fields=id,title,url,thumbnail_360_url,duration,owner.screenname,created_time`);
    return (d.list || []).map(v => ({ title: v.title, url: v.url, thumb: v.thumbnail_360_url, via: "Dailymotion", secs: v.duration, ts: tsOf(v.created_time), by: v["owner.screenname"], embed: `https://www.dailymotion.com/embed/video/${v.id}`, meta: [v["owner.screenname"], mins(v.duration)].filter(Boolean).join(" · ") }));
  }},
  archive: { paged: true, name: "Internet Archive", async run(q, { page: P = 0 } = {}) {
    const d = await getJson(`https://archive.org/advancedsearch.php?q=${encodeURIComponent(`(${q}) AND mediatype:(movies)`)}&fl[]=identifier&fl[]=title&fl[]=creator&fl[]=year&fl[]=licenseurl&fl[]=publicdate&rows=16&page=${P + 1}&output=json`);
    return (d.response?.docs || []).map(v => ({ title: v.title, license: v.licenseurl ? v.licenseurl.replace(/^https?:\/\/creativecommons\.org\/(licenses|publicdomain)\//, "CC ").replace(/\/$/, "") : undefined, url: `https://archive.org/details/${v.identifier}`, thumb: `https://archive.org/services/img/${v.identifier}`, via: "Internet Archive", ts: tsOf(v.publicdate), by: [].concat(v.creator || [])[0], embed: `https://archive.org/embed/${v.identifier}`, meta: [[].concat(v.creator || [])[0], v.year].filter(Boolean).join(" · ") }));
  }},
  commons: { paged: true, name: "Wikimedia Commons", async run(q, { page: P = 0 } = {}) {
    const d = await getJson(`https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrlimit=12&gsroffset=${P * 12}&gsrsearch=${encodeURIComponent(q + " filetype:video")}&prop=imageinfo&iiprop=url&iiurlwidth=400&format=json&origin=*`);
    return Object.values(d.query?.pages || {}).sort((a, b) => a.index - b.index).filter(p => p.imageinfo?.[0]?.thumburl)
      .map(p => ({ title: p.title.replace(/^File:/, "").replace(/\.\w+$/, ""), url: p.imageinfo[0].descriptionurl, thumb: p.imageinfo[0].thumburl, via: "Wikimedia Commons", license: "Free licence (CC)", file: p.imageinfo[0].url }));
  }},
};

// A news story counts only if it's about the search: every word for short searches, most words for long ones.
const NEWS_STOP = new Set("the a an of in on for to and or with at by from is are was were be what how why who when where news latest today new".split(" "));
function newsMatches(item, q) {
  const ws = q.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(w => w.length >= 2 && !NEWS_STOP.has(w)); // "AI", "EV", "F1" count
  if (!ws.length) return true;
  const text = `${item.title || ""} ${item.snippet || ""}`.toLowerCase();
  const hits = ws.filter(w => new RegExp(`(^|[^\\p{L}])${w.replace(/(es|s)$/, "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(s|es)?($|[^\\p{L}])`, "u").test(text)).length;
  return ws.length <= 2 ? hits === ws.length : hits >= Math.ceil(ws.length * 0.6);
}
// News search feeds (Google News, Bing News, Yahoo News) and every news website's own feed, read like the home page.
const newsItem_ = s => ({ title: s.title, url: s.url, domain: s.domain, thumb: s.image, snippet: s.summary, via: s.via[0], outlet: s.source, region: s.region, ts: s.published, meta: s.published ? ago(s.published) : "" });
const NEWS_SOURCES = {
  googlenews: { name: "Google News feed", async run(q) { return parseFeed(await readFeed(`https://news.google.com/rss/search?q=${encodeURIComponent(q)}&${gnParams()}`), "Google News").map(newsItem_); } },
  bingnews: { name: "Bing News feed", async run(q) { return parseFeed(await readFeed(`https://www.bing.com/news/search?q=${encodeURIComponent(q)}&format=rss`), "Bing News").map(newsItem_); } },
  yahoonews: { name: "Yahoo News feed", async run(q) { return parseFeed(await readFeed(`https://news.search.yahoo.com/rss?p=${encodeURIComponent(q)}`), "Yahoo News").map(newsItem_); } },
  websites: { name: "News websites (150+ feeds)", async run(q) {
    if (!feedConfig) await outletFeeds(NEWS_SECTIONS[0]);
    const feeds = Object.values(feedConfig || {}).flatMap(c => c.feeds).filter(f => !f.aggregator);
    const lists = await Promise.all(feeds.map(f => withTimeout(readFeed(f.url)).then(x => parseFeed(x, f.source, f.source).map(i => ({ ...i, source: f.source, region: f.region })), () => [])));
    return lists.flat().filter(i => newsMatches({ title: i.title, snippet: i.summary }, q)).map(newsItem_);
  }},
  gdelt: { name: "GDELT (world news index)", async run(q) {
    // English stories from the past week; GDELT needs words of 3+ letters.
    const words = q.split(/\s+/).filter(w => w.length >= 3).join(" ");
    if (!words) return [];
    const d = await getJson(`https://api.gdeltproject.org/api/v2/doc/doc?query=${encodeURIComponent(words + " sourcelang:english")}&mode=artlist&maxrecords=25&format=json&sort=hybridrel&timespan=1w`);
    return (d.articles || []).filter(a => newsMatches({ title: a.title }, q)).map(a => ({ title: a.title, url: a.url, thumb: a.socialimage, via: "GDELT", outlet: a.domain, domain: a.domain, region: a.sourcecountry, ts: a.seendate && Date.parse(a.seendate.replace(/(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z/, "$1-$2-$3T$4:$5:$6Z")) / 1000, meta: [a.sourcecountry, a.seendate && ago(Date.parse(a.seendate.replace(/(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z/, "$1-$2-$3T$4:$5:$6Z")) / 1000)].filter(Boolean).join(" · ") }));
  }},
  hackernews: { paged: true, name: "Hacker News", async run(q, { page: P = 0 } = {}) {
    // Stories people voted up, linking to the article (not "Ask HN" posts).
    const d = await getJson(`https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(q)}&tags=story&numericFilters=points%3E20,created_at_i%3E${Math.floor(Date.now() / 1000) - 30 * 86400}&hitsPerPage=10&page=${P}`);
    return d.hits.filter(h => h.title && h.url && !/^(ask|tell|show) hn/i.test(h.title)).map(h => ({ title: h.title, url: h.url, via: "Hacker News", outlet: h.url ? host(h.url) : "Hacker News", region: "Community", ts: h.created_at_i, meta: `${h.points} points · ${ago(h.created_at_i)}` }));
  }},
};

const BOOK_SOURCES = {
  openlibrary: { paged: true, name: "Open Library", async run(q, { page: P = 0 } = {}) {
    const d = await getJson(`https://openlibrary.org/search.json?q=${encodeURIComponent(q)}&limit=12&page=${P + 1}&fields=key,title,author_name,first_publish_year,cover_i,ebook_access`);
    return (d.docs || []).map(b => ({ title: b.title, url: `https://openlibrary.org${b.key}`, thumb: b.cover_i && `https://covers.openlibrary.org/b/id/${b.cover_i}-M.jpg`, via: "Open Library",
      author: b.author_name?.slice(0, 2).join(", "), year: b.first_publish_year, free: b.ebook_access === "public", borrow: b.ebook_access === "borrowable", meta: [b.author_name?.slice(0, 2).join(", "), b.first_publish_year].filter(Boolean).join(" · ") }));
  }},
  // Apple Books' own e-book shop (its search lets other websites read it): prices, ratings and covers.
  applebooks: { name: "Apple Books", async run(q) {
    const d = await getJson(`https://itunes.apple.com/search?term=${encodeURIComponent(q)}&entity=ebook&limit=12&country=${{ AU: "au", NZ: "nz", UK: "gb", US: "us", CA: "ca" }[regionId] || "us"}`, 9000);
    return (d.results || []).map(b => ({ title: b.trackName, url: b.trackViewUrl, thumb: (b.artworkUrl100 || "").replace(/100x100/, "300x450"), via: "Apple Books", author: b.artistName,
      year: b.releaseDate?.slice(0, 4), price: b.formattedPrice, free: +b.price === 0, rating: b.averageUserRating, meta: [b.artistName, b.releaseDate?.slice(0, 4), b.formattedPrice].filter(Boolean).join(" · ") }));
  }},
  googlebooks: { paged: true, name: "Google Books", async run(q, { page: P = 0 } = {}) {
    const d = await getJson(`https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(q)}&maxResults=12&startIndex=${P * 12}`);
    return (d.items || []).map(({ volumeInfo: v, accessInfo: a, saleInfo: sale }) => ({ price: sale?.saleability === "FREE" ? "$0" : sale?.retailPrice ? `${sale.retailPrice.currencyCode === "GBP" ? "£" : "$"}${sale.retailPrice.amount}` : undefined, title: v.title + (v.subtitle ? ": " + v.subtitle : ""), url: v.infoLink, thumb: v.imageLinks?.thumbnail?.replace(/^http:/, "https:"), via: "Google Books", snippet: short(v.description, 180),
      author: v.authors?.slice(0, 2).join(", "), year: +year(v.publishedDate) || undefined, free: a?.viewability === "ALL_PAGES" || a?.epub?.isAvailable && a?.accessViewStatus === "FULL_PUBLIC_DOMAIN", meta: [v.authors?.slice(0, 2).join(", "), year(v.publishedDate)].filter(Boolean).join(" · ") }));
  }},
  gutenberg: { paged: true, name: "Project Gutenberg (free e-books)", async run(q, { page: P = 0 } = {}) {
    const d = await getJson(`https://gutendex.com/books/?page=${P + 1}&search=${encodeURIComponent(q)}`);
    return (d.results || []).map(b => ({ title: b.title, url: `https://www.gutenberg.org/ebooks/${b.id}`, thumb: b.formats?.["image/jpeg"], via: "Project Gutenberg", author: b.authors?.[0]?.name, free: true, read: b.formats?.["text/html"], meta: ["Free e-book", b.authors?.[0]?.name].filter(Boolean).join(" · ") }));
  }},
};

const PAPER_SOURCES = {
  openalex: { paged: true, name: "OpenAlex", async run(q, { page: P = 0 } = {}) {
    const d = await getJson(`https://api.openalex.org/works?search=${encodeURIComponent(q)}&per-page=12&page=${P + 1}`);
    return (d.results || []).map(w => ({ title: w.display_name, url: w.open_access?.oa_url || w.primary_location?.landing_page_url || w.doi || w.id, via: "OpenAlex",
      authors: w.authorships?.map(a => a.author?.display_name).filter(Boolean) || [], venue: w.primary_location?.source?.display_name, year: w.publication_year, cites: w.cited_by_count, free: !!w.open_access?.is_oa, doi: w.doi,
      meta: [w.authorships?.slice(0, 3).map(a => a.author?.display_name).join(", "), w.primary_location?.source?.display_name, w.publication_year, `cited ${w.cited_by_count}×`, w.open_access?.is_oa && "free to read"].filter(Boolean).join(" · ") }));
  }},
  crossref: { paged: true, name: "Crossref", async run(q, { page: P = 0 } = {}) {
    const d = await getJson(`https://api.crossref.org/works?query=${encodeURIComponent(q)}&rows=10&offset=${P * 10}&select=DOI,title,author,issued,container-title,URL`);
    return (d.message?.items || []).filter(w => w.title?.[0]).map(w => ({ title: w.title[0], url: w.URL, via: "Crossref",
      authors: (w.author || []).map(a => [a.given, a.family].filter(Boolean).join(" ")), venue: w["container-title"]?.[0], year: w.issued?.["date-parts"]?.[0]?.[0], doi: w.DOI && "https://doi.org/" + w.DOI,
      meta: [w.author?.slice(0, 3).map(a => [a.given, a.family].filter(Boolean).join(" ")).join(", "), w["container-title"]?.[0], w.issued?.["date-parts"]?.[0]?.[0]].filter(Boolean).join(" · ") }));
  }},
  wikipedia: { paged: true, name: "Wikipedia", async run(q, o) { return SOURCES.wikipedia.run(q, o); } },
};

const PLACE_SOURCES = {
  osm: { name: "OpenStreetMap", async run(q) {
    const d = await getJson(`https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(q)}&format=jsonv2&limit=12`);
    return d.map(p => ({ title: p.name || p.display_name.split(",")[0], url: `https://www.openstreetmap.org/${p.osm_type}/${p.osm_id}`, via: "OpenStreetMap", snippet: p.display_name,
      lat: +p.lat, lon: +p.lon, bbox: p.boundingbox?.map(Number), kind: p.type?.replace(/_/g, " "), meta: [p.type?.replace(/_/g, " "), `${(+p.lat).toFixed(4)}, ${(+p.lon).toFixed(4)}`].filter(Boolean).join(" · ") }));
  }},
};

// ---------- more image and video sources (they let other websites read them) ----------

Object.assign(IMAGE_SOURCES, {
  wikipedia: { paged: true, name: "Wikipedia", async run(q, { page: P = 0 } = {}) {
    const d = await getJson(`https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(q)}&gsrlimit=12&gsroffset=${P * 12}&prop=pageimages&piprop=thumbnail|original&pithumbsize=400&format=json&origin=*`);
    return Object.values(d.query?.pages || {}).sort((a, b) => a.index - b.index).filter(p => p.thumbnail?.source)
      .map(p => ({ thumb: p.thumbnail.source, full: p.original?.source, w: p.original?.width, h: p.original?.height, url: `https://en.wikipedia.org/wiki/${encodeURIComponent(p.title.replace(/ /g, "_"))}`, title: p.title, via: "Wikipedia" }));
  }},
});

// YouTube through Invidious and Piped (open front-ends that let other websites read them); each is tried
// until one answers. Videos play in Unitex's player via youtube-nocookie.com.
const INVIDIOUS = ["inv.nadeko.net", "invidious.nerdvpn.de", "iv.melmac.space", "invidious.privacyredirect.com", "yewtu.be"];
const PIPED = ["pipedapi.kavin.rocks", "pipedapi.adminforge.de", "api.piped.private.coffee"];
async function firstThatAnswers(hosts, fn) {
  let last;
  for (const h of hosts) { try { const r = await fn(h); if (r.length) return r; } catch (e) { last = e; } }
  throw last || new Error("no server answered");
}
Object.assign(VIDEO_SOURCES, {
  youtube: { paged: true, name: "YouTube (via Invidious / Piped)", async run(q, { page: P = 0 } = {}) {
    try {
      return await firstThatAnswers(INVIDIOUS, async h => (await getJson(`https://${h}/api/v1/search?q=${encodeURIComponent(q)}&type=video&page=${P + 1}`, 6000)).filter(v => v.videoId).slice(0, 16).map(v => ({
        title: v.title, url: `https://www.youtube.com/watch?v=${v.videoId}`, thumb: `https://i.ytimg.com/vi/${v.videoId}/mqdefault.jpg`, secs: v.lengthSeconds, ts: tsOf(v.published), by: v.author, via: "YouTube", embed: `https://www.youtube-nocookie.com/embed/${v.videoId}` })));
    } catch (e) {
      if (P) throw e;
      return await firstThatAnswers(PIPED, async h => ((await getJson(`https://${h}/search?q=${encodeURIComponent(q)}&filter=videos`, 6000)).items || []).filter(v => v.url?.includes("watch?v=")).slice(0, 16).map(v => {
        const id = v.url.split("v=")[1]; return { title: v.title, url: `https://www.youtube.com/watch?v=${id}`, thumb: v.thumbnail, secs: v.duration, ts: tsOf(v.uploaded), by: v.uploaderName, via: "YouTube", embed: `https://www.youtube-nocookie.com/embed/${id}` }; }));
    }
  }},
  odysee: { paged: true, name: "Odysee", async run(q, { page: P = 0 } = {}) {
    const d = await getJson(`https://lighthouse.odysee.tv/search?s=${encodeURIComponent(q)}&size=12&from=${P * 12}&mediaType=video&include=channel,title,thumbnail_url,duration`);
    return (Array.isArray(d) ? d : []).map(v => ({ title: v.title || v.name, url: `https://odysee.com/${v.name}:${v.claimId}`, thumb: v.thumbnail_url, secs: v.duration, by: v.channel, via: "Odysee", embed: `https://odysee.com/$/embed/${v.name}:${v.claimId}` }));
  }},
  nasa: { paged: true, name: "NASA Video Library", async run(q, { page: P = 0 } = {}) {
    const d = await getJson(`https://images-api.nasa.gov/search?q=${encodeURIComponent(q)}&media_type=video&page_size=12&page=${P + 1}`);
    return (d.collection?.items || []).map(i => ({ license: "Public domain (NASA)", title: i.data?.[0]?.title, url: `https://images.nasa.gov/details/${i.data?.[0]?.nasa_id}`, thumb: i.links?.[0]?.href, by: i.data?.[0]?.center, via: "NASA", file: `https://images-assets.nasa.gov/video/${i.data?.[0]?.nasa_id}/${i.data?.[0]?.nasa_id}~mobile.mp4` }));
  }},
});

// Engines' own image and video sections that let other websites read them: Qwant.
const qwantSecs = d => d > 36000 ? Math.round(d / 1000) : d;
Object.assign(IMAGE_SOURCES, {
  qwant: { paged: true, name: "Qwant Images", async run(q, { page: P = 0 } = {}) {
    const d = await getJson(`https://api.qwant.com/v3/search/images?q=${encodeURIComponent(q)}&count=30&offset=${P * 30}&locale=en_GB&device=desktop&safesearch=1${imageParams("qwant")}`);
    return (d.data?.result?.items || []).map(i => ({ thumb: i.thumbnail, full: i.media, w: +i.width || undefined, h: +i.height || undefined, url: i.url, title: i.title, via: "Qwant Images", site: host(i.url) }));
  }},
});
Object.assign(VIDEO_SOURCES, {
  qwant: { paged: true, name: "Qwant Videos", async run(q, { page: P = 0 } = {}) {
    const d = await getJson(`https://api.qwant.com/v3/search/videos?q=${encodeURIComponent(q)}&count=20&offset=${P * 20}&locale=en_GB&device=desktop&safesearch=1`);
    return (d.data?.result?.items || []).map(v => ({ title: v.title, url: v.url, thumb: v.thumbnail, secs: qwantSecs(v.duration), ts: v.date ? tsOf(+v.date) : undefined, by: v.channel || v.source, via: "Qwant Videos", embed: ytEmbed(v.url) }));
  }},
});
Object.assign(BOOK_SOURCES, {
  archive: { paged: true, name: "Internet Archive (books)", async run(q, { page: P = 0 } = {}) {
    const d = await getJson(`https://archive.org/advancedsearch.php?q=${encodeURIComponent(`(${q}) AND mediatype:(texts)`)}&fl[]=identifier&fl[]=title&fl[]=creator&fl[]=year&rows=12&page=${P + 1}&output=json`);
    return (d.response?.docs || []).map(b => ({ title: b.title, url: `https://archive.org/details/${b.identifier}`, thumb: `https://archive.org/services/img/${b.identifier}`, via: "Internet Archive", author: [].concat(b.creator || [])[0], year: +b.year || undefined, free: true, read: `https://archive.org/details/${b.identifier}` }));
  }},
  loc: { paged: true, name: "Library of Congress", async run(q, { page: P = 0 } = {}) {
    const d = await getJson(`https://www.loc.gov/books/?q=${encodeURIComponent(q)}&fo=json&c=12&sp=${P + 1}`);
    return (d.results || []).filter(b => b.title).map(b => ({ title: b.title, url: b.url || b.id, thumb: [].concat(b.image_url || [])[0], via: "Library of Congress", author: [].concat(b.contributor || [])[0], year: +year(b.date) || undefined, free: b.online_format?.length > 0 }));
  }},
});
Object.assign(PLACE_SOURCES, {
  // Bing Maps' own results list, through the helper: the businesses and places on the map, with their
  // category, rating, address, opening hours, phone and website (like a maps app's results).
  helper_bingmaps: { name: "Bing Maps", enabled: () => !!helperVersion(), async run(q, { page: P = 0 } = {}) {
    const r = await helperFetch(`https://www.bing.com/maps/overlaybfpr?q=${encodeURIComponent(q)}&count=18&first=${P * 18}&form=MPSRBX`);
    const doc = new DOMParser().parseFromString(r.html, "text/html");
    return [...doc.querySelectorAll("[data-entity]")].map(a => {
      let d; try { d = JSON.parse(a.getAttribute("data-entity")); } catch { return null; }
      const e = d.entity || {}, pt = d.routablePoint || {}, lat = pt.latitude ?? d.geometry?.y, lon = pt.longitude ?? d.geometry?.x;
      if (!e.title || lat == null) return null;
      const where = encodeURIComponent(`${e.title} ${e.address || ""}`.trim());
      return { title: e.title, url: `https://www.bing.com/maps?q=${where}&cp=${lat}~${lon}&lvl=17`, via: "Bing Maps", snippet: e.address, lat, lon, kind: e.primaryCategoryName,
        rating: e.ratingValue, reviews: e.ratingCount, ratingBy: e.ratingSourceName, phone: e.phone, website: safeUrl(e.website || ""), open: e.openHoursText,
        image: e.imageUrl ? e.imageUrl.replace(/^\//, "https://www.bing.com/") : undefined };
    }).filter(Boolean);
  }},
  photon: { name: "Photon (Komoot)", async run(q) {
    const d = await getJson(`https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=10`);
    return (d.features || []).map(f => { const p = f.properties, [lon, lat] = f.geometry.coordinates; const where = [p.street, p.city, p.state, p.country].filter(Boolean).join(", ");
      return { title: p.name || where, url: `https://www.openstreetmap.org/${{ N: "node", W: "way", R: "relation" }[p.osm_type] || "node"}/${p.osm_id}`, via: "Photon", snippet: where, lat, lon,
        bbox: p.extent && [p.extent[3], p.extent[1], p.extent[0], p.extent[2]], kind: (p.osm_value || "").replace(/_/g, " ") }; });
  }},
});

// With the helper, each tab also searches the engines' own sections (Bing News, Google News, …).
// Blocked news websites (core.js newsBlocked) are left out of every news source's results.
for (const src of Object.values(NEWS_SOURCES)) { const run = src.run; src.run = async (...a) => (await run.apply(src, a)).filter(x => !newsBlocked(x)); }
for (const [tabId, sources] of Object.entries({ news: NEWS_SOURCES, images: IMAGE_SOURCES, videos: VIDEO_SOURCES, books: BOOK_SOURCES })) {
  for (const [id, src] of Object.entries(HELPER_VERTICALS[tabId])) sources["helper_" + id] = { ...src, enabled: () => !!helperVersion() };
}
// ---------- the Images tab's filters: size, colour, type, layout, date and licence ----------
// An engine that has the filter is asked for it (imageParams); from the others only pictures known to fit are kept
// (imageFits), and one that can't tell isn't asked at all.
const IMAGE_FILTERS = {
  size: ["Image size", [["small", "Small"], ["medium", "Medium"], ["large", "Large"], ["xl", "Extra large"]]],
  color: ["Colour", [["color", "Full colour"], ["bw", "Black and white"], ["trans", "Transparent"], ...["Red", "Orange", "Yellow", "Green", "Teal", "Blue", "Purple", "Pink", "White", "Gray", "Black", "Brown"].map(c => [c.toLowerCase(), c.replace("Gray", "Grey")])]],
  type: ["Type", [["photo", "Photo"], ["clipart", "Clip art"], ["line", "Line drawing"], ["gif", "Animated GIF"]]],
  layout: ["Layout", [["square", "Square"], ["wide", "Wide"], ["tall", "Tall"]]],
  lic: ["Licence", [["cc", "All Creative Commons"], ["pd", "Public domain and CC0"], ["share", "Free to share and use"], ["commercial", "Free to share and use commercially"], ["modify", "Free to change, share and use"], ["modifyc", "Free to change, share and use commercially"], ["by", "CC BY: credit the maker"], ["bysa", "CC BY-SA: credit, share alike"], ["other", "Commercial and other licences"]]],
  time: ["Date", [["86400", "Past 24 hours"], ["604800", "Past week"], ["2592000", "Past month"], ["31536000", "Past year"]]],
};
const imageFilters = () => cur().view === "images" && tabFiltersFor.startsWith(tab + "/") ? Object.fromEntries(Object.keys(IMAGE_FILTERS).filter(k => tabFilters[k]).map(k => [k, tabFilters[k]])) : {};
// Each engine's own words for them. A choice it doesn't have isn't listed.
const plain = (...names) => Object.fromEntries(names.map(n => [n, n])), COLOURS = ["red", "orange", "yellow", "green", "teal", "blue", "purple", "pink", "white", "gray", "black", "brown"];
const IMAGE_WORDS = {
  google: { size: { small: "isz:i", medium: "isz:m", large: "isz:l", xl: "isz:lt,islt:4mp" }, color: { color: "ic:color", bw: "ic:gray", trans: "ic:trans", ...Object.fromEntries(COLOURS.map(c => [c, "ic:specific,isc:" + c])) },
    type: { photo: "itp:photo", clipart: "itp:clipart", line: "itp:lineart", gif: "itp:animated" }, layout: { square: "iar:s", wide: "iar:w", tall: "iar:t" }, time: { 86400: "qdr:d", 604800: "qdr:w", 2592000: "qdr:m", 31536000: "qdr:y" }, lic: { cc: "il:cl", share: "il:cl", other: "il:ol" } },
  bing: { size: { small: "imagesize-small", medium: "imagesize-medium", large: "imagesize-large", xl: "imagesize-wallpaper" }, color: { color: "color2-color", bw: "color2-bw", trans: "photo-transparent", ...Object.fromEntries(COLOURS.map(c => [c, "color2-FGcls_" + c.toUpperCase()])) },
    type: { photo: "photo-photo", clipart: "photo-clipart", line: "photo-linedrawing", gif: "photo-animatedgif" }, layout: { square: "aspect-square", wide: "aspect-wide", tall: "aspect-tall" }, time: { 86400: "age-lt1440", 604800: "age-lt10080", 2592000: "age-lt43200", 31536000: "age-lt525600" },
    lic: { cc: "licenseType-Any", pd: "license-L1", share: "license-L2_L3_L4_L5_L6_L7", commercial: "license-L2_L3_L4", modify: "license-L2_L3_L5_L6", modifyc: "license-L2_L3" } },
  qwant: { size: plain("small", "medium", "large"), color: { color: "coloronly", bw: "monochrome", ...plain(...COLOURS) }, type: { photo: "photo", clipart: "clipart", gif: "animatedgif" }, time: { 86400: "day", 604800: "week", 2592000: "month" }, lic: { pd: "public", share: "share", commercial: "shareCommercially", modify: "modify", modifyc: "modifyCommercially" } },
  yandex: { size: plain("small", "medium", "large"), color: { color: "color", bw: "gray", teal: "cyan", purple: "violet", ...plain("red", "orange", "yellow", "green", "blue", "white", "black") }, type: { photo: "photo", clipart: "clipart", line: "lineart" }, layout: { square: "square", wide: "horizontal", tall: "vertical" } },
};
function imageParams(engine) {
  const on = Object.entries(imageFilters()).map(([k, v]) => [k, IMAGE_WORDS[engine][k]?.[v]]).filter(([, w]) => w);
  if (!on.length) return "";
  if (engine === "google") return "&tbs=" + encodeURIComponent(on.map(([, w]) => w).join(","));
  if (engine === "bing") return "&qft=" + encodeURIComponent(on.map(([, w]) => "+filterui:" + w).join(""));
  const names = engine === "qwant" ? { size: "size", color: "color", type: "imagetype", time: "freshness", lic: "license" } : { size: "isize", color: "icolor", type: "type", layout: "iorient" };
  return on.map(([k, w]) => `&${names[k]}=${w}`).join("");
}
function imageFits(i, k, v) {
  const long = Math.max(i.w, i.h), r = i.w / i.h;
  if (k === "size") return v === "small" ? long < 400 : v === "medium" ? long >= 400 && long <= 1024 : v === "large" ? long > 1024 : i.w * i.h >= 4e6;
  if (k === "layout") return v === "square" ? r > 0.9 && r < 1.1 : v === "wide" ? r >= 1.1 : r <= 0.9;
  if (k === "time") return i.ts >= Date.now() / 1000 - v;
  if (k === "lic") {
    // Everything on Wikimedia Commons may be shared, changed and sold, under the licence it shows.
    const l = licenceKind(i), free = i.via === "Wikimedia Commons";
    return v === "cc" ? !["unknown", "pd"].includes(l) : v === "pd" ? ["pd", "cc0"].includes(l) : v === "by" || v === "bysa" ? l === v : v === "other" ? false : free;
  }
  if (k === "type") return ({ photo: /\.jpe?g$/i, clipart: /\.svg$/i, line: /\.svg$/i, gif: /\.gif$/i })[v].test(String(i.full || "").split("?")[0]);
  return false;
}
const IMAGE_KNOWS = { commons: ["size", "layout", "type", "time", "lic"], wikipedia: ["size", "layout", "type"], qwant: ["size", "layout"], helper_brave: ["size", "layout"] };
for (const [n, src] of Object.entries(IMAGE_SOURCES)) {
  const run = src.run, words = IMAGE_WORDS[n.replace("helper_", "")];
  src.run = async (q, o) => {
    const rest = Object.entries(imageFilters()).filter(([k, v]) => !words?.[k]?.[v]);
    if (rest.some(([k]) => !IMAGE_KNOWS[n]?.includes(k))) return [];
    return (await run.call(src, q, o)).filter(i => rest.every(([k, v]) => imageFits(i, k, v)));
  };
}
// One of each picture: the same picture address (whatever size it's asked for), small picture or page address is shown once.
const pictureKey = u => /^data:/.test(u) ? u : urlKey(u.replace(/\/thumb(\/.+\.\w+)\/[^/]*$/, "$1").replace(/-\d+x\d+(?=\.\w+($|\?))/, "").replace(/([?&])(w|h|width|height|resize|fit|quality|q|auto|format|fm|crop|dpr|strip|ssl)=[^&]*/g, (m, a) => a === "?" ? "?" : ""));
function uniqueImages(list) {
  const seen = new Set();
  return list.filter(i => {
    const keys = [i.full && pictureKey(i.full), i.thumb && (/encrypted-tbn|bing\.(com|net)\/th/.test(i.thumb) ? i.thumb : pictureKey(i.thumb)), i.url && "page " + urlKey(i.url)].filter(Boolean), had = keys.some(k => seen.has(k));
    for (const k of keys) seen.add(k);
    return !had;
  });
}
// Shopping: with the helper, stores' and engines' shopping pages are read and become product cards:
// Amazon, eBay, Google Shopping, Bing Shopping and the big stores in your country (STORES in helper.js).
const SHOP_FOR = { shopping: ["amazon", "ebay", "googleshop", "bingshop", "@stores"], reviews: ["amazon"] };
function cardSourcesFor(topic) {
  const out = {};
  if (CARD_SOURCES[topic]) out[topic] = CARD_SOURCES[topic];
  if (topic === "jobs") Object.assign(out, jobSourcesFor());
  if (topic === "apps") Object.assign(out, appSourcesFor());
  if (topic === "opensource") Object.assign(out, altSourcesFor());
  Object.assign(out, sectionSourcesFor(topic));
  for (const id of SHOP_FOR[topic] || []) {
    if (id.startsWith("@")) {
      // (On a category page each store opens its own page for that category when it has one: storeReader.)
      for (const st of STORES[regionId] || []) { const r = storeReader(st);
        out["store_" + st[0]] = { ...r, enabled: () => !!helperVersion(), run: (q, o = {}) => {
          const inCat = shopCategory?.q === q ? shopCategory : null;
          return r.run(q, { ...o, cat: inCat ? { name: inCat.name, word: inCat.cat?.word || q } : null });
        } }; }
      continue;
    }
    const src = STORE_SOURCES[id];
    // On a category page every item read there is in that category (the stores' search pages don't say an item's own).
    out["helper_" + id] = { name: src.name, paged: src.paged, enabled: () => !!helperVersion(), run: async (q, o = {}) => {
      const inCat = shopCategory?.q === q ? shopCategory : null;
      const list = await src.run(q, { ...o, region: regionId, cat: inCat ? inCat.cat : null });
      return inCat ? list.map(p => p.card && !p.card.category ? { ...p, card: { ...p.card, category: inCat.name } } : p) : list;
    } };
  }
  return out;
}
const lockedFor = sources => helperVersion() ? [] : Object.entries(sources).filter(([n]) => /^(helper|store|jobsite|site)_/.test(n)).map(([, s]) => s.name);

// The tabs. "kind" picks how results are drawn; "subs" are the filters under a tab. A sub can set a
// topic (its sites and cards), add a word to the search ("suffix"), or bring its own sources.
const TABS = [
  { id: "all",      name: "All",      kind: "web", subs: [
    { id: "all", name: "Everything" }, { id: "recipes", name: "Recipes", topic: "recipes", kind: "frontend", app: "shop" }, { id: "events", name: "Events", topic: "events", kind: "frontend", app: "shop" },
    { id: "movies", name: "Movies & TV", topic: "movies", kind: "frontend", app: "shop" }, { id: "learn", name: "Learn", topic: "learn" } ] },
  // AI is llama.cpp's own web UI (projects/llama-ui, built into ai/), shown inside the page; ai.js answers it.
  { id: "ai",       name: "AI",       kind: "frontend", app: "ai" },
  { id: "shopping", name: "Shopping", kind: "web", shop: true, subs: [
    { id: "products", name: "🛍️ Products", topic: "shopping", kind: "frontend", app: "shop" }, { id: "houses", name: "🏠 Houses", topic: "houses", kind: "frontend", app: "shop" }, { id: "cars", name: "🚗 Cars", topic: "cars", kind: "frontend", app: "shop" } ] },
  { id: "images",   name: "Images",   kind: "images", sources: IMAGE_SOURCES, noun: "images" },
  // Videos is Materialious itself (projects/materialious, built into youtube/), shown inside the page.
  { id: "videos",   name: "Videos",   kind: "frontend", app: "youtube" },
  // Music is Beatbump itself (its published front end and its Go server, both inside Unitex Helper).
  // Translate is still a port of Lingva (translate.js).
  { id: "music",    name: "Music",    kind: "frontend", app: "music" },
  { id: "news",     name: "News",     kind: "list",   sources: NEWS_SOURCES, noun: "news stories" },
  { id: "maps",     name: "Maps",     kind: "list",   sources: PLACE_SOURCES, noun: "places" },
  // Books is set up like Shopping: the same shop (shop/), fed by Unitex's book search; research papers stay a list.
  { id: "books",    name: "Books",    kind: "frontend", app: "shop", shop: true, sources: BOOK_SOURCES, noun: "books", subs: [
    { id: "all", name: "📚 Books" }, { id: "free", name: "🆓 Free to read", free: true }, { id: "learn", name: "🎓 Learn", suffix: "textbook" },
    { id: "research", name: "🔬 Research papers", kind: "list", sources: PAPER_SOURCES, view: "papers", noun: "papers" }] },
  { id: "jobs",     name: "Jobs",     kind: "web", topic: "jobs", more: true },
  // Apps is Flathub's own front end (projects/flathub-website, built into appstore/), showing apps from every store.
  { id: "apps",     name: "Apps",     kind: "frontend", app: "appstore", topic: "apps" },
  { id: "games",    name: "Games",    kind: "frontend", app: "arcade", more: true },
  { id: "alternatives", name: "Alternatives", kind: "web", topic: "opensource", more: true },
  { id: "travel",   name: "Travel",   kind: "web", topic: "travel", more: true },
  { id: "translate", name: "Translate", kind: "translate", more: true },
].filter(t => t.id !== "ai" || aiEnabled());
if (!TABS.some(t => t.id === tab)) tab = "all";
// The current tab with its sub-filter applied.
function cur() {
  const t = TABS.find(x => x.id === tab);
  const s = t.subs?.find(x => x.id === sub) || t.subs?.[0] || {};
  return { ...t, ...s, id: t.id, name: t.name, sub: s.id || "", subName: s.name, view: s.view || t.id, topic: s.topic || t.topic || "all", noun: s.noun || t.noun };
}

// ---------- drawing ----------

function fuse(lists) {
  // Metasearch ranking: a page that several engines rank highly comes first (reciprocal rank fusion).
  const byKey = new Map();
  for (const list of lists) {
    const place = new Map(); // an engine may list the same page twice
    list.forEach(r => {
      if (!r || !safeUrl(r.url)) return;
      const k = urlKey(r.url);
      if (!place.has(k)) place.set(k, place.size);
      const pos = place.get(k);
      const seen = byKey.get(k);
      // A big engine's top result counts more than a small index's.
      const score = trustOf(r.via) / (pos + 3);
      r = { ...r, title: tidyTitle(r.title, r.url) };
      if (seen) {
        if (seen.via.includes(r.via)) return;
        seen.score += score;
        seen.via.push(r.via);
        seen.image ||= r.image;
        if ((r.snippet || "").length > (seen.snippet || "").length) seen.snippet = r.snippet;
      } else byKey.set(k, { ...r, via: [r.via], score });
    });
  }
  return [...byKey.values()].sort((a, b) => b.score - a.score);
}

// "Python (programming language) - Wikipedia" → "Python (programming language)": the site's name is shown above.
// The site's own name is learned from there too: "… - Better Homes and Gardens" on bhg.com.au, "… | Swans Plumbing" on swansplumbing.com.au.
const learnedNames = new Map();
function tidyTitle(t, url) {
  const m = String(t || "").match(/^(.{2,}?)\s+[-|–—·:]\s+([^-|–—·]{2,40})$/);
  if (!m) return t;
  const tail = m[2].toLowerCase().replace(/[^a-z0-9]/g, ""), h = host(url).toLowerCase().replace(/[^a-z0-9]/g, ""), name = siteName(url).toLowerCase().replace(/[^a-z0-9]/g, "");
  const root = (siteRoot(url) || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const initials = m[2].split(/[\s&]+/).filter(w => w && !/^(and|of|the|for)$/i.test(w)).map(w => w[0].toLowerCase()).join("");
  const isSite = tail && (h.includes(tail) || tail.includes(name) || name.includes(tail) || (root.length >= 2 && initials === root));
  if (isSite && root && /[A-Z]/.test(m[2]) && !learnedNames.has(root)) learnedNames.set(root, m[2].trim());
  return isSite ? m[1] : t;
}

// Take turns between sources, dropping repeats.
function roundRobin(lists, key = r => urlKey(r.url)) {
  const out = [], seen = new Set();
  const queues = lists.map(l => [...l]);
  while (queues.some(q => q.length)) for (const q of queues) {
    const r = q.shift();
    if (!r || !safeUrl(r.url) || seen.has(key(r))) continue;
    seen.add(key(r)); out.push(r);
  }
  return out;
}

// "Google", "Bing", "Qwant" → "Google · Bing · Qwant"
const viaText = via => [...new Set(via)].join(" · ");

// "en.wikipedia.org" → "Wikipedia", "www.abc.net.au" → "Abc"; known sites by name.
const SITE_NAMES = { "wikipedia.org": "Wikipedia", "reddit.com": "Reddit", "news.ycombinator.com": "Hacker News", "github.com": "GitHub", "stackoverflow.com": "Stack Overflow", "youtube.com": "YouTube", "abc.net.au": "ABC", "bbc.com": "BBC", "bbc.co.uk": "BBC", "theguardian.com": "The Guardian", "nytimes.com": "The New York Times",
  "news.com.au": "news.com.au", "smh.com.au": "The Sydney Morning Herald", "theage.com.au": "The Age", "afr.com": "Australian Financial Review", "theaustralian.com.au": "The Australian", "9news.com.au": "9News", "7news.com.au": "7NEWS",
  "sbs.com.au": "SBS", "heraldsun.com.au": "Herald Sun", "dailytelegraph.com.au": "The Daily Telegraph", "couriermail.com.au": "The Courier-Mail", "perthnow.com.au": "PerthNow", "watoday.com.au": "WAtoday", "brisbanetimes.com.au": "Brisbane Times",
  "canberratimes.com.au": "The Canberra Times", "crikey.com.au": "Crikey", "theconversation.com": "The Conversation", "finance.yahoo.com": "Yahoo Finance", "news.yahoo.com": "Yahoo News", "yahoo.com": "Yahoo", "reuters.com": "Reuters", "apnews.com": "AP News",
  "bloomberg.com": "Bloomberg", "cnn.com": "CNN", "cnbc.com": "CNBC", "washingtonpost.com": "The Washington Post", "wsj.com": "The Wall Street Journal", "ft.com": "Financial Times", "economist.com": "The Economist", "rnz.co.nz": "RNZ", "nzherald.co.nz": "NZ Herald",
  "stuff.co.nz": "Stuff", "cbc.ca": "CBC", "aljazeera.com": "Al Jazeera", "skynews.com.au": "Sky News Australia", "news.sky.com": "Sky News", "rba.gov.au": "Reserve Bank of Australia", "amazon.com.au": "Amazon", "ebay.com.au": "eBay" };
// Lines a news or shop page puts in front of every article, picked up as the snippet: dropped.
const SNIPPET_JUNK = /\b(you have reached your maximum number of saved items\.?\s*remove items from your saved list to add more\.?|save this article for later\.?|add articles to your saved list and come back to them any time\.?|sign up (now )?for (our|the) [\w ]{2,30}newsletter\.?|we use cookies[^.]*\.|this article is more than \d+ (years?|months?) old\.?|subscribe (now )?to (continue|read)[^.]*\.)\s*/gi;
const cleanSnippet = s => String(s || "").replace(SNIPPET_JUNK, "").replace(/^\s*[.·•|-]\s*/, "").trim();
function siteName(url) {
  const h = host(url);
  const k = Object.keys(SITE_NAMES).find(d => h === d || h.endsWith("." + d));
  if (k) return SITE_NAMES[k];
  const learned = learnedNames.get((siteRoot(url) || "").toLowerCase().replace(/[^a-z0-9]/g, ""));
  if (learned) return learned;
  const root = siteRoot(url) || h;
  return root.charAt(0).toUpperCase() + root.slice(1);
}
// A video site, a video page, or something with a length or a player.
const VIDEO_HOSTS = /(^|\.)(youtube\.com|youtu\.be|vimeo\.com|dailymotion\.com|twitch\.tv|tiktok\.com|rumble\.com|odysee\.com|bitchute\.com|bilibili\.com|nicovideo\.jp|ted\.com|streamable\.com|archive\.org|commons\.wikimedia\.org|images\.nasa\.gov|vk\.com|ok\.ru|9gag\.com|imdb\.com|metacafe\.com|veoh\.com|brightcove\.net|jwplayer\.com|wistia\.com|loom\.com|kick\.com|peertube\.[a-z.]+|tube\.[a-z.]+|video\.[a-z.]+)$/i;
function isVideo(v) {
  try {
    const u = new URL(v.url);
    if (/(^|\.)youtube\.com$/.test(u.hostname)) return /^\/(watch|shorts\/|live\/|embed\/)/.test(u.pathname);
    if (/(^|\.)imdb\.com$/.test(u.hostname)) return /\/video\//.test(u.pathname);
    if (/(^|\.)archive\.org$/.test(u.hostname)) return /^\/(details|embed)\//.test(u.pathname) && !!(v.secs || v.embed || v.file || v.via === "Internet Archive");
    if (/wikipedia\.org$/.test(u.hostname)) return false;
    if (/commons\.wikimedia\.org$/.test(u.hostname)) return !!(v.file || v.secs) || /\.(webm|ogv|mp4|mpg)$/i.test(u.pathname);
    if (v.secs || v.embed || v.file) return true;
    return VIDEO_HOSTS.test(u.hostname) || /\/(watch|video|videos|v|embed|clip|clips|reel|shorts)(\/|$|\?)|\.(mp4|webm|m3u8)$/i.test(u.pathname) || /facebook\.com$/.test(u.hostname) && /\/videos?\//.test(u.pathname);
  } catch { return false; }
}

// The image row shown among the results (after the third one), like the engines' "Images" pack.
let imagePack = null;
// Google News links go through news.google.com: the story's own website is the one that counts.
const pageOf = (r, url) => /news\.google\.com/.test(url) && r.domain && !/google/.test(r.domain) ? "https://" + r.domain + "/" : url;
function resultItem(r) {
  const url = safeUrl(r.url);
  if (!url) return null;
  const path = new URL(url).pathname.replace(/\/$/, "");
  const via = [].concat(r.via);
  return el("li", { className: "result" + (r.image || r.thumb ? " has-thumb" : "") },
    el("div", { className: "r-body" },
      el("div", { className: "r-src" }, el("span", { className: "r-fav" }, domainIcon(r.domain || host(url))),
        el("span", { className: "r-who" }, el("strong", { textContent: r.outlet && /news\.google\.com/.test(url) ? r.outlet : siteName(url) }),
          el("span", { className: "r-site", textContent: /news\.google\.com/.test(url) ? (r.domain && !/google/.test(r.domain) ? r.domain : "") : `${new URL(url).origin}${path.length > 1 && breadcrumb(url) ? " › " + breadcrumb(url) : ""}` }))),
      el("a", { className: "r-title", href: url, rel: "noopener", textContent: r.title }),
      cleanSnippet(r.snippet) && el("p", { className: "r-snippet" }, ...highlighted(cleanSnippet(r.snippet), query)),
      el("p", { className: "r-meta" }, viaLabel(via, pageOf(r, url), r.outlet) && el("span", { className: "via", textContent: "found by " + viaLabel(via, pageOf(r, url), r.outlet) }), r.meta && el("span", { textContent: r.meta }))),
    (r.image || r.thumb) && el("img", { className: "r-thumb", src: r.image || r.thumb, alt: "", loading: "lazy", referrerPolicy: "no-referrer", onerror() { this.remove(); } }));
}

// The website an image is on (flickr.com, wikipedia.org…), shown before the engine that found it.
const imgSite = i => String(i.site && /\./.test(i.site) && !/\s/.test(i.site) ? i.site : host(i.url) || i.via).replace(/^www\./, "");
function imageTile(i) {
  const url = safeUrl(i.url), thumb = safeUrl(i.thumb);
  if (!url || !thumb) return null;
  return el("a", { className: "img-tile", href: url, rel: "noopener", title: i.title || "" },
    el("img", { src: thumb, alt: i.title || "", loading: "lazy", referrerPolicy: "no-referrer", onerror() { this.closest(".img-tile").remove(); } }),
    el("span", { className: "img-via" }, el("b", { textContent: imgSite(i) }), !isSelf(i.via, i.url, imgSite(i)) && el("small", { textContent: " · " + i.via })));
}

function mediaCard(i, kind) {
  const url = safeUrl(i.url);
  if (!url) return null;
  const thumb = safeUrl(i.thumb);
  return el("a", { className: `media-card ${kind}`, href: url, rel: "noopener" },
    el("div", { className: "media-thumb" }, thumb && el("img", { src: thumb, alt: "", loading: "lazy", referrerPolicy: "no-referrer", onerror() { this.remove(); } })),
    el("div", { className: "media-body" },
      el("strong", { textContent: i.title }),
      i.meta && el("small", { textContent: i.meta }),
      el("span", { className: "via", textContent: "found by " + i.via })));
}

// ---------- which sources ran: the status bar ----------

// ---------- Search engines and sources ----------
// One list of every search engine, source and website for the current search, each with what it
// returned. Untick one to leave it out. It's a dropdown in the tools row, and part of the filters
// on Shopping, Jobs and the other card pages.
let panelState = { settled: [], sources: {}, locked: [] };
const ENGINE_KEYS = /^(helper_(google|bing|brave|mojeek|yandex)|qwant|mwmbl|stract|alexandria|wiby|marginalia|duckduckgo)$/;
const WEBSITE_KEYS = /^(helper_(amazon|ebay|googleshop|bingshop|app_)|store_|jobsite_|jobs_|app_|listing_|site_)/;

function sourceRows() {
  const { settled, sources } = panelState;
  const byName = Object.fromEntries(settled.map(x => [x.n, x]));
  const on = !!helperVersion();
  const rows = [];
  const state = (key, src, isOff) => {
    const r = byName[key];
    const locked = src && src.enabled && !src.enabled() && /^(helper|store|jobsite|site)_/.test(key);
    if (isOff) return { st: "off", note: "left out" };
    if (locked) return { st: "locked", note: "needs Unitex Helper" };
    if ((!r || r.err) && restingUntil(key)) return { st: "wait", note: `not answering lately: resting until ${new Date(restingUntil(key)).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`, wake: key };
    if (!r) return { st: "wait", note: query ? "searching…" : "" };
    if (r.err && r.err.solveUrl && needsPerson(r.err)) return { st: "bad", note: r.err.message.replace(/\s*\(open .*\)$|\s*—.*$/, ""), solve: r.err.solveUrl };
    return r.err ? { st: "bad", note: r.err.message } : { st: "ok", note: `${r.r.length} found` };
  };
  // The topic's websites (realestate.com.au, SEEK, JB Hi-Fi…), with their own reader when Unitex has one.
  const topic = topicById(topicId);
  const sites = topic.id !== "all" && cur().kind === "web" ? topicSites(topic) : [];
  const readerFor = st => SITE_READERS[st.domain] && sources[SITE_READERS[st.domain]] ? SITE_READERS[st.domain] : Object.keys(sources).find(n => {
    const k = n.replace(/^(store|helper|jobsite|jobs|listing|site)_/, "");
    return nameKey(sources[n].name) === nameKey(st.name) || (/^(store|jobsite|site|listing)_/.test(n) && st.domain.split(/[./]/).includes(k)) || (k === "googleshop" && st.domain === "google.com/shopping") || (n === "listing_" + Object.keys(LISTING_SITES).find(x => LISTING_SITES[x].name === st.domain));
  });
  const listed = new Set();
  const found = d => settled.flatMap(x => x.r || []).filter(r => { const h = host(r.url); return h === d || h.endsWith("." + d); }).length;
  for (const st of sites) {
    const key = readerFor(st);
    if (key) listed.add(key);
    const isOff = offSites.has(st.domain) || (key && srcOff(key));
    const s0 = key ? state(key, sources[key], isOff) : isOff ? { st: "off", note: "left out" } : on ? { st: settled.length ? "ok" : "wait", note: settled.length ? `${found(st.domain)} found through the engines` : query ? "searching…" : "" } : { st: "locked", note: "needs Unitex Helper" };
    rows.push({ group: SITES_LABEL[topic.id] || "Websites", label: st.name, domain: st.domain, ...s0, off: isOff,
      toggle: () => { const off = !isOff; for (const [set, k, sk] of [[offSites, st.domain, "unitex.offsites"], ]) { off ? set.add(k) : set.delete(k); store.set(sk, [...set]); } if (key) toggleSrc(key, off); } });
  }
  for (const [n, src] of Object.entries(sources)) {
    if (listed.has(n)) continue;
    if (src.enabled && !src.enabled() && !/^(helper|store|jobsite|site)_/.test(n)) continue; // doesn't apply to this search
    const isOff = srcOff(n);
    rows.push({ group: ENGINE_KEYS.test(n) ? "Search engines" : WEBSITE_KEYS.test(n) ? (SITES_LABEL[topic.id] || "Websites") : "Sources", label: src.name.replace(/ \((through|via) .*\)$/, ""), key: n, ...state(n, src, isOff), off: isOff,
      toggle: () => { toggleSrc(n, !isOff); } });
  }
  // The businesses (property sites, stores, job sites…) first, then the engines.
  const order = [SITES_LABEL[topic.id] || "Websites", "Websites", "Search engines", "Sources"];
  return rows.sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group));
}

// Ticks wait for Save: nothing searches again until you press it. Kept outside the list, so a redraw while
// results come in doesn't lose them.
const pendingSrc = new Map(); // row id → wanted on/off
const rowId = r => r.key || "site:" + r.domain || r.label;
function saveSources() {
  for (const r of sourceRows()) if (pendingSrc.has(rowId(r)) && pendingSrc.get(rowId(r)) === r.off) r.toggle();
  pendingSrc.clear();
  pickerOpen = false;
  go();
}
function sourcesList() {
  const rows = sourceRows();
  for (const [id, on] of pendingSrc) { const r = rows.find(x => rowId(x) === id); if (!r || on === !r.off) pendingSrc.delete(id); }
  const save = el("button", { type: "button", className: "sp-save", hidden: !pendingSrc.size, onclick: e => { e.stopPropagation(); saveSources(); } });
  const label = () => { save.textContent = "Save"; save.hidden = !pendingSrc.size; };
  label();
  const groups = [...new Set(rows.map(r => r.group))];
  return el("div", { className: "sp-list" }, ...groups.map(g => el("div", { className: "sp-group" }, el("h4", { textContent: g }),
    ...rows.filter(r => r.group === g).map(r => el("label", { className: "sp-row " + r.st, title: r.note },
      el("input", { type: "checkbox", checked: pendingSrc.has(rowId(r)) ? pendingSrc.get(rowId(r)) : !r.off, disabled: r.st === "locked",
        onchange() { this.checked === !r.off ? pendingSrc.delete(rowId(r)) : pendingSrc.set(rowId(r), this.checked); label(); } }),
      r.domain ? domainIcon(r.domain) : el("span", { className: "sp-dot" }),
      el("span", { className: "sp-name", textContent: r.label }),
      el("small", { textContent: r.note }),
      r.wake && el("button", { type: "button", className: "sp-solve", textContent: "Try now", onclick: e => { e.preventDefault(); e.stopPropagation(); wakeSource(r.wake); go(); } }),
      r.solve && el("button", { type: "button", className: "sp-solve", textContent: "Solve", title: "Opens the page so you can do its check; Unitex tries again when you come back",
        onclick: e => { e.preventDefault(); e.stopPropagation(); solveCheck(r.solve); } }))))),
    rows.some(r => r.st === "locked") && el("a", { className: "sp-helper", href: "install.html", textContent: "Get Unitex Helper to search the locked ones" }),
    (offSources.size || offSites.size) ? el("button", { type: "button", className: "chip", textContent: "Turn everything back on", onclick: () => { pendingSrc.clear(); offSources.clear(); offSites.clear(); store.set("unitex.off", []); store.set("unitex.offsites", []); go(); } }) : null,
    save);
}

const countrySelect = () => {
  const s = el("select", { className: "f-input tool-select", ariaLabel: "Country" }, ...REGIONS.map(r => el("option", { value: r.id, textContent: r.name, selected: r.id === regionId })));
  s.onchange = () => { setRegion(s.value); go(); };
  return s;
};

// Solve: the site's check opens in a new tab (with your cookies, like the helper uses). When you come back
// to Unitex, that site is asked again.
function solveCheck(url) {
  if (!window.unitexApp?.open(url)) open(url, "_blank", "noopener");
  addEventListener("focus", () => { helperCache.delete(url); for (const [k, v] of settleCache) v.p.then(x => { if (x.err) settleCache.delete(k); }); setTimeout(go, 300); }, { once: true });
}

// The "Search engines and sources" dropdown for the tools row.
let pickerOpen = false;
function sourcesPicker() {
  const rows = sourceRows();
  const used = rows.filter(r => !r.off && r.st !== "locked").length;
  const toSolve = rows.filter(r => r.solve).length;
  const pop = el("div", { className: "tool-pop", hidden: !pickerOpen }, sourcesList());
  const btn = el("button", { type: "button", className: "tool-btn" + (offSources.size || offSites.size ? " on" : ""), textContent: `Search engines and sources · ${used} of ${rows.length}${toSolve ? ` · ⚠ ${toSolve} to solve` : ""} ▾`,
    onclick: e => { e.stopPropagation(); pickerOpen = !pickerOpen; pop.hidden = !pickerOpen; } });
  return el("div", { className: "tool-dd" }, btn, pop);
}
document.addEventListener("click", e => { if (pickerOpen && !e.target.closest(".tool-dd")) { pickerOpen = false; document.querySelectorAll(".tool-pop").forEach(p => { p.hidden = true; }); } });

// The tools row under the tabs on the All tab (and other list pages): engines and sources, and the country.
function renderTools() {
  const c = cur();
  if (c.kind !== "web") return;
  fill($("tab-bar"), sourcesPicker(), el("label", { className: "tool-label" }, "Country ", countrySelect()));
  $("tab-bar").hidden = !query;
}

function renderSources(settled, sources, extraLocked = []) {
  panelState = { settled, sources, locked: extraLocked };
  const c = cur();
  if (c.kind === "web") renderTools();
  if (modeOn && !$("cards").hidden) drawCards();
  else if (["images", "cards", "list", "covers"].includes(c.kind) && tabItems.length) drawTab();
}

function renderNotice() {
  if (helperOutdated() && !helperUpdateDismissed()) { $("notice").replaceWith(Object.assign(helperUpdateBanner(), { id: "notice" })); return; }
  // One slim line, like an engine's notice; it can be closed for a day.
  const closedAt = store.get("unitex.notice.closed", 0);
  fill($("notice"),
    el("span", { textContent: "Partly working: Google, Bing, Brave, Mojeek and Yandex need the Unitex app or extension." }),
    el("a", { href: "install.html", textContent: "Install it" }),
    el("button", { type: "button", className: "notice-x", ariaLabel: "Close", textContent: "✕", onclick: () => { store.set("unitex.notice.closed", Date.now()); $("notice").hidden = true; } }));
  $("notice").className = "notice slim";
  $("notice").hidden = !!helperVersion() || Date.now() - closedAt < 86400000;
}

// ---------- topic box ----------

// What the sites row is called on each topic.
const SITES_LABEL = { houses: "Property sites", jobs: "Job sites", cars: "Car sites", shopping: "Stores", travel: "Travel sites", reviews: "Review sites",
  recipes: "Recipe sites", movies: "Film & TV sites", events: "Ticket sites", learn: "Learning sites", academic: "Research sites", opensource: "Alternative sites", games: "Game stores & reviews" };
// Sites Unitex reads itself (not only through the engines): their own result shows next to the site.
const SITE_READERS = { "realestate.com.au": "listing_realestate", "domain.com.au": "listing_domain", "seek.com.au": "jobsite_seek", "seek.co.nz": "jobsite_seek",
  "linkedin.com/jobs": "jobsite_linkedin", "au.indeed.com": "jobsite_indeed", "uk.indeed.com": "jobsite_indeed", "indeed.com": "jobsite_indeed", "ca.indeed.com": "jobsite_indeed", "nz.indeed.com": "jobsite_indeed", "jora.com": "jobsite_jora", "remoteok.com": "jobs_remoteok" };

// The topic's websites now live in "Search engines and sources"; the old row stays hidden.
function renderTopicSites(settled) {
  $("topic-sites").hidden = true;
  if (settled) { panelState = { ...panelState, settled }; if (modeOn && !$("cards").hidden) drawCards(); }
}

// ---------- rows & tabs ----------

const closeMore = () => document.querySelectorAll(".more-menu").forEach(m => { m.hidden = true; });
document.addEventListener("click", e => { if (!e.target.closest(".more-wrap")) closeMore(); });
addEventListener("scroll", closeMore, { passive: true });

function tabButton(t) {
  const b = el("button", { type: "button", role: "tab", textContent: t.name });
  b.setAttribute("aria-selected", t.id === tab);
  b.onclick = () => { if (tab !== t.id || t.id === "all") { tab = t.id; sub = ""; } userPicked = t.id !== "all"; if (t.id === "all") wholeWebFor = query; go(); };
  return b;
}

function renderTabs() {
  const main = TABS.filter(t => !t.more), more = TABS.filter(t => t.more);
  // All's topics (Recipes, Events, Movies & TV, Learn, Open source, Reviews) live in More, not in a row under the tabs.
  const allTopics = TABS.find(t => t.id === "all").subs.filter(s => s.id !== "all");
  const topicOn = tab === "all" && allTopics.find(s => s.id === sub);
  const active = more.find(t => t.id === tab);
  const topicButton = s => { const b = el("button", { type: "button", role: "tab", textContent: s.name }); b.setAttribute("aria-selected", tab === "all" && sub === s.id); b.onclick = () => { menu.hidden = true; tab = "all"; sub = s.id; userPicked = true; go(); }; return b; };
  const menu = el("div", { className: "more-menu", hidden: true }, ...allTopics.map(topicButton), el("hr", { className: "more-sep" }),
    ...more.map(t => { const b = tabButton(t); b.onclick = () => { menu.hidden = true; tab = t.id; sub = ""; userPicked = true; go(); }; return b; }));
  const moreBtn = el("button", { type: "button", className: "more-btn", textContent: "More ▾", ariaHaspopup: "true" });
  moreBtn.onclick = e => {
    e.stopPropagation();
    const r = moreBtn.getBoundingClientRect();
    Object.assign(menu.style, { top: r.bottom + "px", left: Math.min(r.left, innerWidth - 190) + "px" });
    menu.hidden = !menu.hidden;
  };
  const tabsRow = main.map(tabButton);
  // While a topic from More is open, All isn't underlined; the topic shows next to it.
  if (topicOn) tabsRow[0].setAttribute("aria-selected", "false");
  fill($("tabs"), ...tabsRow, topicOn && topicButton(topicOn), active && tabButton(active), el("div", { className: "more-wrap" }, moreBtn, menu));
  // Before a search an area's start page has the home page's area tiles instead of the tabs (tabs are for results).
  // Maps' start is the map, filling the window under the floating header; Apps has the tiles over Flathub; Translate has
  // a small "View more" link at its foot instead of the area tiles.
  // Videos and AI have the area tiles inside their own page (bridge.js): under the big videos, and under the typing box.
  const videoStart = !query && cur().app === "youtube", aiStart = !query && cur().app === "ai";
  document.body.classList.toggle("video-start", videoStart);
  document.body.classList.toggle("ai-full", cur().app === "ai");
  const start = !query && cur().view !== "maps" && cur().kind !== "translate" && !videoStart && !aiStart;
  const mapFull = !query && cur().view === "maps";
  document.body.classList.toggle("map-full", mapFull);
  let tiles = $("area-tiles");
  if (!tiles) { tiles = el("div", { id: "area-tiles", className: "quick area-tiles", ariaLabel: "Areas" }); const w = viewAll(tiles); w.id = "area-tiles-wrap"; $("tabs").before(w); }
  // Apps is plain Flathub: its own header and search, without Unitex's tabs or search above it.
  const plain = cur().app === "appstore";
  document.body.classList.toggle("plain-frontend", plain);
  if (!start && typeof dropSideMenu === "function") dropSideMenu();
  $("tabs").hidden = start || plain || mapFull || videoStart || aiStart || (!!query && shopCategory?.q === query) || (!query && cur().kind === "translate"); $("area-tiles-wrap").hidden = !start;
  if (start) tiles.replaceChildren(...areaTileEls());
  if (start) tiles.querySelector(".on")?.scrollIntoView({ block: "nearest", inline: "center" });
  document.body.dataset.tab = tab;

  // The filters under the tab.
  const c = cur(), t = TABS.find(x => x.id === tab);
  const box = $("subtabs");
  // No row of sections under the tabs: an area's sections are links in its own menu (the shop's, see shopResults).
  if (true) { box.hidden = true; return; }
  fill(box, t.shop && el("span", { className: "row-label", textContent: t.id === "books" ? "Browse" : "Shop for" }), ...t.subs.map(s => {
    const b = el("button", { type: "button", className: "chip sub" + (s.id === c.sub ? " active" : ""), textContent: s.name });
    b.setAttribute("aria-pressed", s.id === c.sub);
    b.onclick = () => { sub = s.id; userPicked = true; go(); };
    return b;
  }));
  box.className = "subtabs" + (t.shop ? " departments" : "");
  box.hidden = false;
}
// The row of them for Videos and AI, which have it in their own page (bridge.js), so their links are whole addresses.
window.unitexAreaTiles = () => viewAll(el("div", { className: "quick area-tiles", ariaLabel: "Areas" }, ...areaTileEls().map(a => { if (a.href) { a.href = a.href; a.target = "_top"; } return a; })));
// The home page's area tiles (Shopping, Houses, Jobs…), each opening that area here.
function areaTileEls() {
  return areaChips(([t]) => TABS.some(x => x.id === t), (t, s) => t === tab && (!s || s === sub || (!sub && s === TABS.find(x => x.id === t)?.subs?.[0]?.id))).map(a => {
    a.onclick = e => { if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); const u = new URL(a.href); tab = u.searchParams.get("tab"); sub = u.searchParams.get("sub") || ""; userPicked = true; go(); };
    return a;
  });
}
// ---------- answer card ----------

function showDuckAnswer(d) {
  if (cur().id !== "all" || MODES[topicId]) return false; // the answer card belongs to the web results
  const text = d.Answer || d.AbstractText;
  if (!text) return false;
  renderAnswer({
    title: d.Heading || query, text: strip(String(text)), image: d.Image ? (d.Image.startsWith("http") ? d.Image : "https://duckduckgo.com" + d.Image) : null,
    url: d.AbstractURL, source: d.AbstractSource || "DuckDuckGo",
  });
  return true;
}

const normTitle = s => s.toLowerCase().replace(/\(.*?\)/g, "").replace(/[^a-z0-9 ]/g, "").trim();
async function wikiAnswer(q, id = runId) {
  const d = await getJson(`https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(q)}&srlimit=1&format=json&origin=*`);
  const title = d.query.search[0]?.title;
  // Only when the top article is really about the query, not just mentions it.
  const t = normTitle(title || ""), nq = normTitle(q);
  if (!t || !(t.includes(nq) || (nq.includes(t) && t.length >= nq.length * 0.6))) return;
  const s = await getJson(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/ /g, "_"))}`);
  if (id !== runId || q !== query || s.type === "disambiguation" || !s.extract || !$("answer").hidden) return;
  renderAnswer({ title: s.title, text: s.extract, image: s.thumbnail?.source, url: s.content_urls?.desktop?.page, source: "Wikipedia" });
}

// A search for a place ("Brisbane", "Eiffel Tower", "Bondi Beach") gets a place panel like Google's and
// Bing's: a map, what it is and where, its Wikipedia summary, facts, and Directions / map buttons.
const PLACE_KIND = { city: ["City", 11], town: ["Town", 13], village: ["Village", 14], suburb: ["Suburb", 14], neighbourhood: ["Neighbourhood", 15], quarter: ["Neighbourhood", 15],
  state: ["State", 6], country: ["Country", 4], island: ["Island", 11], beach: ["Beach", 15], national_park: ["National park", 11], attraction: ["Tourist attraction", 16], museum: ["Museum", 16],
  monument: ["Monument", 16], castle: ["Castle", 16], stadium: ["Stadium", 16], park: ["Park", 15], zoo: ["Zoo", 15], theme_park: ["Theme park", 15], university: ["University", 15], aerodrome: ["Airport", 13],
  administrative: ["Region", 9], peak: ["Mountain", 12], arts_centre: ["Arts centre", 16], theatre: ["Theatre", 16], library: ["Library", 16], hospital: ["Hospital", 16], gallery: ["Art gallery", 16], viewpoint: ["Lookout", 15], aquarium: ["Aquarium", 16], landmark: ["Landmark", 16], bay: ["Bay", 12], lake: ["Lake", 12], river: ["River", 11], bridge: ["Bridge", 16], tower: ["Tower", 16], cathedral: ["Cathedral", 16], place_of_worship: ["Place of worship", 16] };
async function placeAnswer(q, id = runId) {
  if (q.split(/\s+/).length > 5 || /\b(how|what|why|when|who|best|vs|buy|price|jobs?|recipe|review|weather|news|for sale|to rent)\b/i.test(q)) return;
  const [p] = await getJson(`https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(q)}&format=jsonv2&addressdetails=1&extratags=1&namedetails=1&limit=1&accept-language=en`, 5000);
  // What it is: its address type first ("suburb", "city"), then its map type ("tower", "beach"); any other well-known spot is a landmark.
  const kind = p && (PLACE_KIND[p.addresstype] || PLACE_KIND[p.type] || (+p.importance > 0.5 && /^(tourism|amenity|historic|leisure|building|man_made)$/.test(p.category) ? PLACE_KIND.landmark : null));
  const squash = s => String(s || "").toLowerCase().normalize("NFD").replace(/[^a-z0-9]/g, "");
  const name = p?.namedetails?.["name:en"] || p?.name;
  // Only a well-known place whose name is what was searched ("brisbane" is Brisbane, "london" is Greater London,
  // "python" is not a village somewhere).
  const names = [name, p?.name, p?.namedetails?.short_name, p?.namedetails?.alt_name, p?.namedetails?.official_name].filter(Boolean).map(squash), sq = squash(q);
  const named = names.some(n => n === sq || n.startsWith(sq) || sq.includes(n) || (+p.importance > 0.6 && n.includes(sq)));
  if (!kind || !name || +p.importance < 0.4 || !named) return;
  if (id !== runId || q !== query) return;
  const a = p.address || {}, x = p.extratags || {};
  const where = [a.city && a.city !== name && a.city, a.state !== name && a.state, a.country !== name && a.country].filter(Boolean).join(", ");
  const wiki = x.wikipedia?.match(/^en:(.+)$/)?.[1];
  const s = wiki ? await getJson(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(wiki.replace(/ /g, "_"))}`, 5000).catch(() => null) : null;
  if (id !== runId || q !== query) return;
  const lat = (+p.lat).toFixed(5), lon = (+p.lon).toFixed(5), z = kind[1];
  const label = encodeURIComponent([name, where].filter(Boolean).join(", "));
  const pop = x.population && (+x.population).toLocaleString();
  const facts = [["Population", pop], ["Elevation", x.ele && `${Math.round(x.ele)} m`], ["Opening hours", x.opening_hours], ["Phone", x.phone || x["contact:phone"]],
    ["Address", kind[1] >= 15 && [a.house_number && `${a.house_number} ${a.road || ""}`, a.road && !a.house_number && a.road, a.suburb || a.city, a.postcode].filter(Boolean).join(", ")]].filter(([, v]) => v);
  const site = safeUrl(x.website || x["contact:website"] || "");
  const btn = (text, href, primary) => el("a", { className: primary ? "btn-primary place-btn" : "chip place-btn", href, rel: "noopener", target: "_blank", textContent: text });
  fill($("answer"),
    el("iframe", { className: "place-map", title: `Map of ${name}`, loading: "lazy", referrerPolicy: "no-referrer-when-downgrade", src: `https://maps.google.com/maps?q=${label}&ll=${lat},${lon}&z=${z}&output=embed` }),
    el("h2", { textContent: name }),
    el("p", { className: "place-kind", textContent: [kind[0], where && `in ${where}`].filter(Boolean).join(" ") }),
    el("div", { className: "place-btns" },
      btn("Directions", `https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}`, true),
      btn("Google Maps", `https://www.google.com/maps/search/?api=1&query=${label}`),
      btn("Bing Maps", `https://www.bing.com/maps?cp=${lat}~${lon}&lvl=${z}&q=${label}`),
      btn("OpenStreetMap", `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=${z}/${lat}/${lon}`),
      site && btn("Website", site)),
    s?.extract && el("p", { className: "place-about", textContent: short(s.extract, 360) }),
    s?.content_urls && el("a", { href: s.content_urls.desktop.page, rel: "noopener", className: "answer-src" }, domainIcon("wikipedia.org"), "Wikipedia"),
    facts.length > 0 && el("dl", { className: "place-facts" }, ...facts.flatMap(([k, v]) => [el("dt", { textContent: k }), el("dd", { textContent: v })])));
  $("answer").classList.add("place");
  $("answer").hidden = false;
}

function renderAnswer(a) {
  $("answer").classList.remove("place");
  const url = safeUrl(a.url);
  fill($("answer"),
    a.image && el("img", { src: a.image, alt: "", className: "answer-img", onerror() { this.remove(); } }),
    el("h2", { textContent: a.title }),
    el("p", { textContent: short(a.text, 600) }),
    url && el("a", { href: url, rel: "noopener", className: "answer-src" }, domainIcon(host(url)), `Read more on ${a.source}`));
  $("answer").hidden = false;
}

// ---------- run a search ----------

let runId = 0;
let lastTopic = topicId;
document.addEventListener("unitex-saved-changed", () => { if (MODES[topicId] && !$("cards").hidden) drawCards(); });
// Each source's answer is kept for 2 minutes, so going back to a tab or a search is instant.
// onEach gets the answers so far every time one more source answers, so results show as they arrive.
const settleCache = new Map();
function runCached(n, s, q, page) {
  // (A category page reads the stores' own category, not a search: kept apart from the same words searched.)
  const key = [n, q, page, topicId, regionId, [...offSites].join(","), shopCategory?.q === q ? "cat:" + shopCategory.name : "", ...Object.entries(imageFilters()).flat()].join("|");
  const hit = settleCache.get(key);
  if (hit && Date.now() - hit.t < 120000) return hit.p;
  // No ads, whatever the source: anything an ad server links to or that's marked sponsored is dropped.
  // Like a metasearch engine: the web engines get 5 seconds and the page goes on without a slow one;
  // the shops, job and property sites (slower, but they are the results) get 15.
  const limit = s.group === "main" && !n.startsWith("listing_") ? 5000 : 15000;
  const p = withTimeout(Promise.resolve().then(() => s.run(q, { page })), limit).then(r => { const out = (r || []).filter(x => !isAdResult(x)); out.spell = r?.spell; return { n, r: out }; }, err => ({ n, err }));
  settleCache.set(key, { t: Date.now(), p });
  p.then(x => { if (x.err) settleCache.delete(key); if (!page) noteHealth(n, x); });
  return p;
}
// A source that fails 3 searches in a row rests for 6 hours instead of failing on every search; its row in
// "Search engines and sources" says so and has Try now. A CAPTCHA isn't counted: that one waits for Solve.
const REST_AFTER = 3, REST_FOR = 6 * 3600000;
function noteHealth(n, x) {
  const h = store.get("unitex.health", {});
  if (x.err && needsPerson(x.err)) return;
  if (x.err) { const f = h[n] || { fails: 0 }; f.fails++; if (f.fails >= REST_AFTER) f.until = Date.now() + REST_FOR; h[n] = f; }
  else if (h[n]) delete h[n]; else return;
  store.set("unitex.health", h);
}
const restingUntil = n => { const u = store.get("unitex.health", {})[n]?.until || 0; return u > Date.now() ? u : 0; };
function wakeSource(n) { const h = store.get("unitex.health", {}); delete h[n]; store.set("unitex.health", h); }
const settle = (sources, q, page = 0, onEach) => {
  const done = [];
  return Promise.all(Object.entries(sources)
    .filter(([n, s]) => (!s.enabled || s.enabled()) && !srcOff(n) && !restingUntil(n) && (!page || s.paged))
    .map(([n, s]) => runCached(n, s, q, page).then(x => { done.push(x); onEach?.(done.slice()); return x; })));
};
// Runs fn at most every 150 ms while answers keep coming in.
function throttled(fn) {
  let t = null;
  const run = () => { t = null; fn(); };
  return { now() { clearTimeout(t); t = null; }, soon() { if (!t) t = setTimeout(run, 150); } };
}
const MAIN_SOURCES = Object.fromEntries(Object.entries(SOURCES).filter(([, s]) => s.group === "main"));
const LOCKED_ENGINES = () => helperVersion() ? [] : HELPER_ENGINES.map(e => e.name);
const skeletons = n => Array.from({ length: n }, () => el("li", { className: "skeleton result-skel" }));
const empty = text => el("li", { className: "empty", textContent: text });

function mergeMain(settled) {
  const by = Object.fromEntries(settled.map(s => [s.n, s.r || []]));
  const directLists = Object.keys(LISTING_SITES).map(id => by["listing_" + id] || []);
  const engineLists = [...directLists, ...HELPER_ENGINES.map(e => by["helper_" + e.id] || [])];
  const indexLists = ["qwant", "mwmbl", "stract", "alexandria", "marginalia", "wiby"].map(n => by[n] || []);
  const otherLists = ["wikipedia", "duckduckgo", "reddit", "hackernews"].map(n => by[n] || []);
  // On a topic, the engines' site-restricted listings come first; other sources follow.
  const main = topicId !== "all"
    ? [...fuse(engineLists), ...fuse([...indexLists, ...otherLists])].filter((r, i, a) => a.findIndex(x => urlKey(x.url) === urlKey(r.url)) === i)
    : fuse([...engineLists, ...indexLists, ...otherLists]);
  return { main: rankResults(main, query), engineLists };
}

// The strip of images on the All tab uses a few fast sources; the Images tab uses them all.
const STRIP_SOURCES = Object.fromEntries(Object.entries(IMAGE_SOURCES).filter(([n]) => ["commons", "wikipedia", "helper_bing", "helper_google"].includes(n)));

// "Show more": reveals what's already loaded, then asks every source that can page for its next page.
// It keeps going as long as any source returns something new.
let more = null;
let spellHint = "";

// "Did you mean …?" and "Related searches", like the big engines.
// Shown only on the All tab, and only when a word looks misspelled: the suggestion changes a word that
// the results themselves hardly use (a real word, like "jaguar", turns up in the results).
function renderSpelling(results = []) {
  const box = $("did-you-mean");
  let hint = cur().id === "all" && !modeOn && spellHint && spellHint.toLowerCase() !== query.toLowerCase() ? spellHint : "";
  if (hint) {
    const have = new Set(query.toLowerCase().split(/\s+/)), want = new Set(hint.toLowerCase().split(/\s+/));
    const changed = [...have].filter(w => !want.has(w) && w.length > 2);
    const text = results.slice(0, 10).map(r => `${r.title} ${r.snippet || ""}`).join(" ").toLowerCase();
    if (!changed.length || changed.some(w => (text.match(new RegExp(`(?<![\\p{L}\\p{N}])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}])`, "gu")) || []).length >= 2)) hint = "";
  }
  fill(box, hint && el("span", {}, "Did you mean ", el("a", { href: "#", textContent: hint, onclick: e => { e.preventDefault(); query = hint; go(); } }), "?"));
  box.hidden = !hint;
}
async function renderRelated(q, id) {
  const box = $("related");
  box.hidden = true;
  const list = await fetchSuggestions(q).catch(() => []);
  if (id !== runId || !list.length) return;
  fill(box, el("h2", { textContent: "Related searches" }), el("div", { className: "related-grid" },
    ...list.map(s => el("a", { href: "search.html?" + new URLSearchParams({ q: s }), className: "related", onclick: e => { e.preventDefault(); query = s; rememberSearch(s); go(); window.scrollTo({ top: 0 }); } }, "🔍 ", ...highlighted(s, q)))));
  box.hidden = false;
}
const STEP = { web: 10, images: 40, videos: 24, books: 24, news: 20, papers: 15, maps: 50, code: 15 };
// When the Show more button comes near the screen, the next page is fetched ahead, so it's ready on click.
const moreObserver = "IntersectionObserver" in window ? new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) prefetchMore(); }, { rootMargin: "1500px" }) : null;
function prefetchMore() {
  const m = more;
  if (!m || m.busy || m.done || m.pf || m.aheadEmpty >= 2) return;
  m.pf = (async () => {
    m.page++;
    const n = await m.fetch(m.page);
    m.aheadEmpty = n ? 0 : (m.aheadEmpty || 0) + 1;
  })().finally(() => { m.pf = null; });
}
// Draws again without moving what you're looking at (Show more, or an answer or picture that came later).
function keepPlace(draw) {
  const y = scrollY, onMore = document.activeElement?.classList.contains("show-more");
  const all = () => [...document.querySelectorAll("#results a[href], #cards a[href], #media-grid a[href], #image-grid a[href]")];
  const seen = y ? all().find(a => { const r = a.getBoundingClientRect(); return r.height && r.bottom > 0 && r.top < innerHeight; }) : null, top = seen?.getBoundingClientRect().top;
  const out = draw();
  if (y) {
    const now = seen && (seen.isConnected ? seen : all().find(a => a.href === seen.href && a.className === seen.className));
    const by = now ? now.getBoundingClientRect().top - top : y - scrollY;
    if (Math.abs(by) >= 1) window.scrollBy({ top: by, behavior: "instant" });
  }
  if (onMore && !document.activeElement?.classList.contains("show-more")) document.querySelector(".show-more")?.focus({ preventScroll: true });
  return out;
}
function moreButton(kind, label) {
  if (!more) return null;
  const b = el("button", { type: "button", className: "show-more", textContent: more.done ? "That's everything the sources returned" : more.busy ? "Loading more…" : label, disabled: more.done || more.busy });
  b.onclick = () => showMore(kind);
  moreObserver?.observe(b);
  return b;
}
async function showMore(kind) {
  const m = more;
  if (!m || m.busy || m.done) return;
  // A page being fetched ahead: show its first answers as soon as there are any.
  if (m.pf) {
    if (keepPlace(() => m.reveal(kind))) { return; }
    m.busy = true; keepPlace(m.redraw);
    while (m.pf && m === more && !keepPlace(() => m.reveal(kind))) await new Promise(r => setTimeout(r, 150));
    m.busy = false;
    if (m !== more) return;
    if (!m.pf) { if (keepPlace(() => m.reveal(kind))) return; }
    else { keepPlace(m.redraw); return; }
  }
  if (keepPlace(() => m.reveal(kind))) { setTimeout(prefetchMore, 300); return; }
  m.busy = true; keepPlace(m.redraw);
  let added = 0;
  for (let tries = 0; tries < 3 && !added; tries++) {
    m.page++;
    added = await m.fetch(m.page);
    if (m !== more) return;
  }
  m.busy = false;
  if (!added) m.done = true;
  keepPlace(() => m.reveal(kind, true));
  keepPlace(m.redraw);
}

let shown = 10;
function drawResults(rest, c) {
  // On card searches (Shopping, Jobs, Houses…) only the cards are shown, not ordinary results.
  if (c.shop || MODES[topicId]) { $("results").replaceChildren(); return; }
  const list = rest.filter(r => !siteOff(r));
  const items = list.slice(0, shown).map(resultItem).filter(Boolean);
  if (imagePack && items.length) items.splice(Math.min(3, items.length), 0, imagePack);
  $("results").replaceChildren(...items);
  const b = moreButton("web", "Show more results");
  if (b && list.length) $("results").append(el("li", { className: "more-li" }, b));
}

// Searches from the All tab open in the mode they need (Houses, Jobs, Shopping…), like the engines'
// verticals; "Search the whole web instead" turns it off for that search.
let userPicked = new URLSearchParams(location.search).has("tab"), wholeWebFor = "", autoMode = null, autoFor = "";
const DEPARTMENTS = [["all", "", "All"], ["shopping", "products", "Shopping"], ["shopping", "houses", "Houses"], ["shopping", "cars", "Cars"],
  ["jobs", "", "Jobs"], ["travel", "", "Travel"], ["all", "events", "Events"], ["all", "recipes", "Recipes"], ["all", "movies", "Movies & TV"], ["games", "", "Games"], ["alternatives", "", "Alternatives"], ["images", "", "Images"], ["videos", "", "Videos"], ["news", "", "News"], ["maps", "", "Maps"], ["books", "", "Books"]];
function renderDepartment() {
  const d = $("dept");
  if (!d) return;
  const first = TABS.find(x => x.id === tab)?.subs?.[0]?.id || "";
  const cur0 = DEPARTMENTS.find(([t, s1]) => t === tab && s1 === (sub && sub !== first ? sub : (s1 ? sub : ""))) || DEPARTMENTS.find(([t]) => t === tab) || DEPARTMENTS[0];
  fill(d, ...DEPARTMENTS.map(([t, s1, name], i) => el("option", { value: i, textContent: name, selected: DEPARTMENTS[i] === cur0 })));
  d.onchange = () => { const [t, s1] = DEPARTMENTS[+d.value]; tab = t; sub = s1; userPicked = true; autoMode = null; go(); };
}

let savedRegion = null;
// ---------- front ends copied into Unitex (projects/, see scripts/build-projects.sh) ----------
// Each is served from its own folder and shown in a frame under Unitex's header and tabs.
// path(q) is the project's own address for a search; Unitex Helper is their server (bridge.js).
const GAME_KINDS = START.games.modes.slice(1).map(m => m[0]);
// The ☰ menu's kinds of games.
const GAME_CATS = [["⚔️", "Action", "action games"], ["🗺️", "Adventure", "adventure games"], ["🕹️", "Arcade", "arcade games"], ["🧩", "Puzzle", "puzzle games"], ["🏁", "Racing", "racing games"], ["🎯", "Shooting", "shooting games"], ["⚽", "Sports", "sports games"], ["👥", "Multiplayer", "multiplayer games"],
  ["🌐", "Io", "io games"], ["👆", "Hypercasual", "hypercasual games"], ["🃏", "Card games", "card games"], ["🀄", "Mahjong", "mahjong games"], ["♟️", "Strategy", "strategy games"], ["👻", "Horror", "horror games"], ["🍳", "Cooking", "cooking games"], ["❓", "Quiz", "quiz games"]];
const FRONTENDS = {
  // With the YouTube backend Materialious's home is its Subscriptions page, empty until you subscribe (its Home
  // button still opens it); before a search Videos opens recommended videos instead: more of what you last searched for, or what's trending.
  youtube: { name: "Materialious", path: q => {
    const recent = store.get("unitex.area.videos", []);
    if (q) { store.set("unitex.area.videos", [q, ...recent.filter(x => x.toLowerCase() !== q.toLowerCase())].slice(0, 8)); return `search/${encodeURIComponent(q)}`; }
    return ""; // Materialious's home: your subscriptions' videos, or trending ones when there are none
  } },
  // Beatbump lives inside Unitex Helper (it needs a site root of its own): its page is the helper's index.html.
  // Its own link for a question (?q=): another question starts another chat.
  ai: { name: "AI", path: q => {
    let last = {}; try { last = JSON.parse(sessionStorage.getItem("unitex.ai.at") || "{}"); } catch {}
    return !q ? "index.html" : last.q === q ? `index.html${last.at}` : `index.html?q=${encodeURIComponent(q)}`;
  } },
  // Shopping › Products is Vendure's Angular storefront (projects/vendure-storefront, built into shop/); its
  // Shop API is answered in the browser from the results Unitex's product finder leaves in sessionStorage (see prepare).
  shop: { name: "Shop", path: q => q ? `search?search=${encodeURIComponent(q)}` : "", prepare: shopResults, none: c => shopArea(c).none() },
  // Browser games: Bite Arcade's page design (scripts/build-arcade.py → arcade/), its games read live from many game
  // sites (arcade/js/live.js). Without a search, the category picked in the start; with one, the search and its filters.
  arcade: { name: "Games", path: q => {
    const at = GAME_KINDS.find(m => m === store.get("unitex.startmode.games"));
    if (!q) return at ? `category.html?c=${at}` : "";
    const f = store.get("unitex.form.games", {}), set = f._q === q ? f : {};
    const kind = set._q ? set.genre || "" : [...GAME_KINDS, "sports", "horror", "strategy", "mahjong", "cooking", "quiz"].find(k => new RegExp(`(^|\\s)\\.?${k}(\\s|$)`, "i").test(q)) || "";
    const what = set._q ? set.what || "" : q.replace(kind ? new RegExp(`(^|\\s)\\.?${kind}(?=\\s|$)`, "i") : /$^/, " ").replace(/\b(free|online|browser|games?)\b/gi, " ").replace(/\s+/g, " ").trim();
    return "category.html?" + new URLSearchParams(Object.entries({ c: kind, q: what, play: set.play || "", site: [].concat(set.site || []).join(",") }).filter(([, v]) => v));
  } },
  // Flathub's front end; its API is answered in the browser from Unitex's app search (window.unitexApps below).
  appstore: { name: "Apps", path: q => q ? `en/apps/search/?q=${encodeURIComponent(q)}` : "en/" },
  music: { name: "Beatbump", inHelper: "1.22.1", path: q => `index.html${q ? "?q=" + encodeURIComponent(q) : ""}` },
};
let frontendPath = null; // a page inside the front end to open next (a watch page, a channel…)
// The shop (Vendure's storefront, shop/) is the page for Shopping › Products and for Books: what the area finds
// is left in sessionStorage for its in-browser Shop API (projects/vendure-storefront/src/unitex). With a search:
// the results, grouped by store. Without one: the area's start page as the shop's home, its shelves (recent
// searches, "Popular in …") and categories. Shelves are kept for 30 minutes.
const bookItem = x => x?.url && x.title && { placeholder: "📖", title: x.title, url: x.url, image: x.thumb, price: x.price || (x.free ? "Free" : undefined), site: x.via, rating: x.rating,
  condition: x.free ? "Free to read" : x.borrow ? "Borrow" : undefined, details: [x.author && `By ${x.author}`, x.year && `Published ${x.year}`].filter(Boolean), cta: x.free || x.borrow ? "Read it at" : "View it at" };
// One item from any area's card: a product, home, car, listing, recipe, event or show.
const productItem = (x, emoji = "🛍️") => {
  const k = x?.card || {};
  const title = k.name || k.address || k.role || x?.title;
  if (!x?.url || !title) return null;
  const details = [
    k.kind === "house" && [k.beds && `${k.beds} bed`, k.baths && `${k.baths} bath`, k.cars && `${k.cars} car`].filter(Boolean).join(" · "), k.type, k.area,
    k.year && `${k.year}`, k.km && `${k.km} ${k.kmUnit || "km"}`, k.gearbox, k.fuel, k.body,
    k.when && `When: ${k.when}`, k.venue, k.place,
    k.time && `Takes ${k.time}`, k.cuisine, k.kind === "product" ? k.category && `Category: ${k.category}` : k.category,
    k.kind === "product" && k.shipping,
    k.years, k.network, Array.isArray(k.genres) && k.genres.join(", "), k.summary,
  ].filter(v => v && typeof v === "string");
  return { title, url: x.url, image: x.image || k.big, price: k.price, site: k.site || x.domain || x.via, rating: k.rating || k.stars, reviews: k.reviews, condition: k.condition || (typeof k.deal === "string" && k.deal[0].toUpperCase() + k.deal.slice(1)),
    details, placeholder: emoji, cta: k.kind === "recipe" ? "Get the recipe at" : k.kind === "event" ? "Tickets at" : k.kind === "show" ? "More at" : "View it at" };
};
const BOOK_SHELVES = {
  all: [["Popular fiction", "bestselling novels"], ["Classics", "classic literature"], ["Science fiction", "science fiction"], ["Biographies", "biography"]],
  free: [["Free classics", "classic literature"], ["Free adventure", "adventure"], ["Free mysteries", "detective"], ["Free poetry", "poetry"]],
  learn: [["Programming", "programming"], ["Mathematics", "mathematics"], ["Physics", "physics"], ["Economics", "economics"]],
};
const BOOK_CATS = [["🐉", "Fantasy", "fantasy"], ["🔎", "Mystery", "mystery"], ["💘", "Romance", "romance"], ["🚀", "Sci-fi", "science fiction"], ["📜", "History", "history"], ["🧠", "Psychology", "psychology"],
  ["🍳", "Cooking", "cookbook"], ["🧒", "Children's", "children's books"], ["💼", "Business", "business"], ["🎨", "Art", "art"], ["✍️", "Poetry", "poetry"], ["🧘", "Self-help", "self help"]];
const SHOP_AREAS = {
  books: { sources: () => BOOK_SOURCES, item: bookItem, recent: () => store.get("unitex.area.books", []), recentTitle: q => `Because you looked for ${q}`,
    query: (q, c) => c.suffix ? `${q} ${c.suffix}` : q, keep: (x, c) => !c.free || x.free,
    shelves: c => BOOK_SHELVES[c.sub] || BOOK_SHELVES.all, cats: () => BOOK_CATS, none: () => "No books found." },
};
// Every other area in the shop (Products, Houses, Cars, Recipes, Events, Movies & TV) is its topic:
// its readers (cardSourcesFor), its own searches, and its start page's shelves and categories (LANDINGS).
const SHOP_WORDS = { shopping: ["🛍️", "Keep shopping for", "products"], houses: ["🏠", "Homes like", "homes"], cars: ["🚗", "More like", "cars"],
  recipes: ["🍳", "More", "recipes"], events: ["🎟️", "More", "events"], movies: ["🎬", "More like", "shows"] };
const MOVIE_SHELVES = [["Streaming today", "@tvmaze:web"], ["On TV today", "@tvmaze:tv"], ["Top rated movies", "best movies of all time"], ["Popular TV", "popular tv series"]];
function shopArea(c) {
  if (c.id === "books") return SHOP_AREAS.books;
  const t = c.topic, L = LANDINGS[t] || LANDINGS.shopping, [emoji, again, noun] = SHOP_WORDS[t] || SHOP_WORDS.shopping;
  const val = v => typeof v === "function" ? v() : v;
  return { sources: () => ({ ...cardSourcesFor(t), ...listingSourcesFor(t) }), item: x => productItem(x, emoji), recent: () => areaSearches(t), recentTitle: q => `${again} ${q}`, use: L.use,
    shelves: () => t === "movies" ? MOVIE_SHELVES : L.rows(), cats: () => val(L.cats) || [],
    none: () => helperVersion() ? `No ${noun} found.` : `${c.subName || c.name} needs Unitex Helper to read the sites.` };
}
// Houses in Australia also read realestate.com.au and Domain directly (listings.js), as the list view does.
// (Their own entries in SOURCES only switch on while topicId is houses; these are for the shop.)
const listingSourcesFor = t => t === "houses" && regionId === "AU"
  ? Object.fromEntries(Object.keys(LISTING_SITES).map(id => ["listing_" + id, { name: LISTING_SITES[id].name, run: q => searchListings(id, q) }])) : {};
// Sites that asked for a CAPTCHA, bot check or cookie consent while the shop was being filled: shown above
// the shop with a Solve button (the list view has these in "Search engines and sources").
let shopProblems = [];
async function shopFind(a, c, q, limit, use) {
  if (SPECIAL_ROWS[q]) { const out = (await SPECIAL_ROWS[q]().catch(() => [])).map(x => a.item(x)).filter(Boolean); return limit ? out.slice(0, limit) : out; }
  let sources = a.sources();
  if (use) { const some = Object.fromEntries(Object.entries(sources).filter(([id]) => use.test(id))); if (Object.keys(some).length) sources = some; }
  const settled = await settle(sources, a.query ? a.query(q, c) : q);
  for (const { n, err } of settled) if (err?.solveUrl && needsPerson(err) && !shopProblems.some(p => p.n === n))
    shopProblems.push({ n, name: sources[n]?.name || n, why: err.message.replace(/\s*\(open .*\)$|\s*—.*$/, ""), url: err.solveUrl });
  const out = [];
  for (const { r } of settled) for (const x of r || []) { if (a.keep && !a.keep(x, c)) continue; const it = a.item(x); if (it) out.push(it); }
  return limit ? out.slice(0, limit) : out;
}
// The area's sections, shown as the first links of the shop's menu (bridge.js opens them in Unitex).
const shopNav = c => {
  const t = TABS.find(x => x.id === c.id);
  // Areas with their own start (Houses, Cars…) have their sections there and in the area tiles; Books' are here.
  if (c.id !== "books") return [];
  return (t?.subs || []).map(s => { const [emoji, ...name] = s.name.split(" "); return { name: name.join(" ") || s.name, emoji, tab: t.id, sub: s.id }; });
};
window.unitexGo = (t, s) => { tab = t; sub = s; userPicked = true; go(); };
// Items that came without a picture get their page's own (its social-share picture: pageImage in cards.js), as the
// card view does. At most 12 at a time, and the shop opens after 4 seconds with whatever has been found by then.
async function fillPictures(items) {
  const todo = items.filter(it => it && !it.image && /^https?:/.test(it.url || "")).slice(0, 12);
  if (!todo.length || typeof pageImage !== "function") return;
  await withTimeout(Promise.all(todo.map(it => pageImage(it.url).then(img => { if (img && !it.image) it.image = img; }))), 4000).catch(() => {});
}
async function shopResults(q, c) {
  const a = shopArea(c), area = c.id === "books" ? "books" : c.topic;
  let items, cats = [];
  shopProblems = [];
  if (q && shopCategory?.q === q) {
    // A category page: everything found goes under that category, and the area's categories are the shop's menu.
    const name = shopCategory.name;
    // With the stores' own category, only the stores that have it are read, at that category (not a search).
    // (Recipes: the sites with a category page of their own, CATEGORY_PAGES in landing.js.)
    const keys = shopCategory.cat ? Object.keys(shopCategory.cat).filter(k => k !== "word") : [];
    // (Shopping's categories are read at every shop: Amazon and eBay at their own category, the other stores at theirs
    // when they have one, Google and Bing Shopping for its words.)
    const use = keys.length && !shopCategory.cat.ebay && !shopCategory.cat.amazon ? new RegExp(`^(helper|site)_(${keys.join("|")})$`) : undefined;
    items = (await shopFind(a, c, q, undefined, use)).map(it => ({ ...it, group: name }));
    cats = a.cats(c).map(([emoji, n, cq]) => ({ name: n, q: cq, emoji }));
    // A category from deeper in the menu (Technology › Headphones › Earbuds) is in the shop's menu too, so its page opens.
    if (!cats.some(x => x.name === name)) { const t = findCat(startKey(c), a.cats(c), name)?.t; cats.push({ name, q, emoji: t?.[0] || "🗂️" }); }
  } else if (q) {
    shopCategory = null;
    if (area === "books") store.set("unitex.area.books", [q, ...a.recent().filter(x => x.toLowerCase() !== q.toLowerCase())].slice(0, 8));
    else rememberAreaSearch(area, q);
    items = await shopFind(a, c, q);
  } else {
    shopCategory = null;
    const key = `unitex.shop.home.${area}.${c.sub || ""}`, cached = (() => { try { return JSON.parse(sessionStorage.getItem(key)); } catch { return null; } })();
    const shelves = [...a.recent().slice(0, 2).map(r => [a.recentTitle(r), r]), ...a.shelves(c)];
    if (cached && Date.now() - cached.t < 30 * 60e3 && cached.shelves === JSON.stringify(shelves)) items = cached.items;
    else {
      items = (await Promise.all(shelves.map(([name, sq, use]) => shopFind(a, c, sq, 8, use || a.use).then(l => l.map(it => ({ ...it, group: name })), () => [])))).flat();
      await fillPictures(items);
      try { sessionStorage.setItem(key, JSON.stringify({ t: Date.now(), shelves: JSON.stringify(shelves), items })); } catch {}
    }
    cats = START[startKey(c)] ? [] : a.cats(c).map(([emoji, name, cq]) => ({ name, q: cq, emoji }));
  }
  if (q) await fillPictures(items);
  try { sessionStorage.setItem("unitex.shop.meta", JSON.stringify({ area: area === "books" ? "books" : area, nav: shopNav(c), home: !q })); sessionStorage.setItem("unitex.shop.results", JSON.stringify(items)); sessionStorage.setItem("unitex.shop.cats", JSON.stringify(cats)); } catch {}
  return items.length || cats.length ? items.length || 1 : 0;
}
// The Apps front end (Flathub's, appstore/) asks Unitex for apps: every app store at once (apps.js), or a chart
// ("@apple:top-free", "@steam": landing.js). Each search is kept for 30 minutes in this tab.
window.unitexApps = async q => {
  const key = "unitex.apps.q." + q;
  try { const c = JSON.parse(sessionStorage.getItem(key)); if (c && Date.now() - c.t < 30 * 60e3) return c.list; } catch {}
  const raw = SPECIAL_ROWS[q] ? await SPECIAL_ROWS[q]().catch(() => []) : (await settle(appSourcesFor(), q)).flatMap(x => x.r || []);
  const list = raw.filter(x => x?.url && x.card).map(x => ({ ...x.card, url: x.url, icon: x.card.icon || x.image }));
  if (list.length) try { sessionStorage.setItem(key, JSON.stringify({ t: Date.now(), list })); } catch {}
  return list;
};
// The shop's category tiles ask Unitex for that search (bridge.js).
window.unitexFrontendSearch = q => searchFor(q);
// Reviews for one product, read from its own page at the store (through the helper) only when its page is opened in
// the shop, in the background (bridge.js asks). Kept for the session. { rating, count, reviews: [{ author, title,
// body, stars, date }] }, or null when the page couldn't be read or has none.
// A product's own page at its store, read once when the product is opened in the shop (through the helper): its
// reviews (the shop's "Recent reviews") and its details (the description area). If the page itself has no reviews,
// its own reviews page is read too (Amazon's /product-reviews/, or the page's "reviews" link). Kept for this tab.
const productPages = new Map();
window.unitexProductPage = url => {
  if (!productPages.has(url)) productPages.set(url, readProductPage(url).then(r => { if (!r) productPages.delete(url); return r; }, () => { productPages.delete(url); return null; }));
  return productPages.get(url);
};
window.unitexReviews = async url => (await window.unitexProductPage(url))?.reviews || null;
async function readProductPage(url) {
  const key = "unitex.product." + url;
  try { const c = JSON.parse(sessionStorage.getItem(key)); if (c) return c; } catch {}
  if (!helperVersion()) return null;
  const res = await helperFetch(url, 20000).catch(() => null);
  // A page that couldn't be read this time (offline, too slow, a bot check) isn't remembered: it's asked again next time.
  if (!res?.html) return null;
  let reviews = readReviews(res.html);
  if (!reviews?.reviews?.length) {
    const more = reviewsPageOf(res.html, res.url || url);
    if (more) {
      const page = await helperFetch(more, 20000).catch(() => null);
      const extra = page?.html ? readReviews(page.html) : null;
      if (extra?.reviews?.length) reviews = { rating: reviews?.rating ?? extra.rating, count: reviews?.count ?? extra.count, reviews: extra.reviews, from: more };
    }
  }
  const out = { reviews, details: readDetails(res.html) };
  try { sessionStorage.setItem(key, JSON.stringify(out)); } catch {}
  return out;
}
// The store's own page of reviews for a product page, if it has one.
function reviewsPageOf(html, base) {
  let u; try { u = new URL(base); } catch { return ""; }
  const asin = /(^|\.)amazon\./.test(u.hostname) && (u.pathname.match(/\/(?:dp|gp\/product)\/([A-Z0-9]{10})/) || [])[1];
  if (asin) return `${u.origin}/product-reviews/${asin}/?sortBy=recent`;
  const d = new DOMParser().parseFromString(html, "text/html");
  for (const a of d.querySelectorAll("a[href]")) {
    const t = (a.textContent || "").trim(), h = a.getAttribute("href");
    if (!/review/i.test(h) || !/(see|read|show|all|more).{0,20}reviews?|reviews?\s*\(\d/i.test(t)) continue;
    try { const r = new URL(h, base); if (r.hostname === u.hostname && r.href !== u.href) return r.href; } catch {}
  }
  return "";
}
// The product's details from its page: what it says about itself, its key points and its specifications.
function readDetails(html) {
  const d = new DOMParser().parseFromString(html, "text/html");
  const txt = n => (n?.textContent || "").replace(/\s+/g, " ").trim();
  let description = "", about = [], specs = [];
  const walk = o => {
    if (!o || typeof o !== "object") return;
    if (Array.isArray(o)) return o.forEach(walk);
    if (/Product/i.test([].concat(o["@type"] || []).join(" "))) {
      if (!description && typeof o.description === "string") description = o.description.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
      for (const pv of [].concat(o.additionalProperty || [])) if (pv?.name && pv.value != null) specs.push([String(pv.name), String(pv.value)]);
      for (const [k, label] of [["brand", "Brand"], ["model", "Model"], ["color", "Colour"], ["material", "Material"], ["gtin13", "EAN"], ["mpn", "Part number"]]) {
        const v = typeof o[k] === "object" ? o[k]?.name : o[k]; if (v && typeof v !== "object") specs.push([label, String(v)]); }
    }
    for (const v of Object.values(o)) if (v && typeof v === "object") walk(v);
  };
  for (const sc of d.querySelectorAll('script[type="application/ld+json"]')) { try { walk(JSON.parse(sc.textContent)); } catch {} }
  // Amazon: "About this item", the description and the details tables.
  about = [...d.querySelectorAll("#feature-bullets li span.a-list-item, #feature-bullets li")].map(txt).filter(t => t.length > 3);
  description ||= txt(d.querySelector("#productDescription"));
  for (const tr of d.querySelectorAll("#productDetails_techSpec_section_1 tr, #productDetails_detailBullets_sections1 tr, #productOverview_feature_div tr, .prodDetTable tr"))
    specs.push([txt(tr.querySelector("th, td:first-child")), txt(tr.querySelector("td:last-child"))]);
  for (const li of d.querySelectorAll("#detailBullets_feature_div li")) { const [k, ...v] = txt(li).split(/\s*:\s*/); if (v.length) specs.push([k.replace(/[\u200e\u200f]/g, ""), v.join(": ").replace(/[\u200e\u200f]/g, "")]); }
  // eBay: item specifics.
  for (const row of d.querySelectorAll(".ux-layout-section-evo__col, .ux-layout-section__row .ux-labels-values"))
    specs.push([txt(row.querySelector(".ux-labels-values__labels")), txt(row.querySelector(".ux-labels-values__values"))]);
  description ||= d.querySelector('meta[name="description"], meta[property="og:description"]')?.getAttribute("content")?.trim() || "";
  const seen = new Set();
  specs = specs.map(([k, v]) => [k.replace(/:$/, "").trim(), v.trim()]).filter(([k, v]) => k && v && k.length < 60 && v.length < 300 && !seen.has(k.toLowerCase()) && seen.add(k.toLowerCase())).slice(0, 30);
  about = [...new Set(about)].slice(0, 10);
  if (description.length > 1500) description = description.slice(0, 1500).replace(/\s+\S*$/, "") + "…";
  return description || about.length || specs.length ? { description, about, specs } : null;
}
function readReviews(html) {
  const d = new DOMParser().parseFromString(html, "text/html");
  const num = v => { const m = String(v ?? "").replace(/,/g, "").match(/\d+(\.\d+)?/); return m ? parseFloat(m[0]) : null; };
  const txt = n => (n?.textContent || "").replace(/\s+/g, " ").trim();
  let rating = null, count = null; const reviews = [];
  // The page's own product data (schema.org JSON-LD: most stores have it).
  const walk = o => {
    if (!o || typeof o !== "object") return;
    if (Array.isArray(o)) return o.forEach(walk);
    if (o.aggregateRating && rating == null) { rating = num(o.aggregateRating.ratingValue); count = num(o.aggregateRating.reviewCount ?? o.aggregateRating.ratingCount); }
    for (const rv of [].concat(o.review || [])) if (rv && (rv.reviewBody || rv.description)) reviews.push({ author: typeof rv.author === "string" ? rv.author : rv.author?.name || "", title: rv.name || rv.headline || "",
      body: String(rv.reviewBody || rv.description), stars: num(rv.reviewRating?.ratingValue), date: rv.datePublished || "" });
    for (const v of Object.values(o)) if (v && typeof v === "object") walk(v);
  };
  for (const sc of d.querySelectorAll('script[type="application/ld+json"]')) { try { walk(JSON.parse(sc.textContent)); } catch {} }
  // Microdata.
  rating ??= num(d.querySelector('[itemprop="ratingValue"]')?.getAttribute("content") || txt(d.querySelector('[itemprop="ratingValue"]')));
  count ??= num(d.querySelector('[itemprop="reviewCount"], [itemprop="ratingCount"]')?.getAttribute("content") || txt(d.querySelector('[itemprop="reviewCount"], [itemprop="ratingCount"]')));
  for (const rv of d.querySelectorAll('[itemprop="review"]')) reviews.push({ author: txt(rv.querySelector('[itemprop="author"]')), title: txt(rv.querySelector('[itemprop="name"]')),
    body: txt(rv.querySelector('[itemprop="reviewBody"], [itemprop="description"]')), stars: num(rv.querySelector('[itemprop="ratingValue"]')?.getAttribute("content") || txt(rv.querySelector('[itemprop="ratingValue"]'))),
    date: rv.querySelector('[itemprop="datePublished"]')?.getAttribute("content") || txt(rv.querySelector('[itemprop="datePublished"]')) });
  // Amazon.
  rating ??= num(d.querySelector("#acrPopover")?.getAttribute("title") || txt(d.querySelector('[data-hook="rating-out-of-text"]')));
  count ??= num(txt(d.querySelector("#acrCustomerReviewText")));
  for (const rv of d.querySelectorAll('[data-hook="review"]')) reviews.push({ author: txt(rv.querySelector(".a-profile-name")),
    title: txt([...rv.querySelectorAll('[data-hook="review-title"] > span, [data-hook="review-title"]')].filter(n => !n.classList.contains("a-letter-space") && !n.querySelector("span")).pop()),
    body: txt(rv.querySelector('[data-hook="review-body"]')), stars: num(txt(rv.querySelector('[data-hook="review-star-rating"] .a-icon-alt, [data-hook="cmps-review-star-rating"] .a-icon-alt'))),
    date: txt(rv.querySelector('[data-hook="review-date"]')).replace(/^Reviewed in .*? on /, "") });
  // eBay.
  rating ??= num(txt(d.querySelector(".ux-summary__start--rating, .x-star-rating .clipped, .reviews-header .ebay-review-start-rating")));
  for (const rv of d.querySelectorAll(".ebay-review-section, .reviews .review-item")) reviews.push({ author: txt(rv.querySelector(".review-item-author")), title: txt(rv.querySelector(".review-item-title")),
    body: txt(rv.querySelector(".review-item-content")), stars: num(rv.querySelector(".star-rating")?.getAttribute("aria-label")), date: txt(rv.querySelector(".review-item-date")) });
  const seen = new Set(), list = reviews.filter(r => r.body && r.body.length > 3 && !seen.has(r.body) && seen.add(r.body)).slice(0, 10);
  if (rating != null && (rating <= 0 || rating > 5)) rating = rating > 5 && rating <= 10 ? rating / 2 : null;
  return rating == null && !list.length ? null : { rating, count, reviews: list };
}
// A category (from the ☰ sidebar, or a category link inside the shop) opens the shop's own category page, filled
// with what the stores have in that category. Returns false where the area isn't the shop (it's a search there).
let shopCategory = null; // { name, q, cat } while a category page is open
window.openAreaCategory = (name, q) => {
  if (cur().app !== "shop") return false;
  const slug = "find-" + (name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "store");
  // The stores' own category for it (Shopping's categories have one: landing.js).
  // (A category can be deep in the area's tree: Technology › Headphones › Earbuds.)
  const cat = findCat(startKey(cur()), shopArea(cur()).cats(cur()), name)?.cat || (typeof CATEGORY_PAGES === "object" && CATEGORY_PAGES[cur().topic]?.[name]) || null;
  shopCategory = { name, q, cat }; frontendPath = `category/${slug}`;
  query = q; rememberAreaSearch(topicId, q); go(); window.scrollTo({ top: 0 });
  return true;
};
// A front end is the page: from under Unitex's bar to the bottom of the window, edge to edge.
function sizeFrontend() {
  const frame = $("results").querySelector("iframe.frontend");
  if (frame && !frame.dataset.fit) frame.style.height = Math.max(320, innerHeight - frame.getBoundingClientRect().top - scrollY) + "px";
}
addEventListener("resize", sizeFrontend);
function fitFrame(frame) {
  if (frame.fitting) return;
  frame.fitting = true;
  const fit = () => {
    if (!frame.dataset.fit) return;
    // The shop's layout, or what Flathub's <main> holds plus its footer (<main> itself stretches to fill the frame, so
    // measuring it would only ever grow).
    const d = frame.contentDocument, shop = d?.querySelector("vsf-layout"), main = d?.querySelector("main");
    const parts = shop ? [shop] : main?.children.length ? [...main.children] : d?.body ? [d.body] : [];
    if (!parts.length) return;
    let h = Math.max(...parts.map(n => n.getBoundingClientRect().bottom)) + (d.defaultView?.scrollY || 0);
    const foot = !shop && main && [...d.querySelectorAll("footer")].find(n => !main.contains(n));
    if (foot) h += foot.offsetHeight + (parseFloat(d.defaultView.getComputedStyle(foot).marginTop) || 0);
    h = Math.max(400, Math.ceil(h) + (foot ? 0 : 24)) + "px";
    if (frame.style.height !== h) frame.style.height = h;
  };
  frame.addEventListener("load", () => {
    fit();
    try { const d = frame.contentDocument; new ResizeObserver(fit).observe(d.querySelector("vsf-layout") || d.querySelector("main > :last-child") || d.body); } catch {}
    // Flathub changes pages without reloading the frame, so check again now and then.
    if (!frame.fitTimer) frame.fitTimer = setInterval(() => frame.isConnected ? fit() : clearInterval(frame.fitTimer), 1000);
  });
}
// Before a search, Houses, Cars, Shopping, Recipes… keep their own start (startpage.js: the headline, the site's own
// sections such as Buy / Rent / Sold / Find agents, one big search with Filters, in the area's colours) above the
// shop, with the area tiles under it like the home page; the shop then shows the shelves and categories.
const heroCats = c => { const L = LANDINGS[c.topic]; return L ? (typeof L.cats === "function" ? L.cats() : L.cats) : []; };
// The area's start (START in startpage.js): Books is the Books tab, every other area its topic.
// Books and Videos are their tabs, every other area its topic.
const startKey = c => ["books", "videos", "games"].includes(c.id) ? c.id : c.topic;
const shopHero = (app, q, c) => (app === "shop" || app === "arcade") && !q && START[startKey(c)]
  ? startPage(["books", "videos", "games"].includes(c.id) ? { id: c.id, name: c.name } : topicById(c.topic), c.id === "books" ? BOOK_CATS : c.id === "games" ? GAME_CATS : c.id === "videos" ? [] : heroCats(c)) : null;
// One line per site that asked for a CAPTCHA, bot check or cookie consent while the shop was filled
// ("eBay asked for a bot check, so its results are missing · Solve"); Solve opens it and searches again on return.
const shopProblemNote = () => shopProblems.length ? el("div", { className: "notice slim shop-blocked", role: "status" },
  ...shopProblems.map(p => el("p", {}, `⚠ ${p.name} ${p.why}, so its results are missing. `,
    el("button", { type: "button", className: "sp-solve", textContent: "Solve", title: "Opens the page so you can do its check; Unitex tries again when you come back", onclick: () => solveCheck(p.url) })))) : null;
async function showFrontend(app, q) {
  const f = FRONTENDS[app];
  $("status").textContent = "";
  let reload = false;
  const hero = shopHero(app, q, cur());
  document.body.classList.toggle("start-hero-on", !!hero);
  // The shop and Apps are always part of the page (one page, one scroll bar), not a page in a box.
  const fit = !!hero || app === "shop" || app === "appstore" || app === "arcade";
  document.body.classList.toggle("frontend-fit", fit);
  document.body.classList.remove("game-on");
  const li = (...kids) => el("li", { className: "frontend-li" }, ...withSide(hero, ...kids));
  if (f.prepare) {
    const id = ++runId, c = cur();
    $("results").replaceChildren(li(el("p", { className: "hint frontend-wait", textContent: c.id === "books" ? "Finding books…" : c.id === "shopping" && c.sub === "products" ? "Searching the stores…" : `Finding ${c.noun || (c.subName || c.name).replace(/^\S+ /, "").toLowerCase()}…` })));
    const n = await f.prepare(q, c);
    if (id !== runId) return;
    if (!n) { $("results").replaceChildren(li(shopProblemNote(), el("p", { className: "hint frontend-wait", textContent: f.none(c) }))); return; }
    reload = true; // new products for the shop: load it afresh
  }
  const path = frontendPath ?? f.path(q);
  frontendPath = null;
  let src = `${app}/${path}`;
  // The browser may keep a page for 10 minutes: after an update AI's is a new address, not the old page without its files.
  if (app === "ai") { const v = document.querySelector('script[src*="search.js?v="]')?.src.split("v=")[1]; if (v) src = src.replace("index.html", "index.html?v=" + v).replace(/(\?v=\w+)\?/, "$1&"); }
  if (f.inHelper) {
    const base = document.documentElement.dataset.unitexHelperBase;
    if (!base || versionLess(helperVersion() || "0.0.0", f.inHelper)) {
      $("results").replaceChildren(el("li", { className: "frontend-li" }, el("p", { className: "notice", innerHTML: `${f.name} runs inside Unitex Helper ${f.inHelper} or newer. <a href="install.html">${base ? "Update" : "Install"} Unitex Helper</a>.` })));
      return;
    }
    src = base + path;
  }
  let frame = $("results").querySelector(`iframe.frontend[data-app="${app}"]`);
  if (!frame) {
    frame = el("iframe", { className: "frontend", title: f.name, allow: "autoplay; fullscreen; picture-in-picture; clipboard-write; encrypted-media" });
    frame.dataset.app = app;
    if (app === "arcade") frame.addEventListener("load", () => gamePage(frame));
    $("results").replaceChildren(li(frame));
  }
  // Under a start the shop is part of the page: as tall as what it shows, and the page scrolls.
  // Sites that wanted a person while the shop was filled, above it (none left from an earlier search).
  frame.parentElement?.querySelector(":scope > .shop-blocked")?.remove();
  const note = f.prepare ? shopProblemNote() : null;
  if (note) frame.before(note);
  frame.dataset.fit = fit ? "1" : "";
  if (fit) fitFrame(frame);
  if (reload || frame.dataset.src !== src) { frame.dataset.src = src; frame.src = src; }
  sizeFrontend();
}
// Games changes pages inside its frame: a game takes the whole page (no start above it), and the start's section
// follows the category that's open. Back works, since the frame's own history does it.
function gamePage(frame) {
  let at; try { at = frame.contentWindow.location; } catch { return; }
  const playing = /\/play\.html$/.test(at.pathname), kind = new URLSearchParams(at.search).get("c") || "home";
  document.body.classList.toggle("game-on", playing);
  if (playing) { window.scrollTo({ top: 0 }); return; }
  if (query) return;
  const mode = GAME_KINDS.includes(kind) ? kind : "home", i = START.games.modes.findIndex(m => m[0] === mode);
  store.set("unitex.startmode.games", mode);
  document.querySelectorAll(".site-games .start-mode").forEach((b, n) => { b.classList.toggle("on", n === i); b.setAttribute("aria-pressed", String(n === i)); });
}
// Open a page of a front end (e.g. a YouTube video in Materialious) from anywhere in Unitex.
function openFrontend(tabId, path) { frontendPath = path; tab = tabId; sub = ""; userPicked = true; go(); }
// One settings button: in an area it opens the Settings page at that area's own settings.
document.addEventListener("click", e => {
  const a = e.target.closest?.("#settings-btn");
  if (!a) return;
  const c = cur(), section = { videos: "videos", ai: "chat", maps: "maps", shopping: "shopping", books: "shopping" }[c.id] || (c.id === "all" && c.sub !== "all" ? "shopping" : "");
  if (section) a.href = "settings.html#" + section;
}, true);
window.openYtWatch = id => openFrontend("videos", `watch/${encodeURIComponent(id)}`);
window.openYtChannel = id => openFrontend("videos", `channel/${encodeURIComponent(id)}`);

async function go() {
  runId++; // whatever an earlier search or area is still finding doesn't come up over this one
  // A place in the search ("in Melbourne") picks the country for this search, without changing the setting.
  if (savedRegion === null) savedRegion = regionId;
  regionId = regionFromQuery(query) || store.get("unitex.region", savedRegion) || savedRegion;
  // A search on the All tab that clearly needs a mode opens in it.
  if (autoFor !== query) autoMode = null;
  if (query && !userPicked && tab === "all" && (!sub || sub === "all") && wholeWebFor !== query) {
    const it = detectIntent(query);
    if (it) { [tab, sub] = it; autoMode = it[2]; autoFor = query; }
  }
  const c = cur();
  topicId = c.topic;
  // Topics with cards (Jobs, Houses, Products, Recipes…) open straight in their mode.
  modeOn = c.kind === "web" && !!MODES[topicId];
  // A category page isn't a search: its name is in the address (cat=) and the search box stays empty.
  const inCat = !!query && shopCategory?.q === query;
  const p = new URLSearchParams(inCat ? { cat: shopCategory.name } : { q: query });
  if (tab !== "all") p.set("tab", tab);
  if (c.sub && c.sub !== TABS.find(t => t.id === tab).subs?.[0].id) p.set("sub", c.sub);
  history.replaceState(null, "", "search.html?" + p);
  document.title = inCat ? `${shopCategory.name} – Unitex` : query ? `${query} – Unitex` : "Unitex Search";
  $("q").value = inCat ? "" : query;
  $("q").placeholder = topicId !== "all" ? topicById(topicId).hint : c.shop ? "Search every store…" : `Search ${c.name === "All" ? "the web" : c.name.toLowerCase()} with Unitex…`;
  renderTabs();
  renderDepartment();
  const note = $("intent-note");
  if (autoMode) fill(note, `Showing ${autoMode} for “${query}” · `, el("a", { href: "#", textContent: "Search the whole web instead", onclick: e => { e.preventDefault(); wholeWebFor = query; tab = "all"; sub = ""; go(); } }));
  note.hidden = !autoMode;
  renderNotice();
  if (topicId === "opensource") $("alts").hidden = true; else renderAlternatives($("alts"), query);
  for (const id of ["did-you-mean", "related", "answer", "image-strip", "image-grid", "media-grid", "topic-sites", "cards", "shortlist", "ai-overview", "tab-bar"]) $(id).hidden = true;
  if (topicId !== lastTopic) { filters = {}; lastTopic = topicId; }
  document.body.classList.toggle("mode-on", modeOn);
  // Each area looks like the company people know it from: Shopping like Amazon, Houses like realestate.com.au, Jobs like SEEK… (style.css).
  document.body.dataset.look = modeOn || (c.app === "shop" && c.id !== "books") ? topicId : "";
  document.body.classList.toggle("topic-travel", topicId === "travel");
  document.body.classList.toggle("shop-area", !!c.shop);
  document.body.classList.toggle("web-tab", c.kind === "web");
  $("results").replaceChildren();
  imagePack = null;
  shown = STEP.web;
  $("tab-more")?.replaceChildren();
  more = null;

  // The fill-in form for this topic (where, price, bedrooms…), shown even before anything is typed.
  // Topics with cards have their fields in the filters on the left; others get the form above the results.
  if (c.kind === "web" && !MODES[topicId]) renderTopicForm(topicId, (q, f) => { query = q; filters = { ...filters, ...f }; lastTopic = topicId; go(); });
  else $("topic-form").hidden = true;
  if (modeOn) { panelState = { settled: [], sources: { ...cardSourcesFor(topicId), ...MAIN_SOURCES }, locked: [] }; lastCards = []; drawCards(); }
  renderTopicSites();
  if (query) { rememberSearch(query); if (modeOn) rememberAreaSearch(topicId, query); }
  // Maps and Books open on their own front: a map of where you are, a book shop's shelves.
  document.body.classList.toggle("frontend-on", c.kind === "frontend");
  document.body.classList.toggle("maps-start", !query && c.view === "maps");
  document.body.classList.toggle("store-start", !query && (c.view === "maps" || c.view === "books"));
  // Areas that are whole front ends copied into Unitex (projects/): the real project, inside the page.
  if (c.kind === "frontend") { showFrontend(c.app, query); return; }
  // Areas that are ports of whole front ends draw their own page, with or without a search.
  if (c.kind === "translate") {
    $("status").textContent = "";
    const host = el("div", { className: "area-host" });
    $("results").replaceChildren(el("li", { className: "area-li" }, host));
    const draw = window.renderTranslateTab;
    if (draw) draw(query, host); else fill(host, el("p", { className: "hint", textContent: "This area didn't load. Reload the page." }));
    const more = el("a", { className: "view-more-link", href: "./", textContent: "View more", onclick(e) {
      e.preventDefault(); more.replaceWith(el("div", { className: "quick area-tiles view-more-tiles", ariaLabel: "Areas" }, ...areaTileEls())); } });
    host.append(more);
    return;
  }
  if (!query && c.view === "maps") { $("status").textContent = ""; $("results").replaceChildren(el("li", { className: "places-li" }, mapsHome())); document.body.classList.add("frontend-on"); sizeFrontend(); return; }
  if (!query && c.view === "books") { $("status").textContent = ""; $("results").replaceChildren(el("li", { className: "store-li" }, bookStore())); return; }
  if (!query) { $("status").textContent = modeOn ? "" : TOPIC_FORMS[topicId] && c.kind === "web" ? "Fill in the form above, or type a search." : c.shop ? "Type what you want to buy: Unitex searches every store at once." : "Type something to search."; return; }
  const id = ++runId;

  if (c.kind !== "web") {
    const q = c.suffix && !query.toLowerCase().includes(c.suffix) ? `${query} ${c.suffix}` : query;
    $("status").textContent = `Searching ${(c.subName && c.sub !== "all" ? c.subName : c.name).toLowerCase()}…`;
    if (c.kind === "list") $("results").replaceChildren(...skeletons(4));
    const cardSrc = c.topic !== "all" ? cardSourcesFor(c.topic) : {};
    const keyOf = c.kind === "images" ? i => urlKey(i.full || i.url || i.thumb) : r => urlKey(r.url);
    // News: only stories that are really about the search.
    // Videos: only things that are videos (a video site, a length, or a player), not web pages that
    // an engine's video section let through, like a speed test.
    const videosOnly = list => c.view === "videos" ? list.map(s => ({ ...s, r: (s.r || []).filter(isVideo) })) : list;
    // Images, videos and books from the open collections must have a search word in the title
    // (big engines' own image and video sections are trusted to match by meaning).
    const relevantOnly = list => c.view === "news" ? list.map(s => ({ ...s, r: (s.r || []).filter(i => newsMatches(i, q)) }))
      : ["images", "videos", "books", "papers"].includes(c.view) ? list.map(s => /^helper_/.test(s.n) ? s : { ...s, r: (s.r || []).filter(i => aboutSearch(i.title, query, 0.01)) }) : list;
    // Engines' own sections first (they're the biggest indexes), then the open sources.
    const order = list => videosOnly(relevantOnly([...list.filter(s => s.n.startsWith("helper_")), ...list.filter(s => !s.n.startsWith("helper_"))])).map(s => s.r || []);
    const step = STEP[c.view] || 20;
    tabLimit = step;
    // Show items as each source answers.
    let soFar = [];
    // The sources list counts along as each one answers (not "0 of 0" until the slowest is done).
    panelState = { settled: [], sources: { ...cardSrc, ...c.sources }, locked: lockedFor(c.sources) };
    const paint = throttled(() => { if (id !== runId) return; panelState = { ...panelState, settled: soFar }; if (soFar.some(s => s.r?.length)) showTab(roundRobin(order(soFar), keyOf)); });
    const [settled, cardSettled] = await Promise.all([settle(c.sources, q, 0, s => { soFar = s; paint.soon(); }), settle(cardSrc, query)]);
    paint.now();
    if (id !== runId) return;
    renderSources([...cardSettled, ...settled], { ...cardSrc, ...c.sources }, lockedFor(c.sources));
    if (Object.keys(cardSrc).length) showCards([], cardSettled.flatMap(s => s.r || []));
    more = {
      page: 0,
      reveal(kind, force) { if (force || tabLimit < filteredCount()) { tabLimit += step; drawTab(); return !force; } return false; },
      async fetch(page) {
        let added = 0, n = 0;
        await settle(c.sources, q, page, d => {
          if (id !== runId) return;
          const seen = new Set(tabItems.map(keyOf));
          let fresh = roundRobin(order(d.slice(n)), keyOf).filter(i => !seen.has(keyOf(i)));
          if (c.view === "images") fresh = uniqueImages([...tabItems, ...fresh]).slice(tabItems.length);
          n = d.length;
          tabItems.push(...fresh);
          added += fresh.length;
        });
        return id === runId ? added : 0;
      },
      redraw: () => drawTab(),
    };
    showTab(roundRobin(order(settled), keyOf));
    return;
  }

  if (!c.shop && !MODES[topicId]) aiOverviewStart();
  panelState = { settled: [], sources: { ...cardSourcesFor(topicId), ...MAIN_SOURCES }, locked: [] };
  renderTools();
  $("results").replaceChildren(...skeletons(5));
  $("status").textContent = c.shop ? "Searching every store…" : "Searching…";

  const cardSrc = cardSourcesFor(topicId);
  wikiAnswer(query, id).catch(() => {});
  placeAnswer(query, id).catch(() => {});
  spellHint = "";
  // Draw results as each source answers, instead of waiting for the slowest one.
  let mainSoFar = [], cardsSoFar = [], aiStarted = false;
  const total = Object.entries({ ...MAIN_SOURCES, ...cardSrc }).filter(([n, s]) => (!s.enabled || s.enabled()) && !srcOff(n) && !restingUntil(n)).length;
  const paint = throttled(() => {
    if (id !== runId) return;
    const { main } = mergeMain(mainSoFar);
    const rest = showCards(main.filter(r => !siteOff(r)), roundRobin(cardsSoFar.map(s => s.r || [])).filter(r => !siteOff(r)));
    if (rest.length || lastCards.length) { drawResults(rest, c); if (!MODES[topicId]) drawCards(); }
    $("status").textContent = `Searching… ${mainSoFar.length + cardsSoFar.length} of ${total} sources answered`;
    panelState = { ...panelState, settled: [...mainSoFar, ...cardsSoFar] };
    // The AI overview starts once there's enough to read.
    if (!aiStarted && !c.shop && !MODES[topicId] && main.length >= 8) { aiStarted = true; renderAiOverview(query, main); }
  });
  const [settled, images, cardSettled] = await Promise.all([
    settle(MAIN_SOURCES, query, 0, s => { mainSoFar = s; paint.soon(); }),
    tab === "all" && topicId === "all" ? settle(STRIP_SOURCES, query) : [],
    settle(cardSrc, query, 0, s => { cardsSoFar = s; paint.soon(); })]);
  paint.now();
  if (id !== runId) return;

  const { main } = mergeMain(settled);
  renderTopicSites([...settled, ...cardSettled]);
  renderSources([...cardSettled, ...settled], { ...cardSrc, ...MAIN_SOURCES }, [...LOCKED_ENGINES(), ...lockedFor(cardSrc)]);

  // On a topic, results from its sites (and the stores) become cards; the rest stay as a list.
  const kept = main.filter(r => !siteOff(r));
  let rest = showCards(kept, roundRobin(cardSettled.map(s => s.r || [])).filter(r => !siteOff(r)));
  shown = STEP.web;
  const seen = new Set([...main.map(r => urlKey(r.url)), ...lastCards.map(r => urlKey(r.url))]);
  more = {
    page: 0,
    reveal(kind, force) {
      if (kind === "cards") { if (force || cardLimit < applyFilters(lastCards).length) { cardLimit += CARD_STEP; drawCards(); return !force; } return false; }
      if (force || shown < rest.length) { shown += STEP.web; drawResults(rest, c); return !force; }
      return false;
    },
    // Next page: each source's answer is added as soon as it arrives.
    async fetch(page) {
      let added = 0, n1 = 0, n2 = 0;
      const take = (list, isCard) => {
        if (id !== runId) return;
        for (const x of list) {
          const items = (isCard ? x.r || [] : mergeMain([x]).main).filter(r => !seen.has(urlKey(r.url)) && !siteOff(r));
          for (const r of items) seen.add(urlKey(r.url));
          if (isCard) appendCards([], items); else rest = [...rest, ...appendCards(items, [])];
          added += items.length;
        }
      };
      await Promise.all([settle(MAIN_SOURCES, query, page, d => { take(d.slice(n1), false); n1 = d.length; }), settle(cardSrc, query, page, d => { take(d.slice(n2), true); n2 = d.length; })]);
      return id === runId ? added : 0;
    },
    redraw: () => { drawResults(rest, c); drawCards(); },
  };
  drawResults(rest, c);
  drawCards();

  if (!c.shop && !MODES[topicId] && !aiStarted) renderAiOverview(query, main);
  const tiles = uniqueImages(roundRobin(images.map(s => s.r || []).map(l => l.filter(i => aboutSearch(i.title, query, 0.01))), i => i.thumb)).slice(0, 6).map(imageTile).filter(Boolean);
  if (tiles.length && tab === "all" && topicId === "all") {
    imagePack = el("li", { className: "image-pack" },
      el("div", { className: "pack-head" }, el("h2", { textContent: "Images" }), el("button", { type: "button", className: "pack-more", textContent: "More images →", onclick: () => { tab = "images"; sub = ""; go(); } })),
      el("div", { className: "image-strip" }, ...tiles));
    drawResults(rest, c);
  }
  if (!c.shop && !MODES[topicId] && !main.length) $("results").replaceChildren(empty(helperVersion() ? "No results for this search." : "No results from the sources that can be read without Unitex Helper."));

  $("status").textContent = MODES[topicId] ? "" : `${main.length} results`;
  spellHint = settled.find(x => x.n === "wikipedia")?.r?.spell || "";
  renderSpelling(main);
  if (!c.shop && !MODES[topicId] && main.length) renderRelated(query, id);
}

// "/" jumps to the search box, as on Google, YouTube and GitHub.
document.addEventListener("keydown", e => { if (e.key === "/" && !e.ctrlKey && !e.metaKey && !e.target.matches("input, textarea, select, [contenteditable]")) { e.preventDefault(); $("q").focus(); $("q").select(); } });
$("search").addEventListener("submit", e => {
  e.preventDefault();
  if (tab === "all" || autoMode) { userPicked = false; if (autoMode) { tab = "all"; sub = ""; } }
  query = $("q").value.replace(/(?:^|\s)!\w+(?=\s|$)/g, " ").trim();
  go();
  bingRewardsSearch(query);
});
// A search typed on the home page (or the browser's address bar) arrives here as ?q=: it counts too, but a
// reload or Back doesn't. The helper marks the page shortly after it loads.
if (query && performance.getEntriesByType("navigation")[0]?.type === "navigate") setTimeout(() => bingRewardsSearch(query), 1500);
$("q").addEventListener("input", () => renderAlternatives($("alts"), $("q").value));
attachSuggestions($("q"), text => { $("q").value = text; $("search").requestSubmit(); });

// ?cat= reopens that category's page (Shopping › Technology › Headphones…), else the page as the address says.
{ const name = !query && params.get("cat"), hit = name && cur().app === "shop" && findCat(startKey(cur()), shopArea(cur()).cats(cur()), name);
  if (!(hit && window.openAreaCategory(name, hit.t[2]))) go(); }

// Flathub apps open Unitex's own Flathub app page (flathub.js, a port of Flathub's front end) instead of leaving.
document.addEventListener("click", e => {
  const a = e.target.closest?.("a[href]");
  const m = a && !e.ctrlKey && !e.metaKey && !e.shiftKey && a.href.match(/^https:\/\/flathub\.org\/(?:[a-z-]+\/)?apps\/([\w.-]+)\/?$/);
  if (!m || !window.openFlathubApp || a.closest(".fh-dialog")) return;
  e.preventDefault();
  let d = $("fh-dialog");
  if (!d) {
    d = el("dialog", { id: "fh-dialog", className: "fh-dialog area-dialog", onclick(ev) { if (ev.target === d) d.close(); } },
      el("button", { type: "button", className: "area-close", ariaLabel: "Close", textContent: "✕", onclick: () => d.close() }), el("div", { className: "fh-dialog-body" }));
    document.body.append(d);
  }
  openFlathubApp(m[1], d.querySelector(".fh-dialog-body"));
  if (!d.open) d.showModal();
}, true);
