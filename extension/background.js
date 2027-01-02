// Fetches search result pages (and store search pages) for Unitex, in your browser and with your cookies (so results match
// what you'd see visiting the engine yourself). Only the sites below can be fetched, and
// only Unitex pages can ask, so no other site can use the helper.
// Use the chrome.* API: Chrome only has this one, and Firefox supports it with callbacks too
// (Firefox's browser.* API is promise-based and rejects the callback style used here).
const api = globalThis.chrome || globalThis.browser;
// Go's WebAssembly runtime, for Beatbump's server (beatbump.wasm). Firefox loads it from the manifest's "scripts".
if (typeof importScripts === "function" && typeof Go === "undefined") importScripts("wasm_exec.js");
// Only engines with their own index (no resellers of Google's or Bing's results).
const ALLOWED_HOSTS = ["www.google.com", "www.bing.com", "search.brave.com", "www.mojeek.com",
  // Yandex (its own index, for images)
  "yandex.com",
  // Stores, for the Shopping area
  "www.amazon.com", "www.amazon.com.au", "www.amazon.co.uk", "www.amazon.ca", "www.ebay.com", "www.ebay.com.au", "www.ebay.co.uk", "www.ebay.ca",
  "www.argos.co.uk", "www.bestbuy.ca", "www.bestbuy.com", "www.bigw.com.au", "www.currys.co.uk", "www.gumtree.com", "www.gumtree.com.au", "www.harveynorman.com.au", "www.jbhifi.com.au", "www.johnlewis.com", "www.kijiji.ca", "www.kmart.com.au", "www.kogan.com", "www.noelleeming.co.nz", "www.officeworks.com.au", "www.pbtech.co.nz", "www.target.com", "www.thegoodguys.com.au", "www.thewarehouse.co.nz", "www.trademe.co.nz", "www.walmart.ca", "www.walmart.com"];
// News: Google News, Yahoo News and the news websites' own feeds (Bing News is www.bing.com, above).
ALLOWED_HOSTS.push("9to5google.com", "9to5linux.com", "9to5mac.com", "blog.mozilla.org", "deadline.com", "en.mercopress.com", "english.alarabiya.net", "fedoramagazine.org", "feeds.arstechnica.com", "feeds.bbci.co.uk", "feeds.businessinsider.com", "feeds.capi24.com", "feeds.content.dowjones.io", "feeds.ign.com", "feeds.nbcnews.com", "feeds.npr.org", "feeds.skynews.com", "feeds.yle.fi", "finance.yahoo.com", "fortune.com", "github.blog", "globalnews.ca", "hackaday.com", "hnrss.org", "itsfoss.com", "japantoday.com", "kde.org", "kyivindependent.com", "linuxiac.com", "lobste.rs", "lwn.net", "mexiconewsdaily.com", "news.google.com", "news.yahoo.com", "newsinfo.inquirer.net", "phys.org", "pitchfork.com", "planet.debian.org", "planet.gnome.org", "rss.dw.com", "rss.nytimes.com", "rss.sciam.com", "rss.slashdot.org", "science.nasa.gov", "sports.yahoo.com", "techcrunch.com", "theconversation.com", "timesofindia.indiatimes.com", "variety.com", "www.abc.net.au", "www.africanews.com", "www.aljazeera.com", "www.androidauthority.com", "www.bangkokpost.com", "www.batimes.com.ar", "www.cbsnews.com", "www.cbssports.com", "www.channelnewsasia.com", "www.cnbc.com", "www.dailymaverick.co.za", "www.dawn.com", "www.economist.com", "www.engadget.com", "www.espncricinfo.com", "www.euronews.com", "www.france24.com", "www.fsf.org", "www.hollywoodreporter.com", "www.japantimes.co.jp", "www.jpost.com", "www.livescience.com", "www.nasa.gov", "www.nature.com", "www.newscientist.com", "www.nme.com", "www.nzherald.co.nz", "www.omgubuntu.co.uk", "www.pbs.org", "www.phoronix.com", "www.politico.eu", "www.polygon.com", "www.premiumtimesng.com", "www.propublica.org", "www.quantamagazine.org", "www.rnz.co.nz", "www.rollingstone.com", "www.rte.ie", "www.sbs.com.au", "www.sciencedaily.com", "www.sciencenews.org", "www.scmp.com", "www.skysports.com", "www.smh.com.au", "www.straitstimes.com", "www.technologyreview.com", "www.techradar.com", "www.theage.com.au", "www.theguardian.com", "www.thehindu.com", "www.themoscowtimes.com", "www.theregister.com", "www.theverge.com", "www.tomshardware.com", "www.wired.com", "www.yahoo.com", "www.zdnet.com");
// Jobs: SEEK, LinkedIn, Indeed and Jora; Yahoo News search.
ALLOWED_HOSTS.push("au.seek.com", "nz.seek.com", "www.seek.com.au", "www.seek.co.nz", "www.linkedin.com", "au.indeed.com", "uk.indeed.com", "www.indeed.com", "ca.indeed.com", "nz.indeed.com", "au.jora.com", "nz.jora.com", "news.search.yahoo.com");
// Apps: Google Play, Steam, F-Droid, Flathub and the Microsoft Store.
// News feeds that moved to these addresses.
ALLOWED_HOSTS.push("yle.fi", "tech.yahoo.com", "api.theregister.com", "www.cricinfo.com", "www.ign.com");
ALLOWED_HOSTS.push("rss.marketingtools.apple.com", "play.google.com", "store.steampowered.com", "search.f-droid.org", "flathub.org", "apps.microsoft.com");
// Houses, cars, events, recipes and IMDb, read straight from each section's companies.
ALLOWED_HOSTS.push("flatmates.com.au", "v3.sg.media-imdb.com", "view.com.au", "www.allhomes.com.au", "www.allrecipes.com", "www.autotrader.ca", "www.autotrader.co.uk", "www.autotrader.com", "www.autotrader.com.au", "www.bbcgoodfood.com", "www.cars.com", "www.carsales.com.au", "www.drive.com.au", "www.eventbrite.co.uk", "www.eventbrite.com", "www.eventbrite.com.au", "www.homely.com.au", "www.imdb.com", "www.meetup.com", "www.moshtix.com.au", "www.onthemarket.com", "www.realestate.co.nz", "www.realtor.ca", "www.realtor.com", "www.recipetineats.com", "www.rent.com.au", "www.skiddle.com", "www.taste.com.au", "www.ticketmaster.com", "www.ticketmaster.com.au", "www.zillow.com", "www.zoopla.co.uk");
// More news: Teslarati, Electrek, CleanTechnica, InsideEVs, Rest of World, Global Voices, Democracy Now!,
// Wikinews, Tildes, and community feeds on Lemmy and Mastodon.
ALLOWED_HOSTS.push("cleantechnica.com", "electrek.co", "en.wikinews.org", "globalvoices.org", "insideevs.com", "lemmy.ml", "lemmy.world", "mander.xyz", "mastodon.social", "restofworld.org", "tildes.net", "www.democracynow.org", "www.teslarati.com");
// Games: the lists of the game sites (arcade/js/live.js).
ALLOWED_HOSTS.push("poki.com", "www.y8.com", "lagged.com", "www.kongregate.com", "playgama.com", "www.htmlgames.com", "www.onlinegames.io", "api.famobi.com");
// Corruption and press-freedom news.
ALLOWED_HOSTS.push("declassifiedaus.org", "freedom.press", "theintercept.com", "theklaxon.com.au", "theshot.net.au", "www.bellingcat.com", "www.icij.org", "www.occrp.org", "www.thejuicemedia.com");
// The only address the helper may send a form to: Google News's own link decoder, which turns a
// news.google.com/rss/articles/… link into the real article address.
// Small independent search engines whose answers websites aren't allowed to read: Qwant, Stract, Alexandria, Wiby, Marginalia.
ALLOWED_HOSTS.push("api.qwant.com", "stract.com", "api.alexandria.org", "wiby.me", "api.marginalia.nu", "marginalia-search.com");
// DuckDuckGo: its results page and its instant answers.
ALLOWED_HOSTS.push("html.duckduckgo.com", "api.duckduckgo.com");
// Translate (port of Lingva): Google Translate's own page, when no Lingva server answers.
// Music (port of Beatbump): YouTube Music's own API.
ALLOWED_HOSTS.push("translate.google.com", "music.youtube.com");
// Price tracking (port of PriceBuddy): more stores' product pages.
ALLOWED_HOSTS.push("www.amazon.in", "www.thetechgeeks.com", "www.target.com.au", "www.bunnings.com.au", "www.coles.com.au", "www.woolworths.com.au", "www.bws.com.au", "www.liquorland.com.au", "www.danmurphys.com.au", "www.flipkart.com", "www.takealot.com");
const POST_URLS = ["https://news.google.com/_/DotsSplashUi/data/batchexecute", "https://flathub.org/api/v2/search", "https://stract.com/beta/api/search",
  "https://translate.google.com/_/TranslateWebserverUi/data/batchexecute", "https://music.youtube.com/youtubei/v1/", "https://www.bing.com/ttranslatev3"];
// Translate: a LibreTranslate on your own computer (open source), only its /translate and /languages.
const localTranslator = url => url.protocol === "http:" && /^(localhost|127\.0\.0\.1)$/.test(url.hostname) && /^\/(translate|languages)$/.test(url.pathname);
// YouTube Music answers only requests that look like they come from its own web app (or, for the
// audio addresses, its iPhone app), like Beatbump sends them. Browsers don't let fetch() set these
// headers, so a rule sets them on the helper's own requests to music.youtube.com.
const YTM_UA = "com.google.ios.youtubemusic/6.33 (iPhone16,2; U; CPU iOS 18_1_0 like Mac OS X;)";
// The helper's own address: its id in Chrome, a private one in Firefox (which refuses the id as an address).
const SELF = new URL(api.runtime.getURL("")).hostname;
api.declarativeNetRequest?.updateSessionRules({ removeRuleIds: [1, 2, 3], addRules: [
  { id: 1, priority: 1, condition: { urlFilter: "||music.youtube.com/youtubei/", initiatorDomains: [SELF], resourceTypes: ["xmlhttprequest", "other"] },
    action: { type: "modifyHeaders", requestHeaders: [{ header: "Origin", operation: "set", value: "https://music.youtube.com" }, { header: "Referer", operation: "set", value: "https://music.youtube.com/" }] } },
  { id: 2, priority: 2, condition: { urlFilter: "||music.youtube.com/youtubei/v1/player", initiatorDomains: [SELF], resourceTypes: ["xmlhttprequest", "other"] },
    action: { type: "modifyHeaders", requestHeaders: [{ header: "Origin", operation: "set", value: "https://music.youtube.com" }, { header: "Referer", operation: "set", value: "https://music.youtube.com/" }, { header: "User-Agent", operation: "set", value: YTM_UA }] } },
  // Bing Translator's own request, sent the way its page sends it.
  { id: 3, priority: 1, condition: { urlFilter: "||www.bing.com/ttranslatev3", initiatorDomains: [SELF], resourceTypes: ["xmlhttprequest", "other"] },
    action: { type: "modifyHeaders", requestHeaders: [{ header: "Origin", operation: "set", value: "https://www.bing.com" }, { header: "Referer", operation: "set", value: "https://www.bing.com/translator" }] } },
] }).catch?.(() => {});
// On a phone, sites send smaller pages (half of Bing's results, stores' pictures left for their own scripts to fill in).
// Unitex reads the ones computers get, so the Android app asks for those, as Firefox's own "Desktop site" does.
const ON_PHONE = /Android/.test(navigator.userAgent);
if (ON_PHONE) { const v = navigator.userAgent.match(/Firefox\/([\d.]+)/)?.[1] || "140.0";
  api.declarativeNetRequest?.updateSessionRules({ removeRuleIds: [12], addRules: [
    { id: 12, priority: 1, condition: { excludedRequestDomains: ["youtube.com", "googlevideo.com", "youtubei.googleapis.com"], initiatorDomains: [SELF], resourceTypes: ["xmlhttprequest", "other"] },
      action: { type: "modifyHeaders", requestHeaders: [{ header: "User-Agent", operation: "set", value: `Mozilla/5.0 (X11; Linux x86_64; rv:${v}) Gecko/20100101 Firefox/${v}` }] } },
  ] }).catch?.(() => {}); }
// Google answers a browser it hasn't met with a page that only finishes by running its script. In the Android app that
// page is opened for real, out of sight (App.java, hiddenPage), and read once it's done; a CAPTCHA is left to you.
const googleUnfinished = r => /^https:\/\/www\.google\.com\/search\?/.test(r.url) && /<title>Google Search<\/title>/.test(r.html);
let googleTurn = Promise.resolve();
const finishGoogle = (url, again) => googleTurn = googleTurn.catch(() => {}).then(async () => {
  const r = await again(); if (!googleUnfinished(r)) return r; // it knows this browser by now
  const tab = await call(api.tabs.create.bind(api.tabs), { url, active: false });
  let seen = "the hidden page never loaded"; // how far it got, if it doesn't get there
  try {
    for (const end = Date.now() + 22000; Date.now() < end;) { // (a slow phone takes its time)
      await new Promise(ok => setTimeout(ok, 500));
      const [x] = await call(api.scripting.executeScript.bind(api.scripting), { target: { tabId: tab.id }, injectImmediately: true, func: () => document.readyState !== "loading" && { url: location.href, html: document.documentElement.outerHTML } }).catch(e => { seen = String(e.message || e); return []; });
      const p = x?.result; if (p) seen = `stayed at ${p.url.split("?")[0]}, ${p.html.length} characters`; if (!p || googleUnfinished(p)) continue;
      if (/^https:\/\/www\.google\.com\/(search|sorry)/.test(p.url)) return { status: 200, url: p.url, html: p.html.slice(0, 3_000_000) };
    }
    return { ...r, seen };
  } finally { api.tabs.remove(tab.id, () => void api.runtime.lastError); }
});
function postHeaders(url, body) {
  if (url.hostname === "music.youtube.com") {
    let client = ""; try { client = JSON.parse(body).context.client.clientName; } catch {}
    const ios = client === "IOS_MUSIC";
    return { "Content-Type": "application/json", "X-YouTube-Client-Name": ios ? "26" : "67", "X-YouTube-Client-Version": ios ? "6.33" : "1.20250310.01.00", "X-Origin": "https://music.youtube.com", "Accept-Language": "en-us,en;q=0.5" };
  }
  return { "Content-Type": /^(flathub\.org|stract\.com)$/.test(url.hostname) ? "application/json" : "application/x-www-form-urlencoded;charset=UTF-8" };
}
const ALLOWED_PAGES = ["https://catancats.github.io/Unitex/", "http://localhost/", "http://localhost:"];
// Shops' picture servers that browsers' tracking protection blocks on other sites: the helper loads
// their pictures for the page (images only, nothing else from these hosts).
const IMAGE_HOSTS = ["i.ebayimg.com", "m.media-amazon.com", "images-na.ssl-images-amazon.com", "i5.walmartimages.com", "pisces.bbystatic.com"];

api.runtime.onMessage.addListener((msg, sender, reply) => {
  // Unitex pages, and Beatbump's page inside this extension (index.html), which may only ask its own server.
  const ownPage = (sender.url || "").startsWith(api.runtime.getURL(""));
  if (ownPage) { if (msg.beatbump) { beatbumpRequest(msg.beatbump).then(reply, err => reply({ error: String(err) })); return true; } return; }
  if (!ALLOWED_PAGES.some(p => (sender.url || "").startsWith(p))) return;
  // Front ends copied into Unitex (projects/): the helper is their server. Any method, headers and a
  // binary body (base64), answered with status, headers and the body (base64), for their own hosts only.
  if (msg.beatbump) { beatbumpRequest(msg.beatbump).then(reply, err => reply({ error: String(err) })); return true; }
  if (msg.request) { frontEndRequest(msg.request).then(reply, err => reply({ error: String(err) })); return true; }
  // The AI tab's ChatGPT, Gemini and Copilot, asked on their own websites (below).
  // (Unitex only, not another program's page on this computer: these can be your own signed-in accounts.)
  if (msg.ai && !/^(https:\/\/catancats\.github\.io\/Unitex|http:\/\/localhost:8766\/Unitex)\//.test(sender.url)) { reply({ error: "not allowed" }); return; }
  if (msg.ai) { askAiSite(msg.ai, sender.tab).then(reply, err => reply({ error: String(err?.message || err) })); return true; }
  // Offline translation: which language is this? The browser itself knows, nothing is sent anywhere.
  if (msg.detect != null) {
    if (!api.i18n?.detectLanguage) { reply({ language: "" }); return; }
    api.i18n.detectLanguage(String(msg.detect).slice(0, 2000), r => { void api.runtime.lastError; reply({ language: (r?.languages?.[0]?.language || "").split("-")[0] }); });
    return true;
  }
  // Unitex has just saved a newer version over this helper's own folder (version.js): start again from it.
  if (msg.reload) { reply({ status: 200 }); setTimeout(() => api.runtime.reload(), 200); return; }
  let url;
  try { url = new URL(msg.url); } catch { reply({ error: "bad url" }); return; }
  // Microsoft Rewards: the search you just made, opened on bing.com in a tab of its own, in front for a few
  // seconds so Bing's page is really seen (its counting only runs on a visible page), then back to Unitex and
  // closed. Only Bing searches. Replies once Bing's page has loaded, with the address it ended on.
  if (msg.bingTab) {
    if (!api.tabs?.create) { reply({ error: "the app can't open it (use the browser extension for Rewards)" }); return; }
    if (url.origin !== "https://www.bing.com" || url.pathname !== "/search") { reply({ error: "not allowed" }); return; }
    const back = sender.tab?.id;
    api.tabs.create({ url: url.href, active: true, ...(back != null ? { openerTabId: back } : {}) }, tab => {
      if (!tab) { reply({ error: api.runtime.lastError?.message || "couldn't open a tab" }); return; }
      let done = false, answered = false;
      const answer = r => { if (!answered) { answered = true; reply(r); } };
      const close = () => { if (done) return; done = true; api.tabs.onUpdated.removeListener(watch); api.tabs.remove(tab.id, () => void api.runtime.lastError); };
      const watch = (id, info, t) => {
        if (id !== tab.id || info.status !== "complete") return;
        answer({ status: 200, url: t?.url || "", title: t?.title || "" });
        setTimeout(() => { if (back != null) api.tabs.update(back, { active: true }, () => void api.runtime.lastError); setTimeout(close, 4000); }, 4000);
      };
      api.tabs.onUpdated.addListener(watch);
      setTimeout(() => { answer({ error: "Bing didn't finish loading" }); close(); }, 30000);
    });
    return true;
  }
  if (msg.image) {
    if (url.protocol !== "https:" || !(IMAGE_HOSTS.includes(url.hostname) || ALLOWED_HOSTS.includes(url.hostname))) { reply({ error: "not allowed" }); return; }
    fetch(url, { credentials: "omit", headers: { Accept: "image/avif,image/webp,image/*" } }).then(async r => {
      const type = r.headers.get("content-type") || "";
      if (!r.ok || !type.startsWith("image/")) return reply({ error: `HTTP ${r.status}` });
      const bytes = new Uint8Array(await r.arrayBuffer());
      if (bytes.length > 4_000_000) return reply({ error: "too big" });
      let bin = ""; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      reply({ status: r.status, url: r.url, image: `data:${type.split(";")[0]};base64,${btoa(bin)}` });
    }).catch(err => reply({ error: String(err) }));
    return true;
  }
  const local = localTranslator(url);
  if (!local && (url.protocol !== "https:" || !ALLOWED_HOSTS.includes(url.hostname))) { reply({ error: "not allowed" }); return; }

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), local ? 30000 : 10000);
  if (msg.post != null && !local && !POST_URLS.some(p => url.href.startsWith(p))) { reply({ error: "not allowed" }); clearTimeout(timer); return; }
  const init = msg.post != null
    ? { method: "POST", credentials: url.hostname === "music.youtube.com" || local ? "omit" : "include", signal: ctrl.signal, headers: postHeaders(url, String(msg.post)), body: String(msg.post) }
    : { credentials: msg.anon ? "omit" : "include", signal: ctrl.signal, headers: { Accept: "text/html,application/xhtml+xml" } };
  const load = async i => { const r = await fetch(url, i); return { status: r.status, url: r.url, html: (await r.text()).slice(0, 3_000_000) }; };
  load(init)
    .then(r => ON_PHONE && googleUnfinished(r) ? finishGoogle(url.href, () => load({ ...init, signal: AbortSignal.timeout(8000) })).catch(e => ({ ...r, seen: String(e?.message || e) })) : r)
    .then(reply)
    .catch(err => reply({ error: String(err) }))
    .finally(() => clearTimeout(timer));
  return true; // reply asynchronously
});

// ---------- ChatGPT, Gemini and Copilot, on their own websites ----------
// Opens the site in a small window kept minimised (a tab behind Unitex where that can't be), with your own sign-in if you have one, and has ai-site.js ask the question there.
// Only the page opened for it is touched. When the site wants something from you, Unitex asks to show it to you.
const AI_SITES = { chatgpt: "https://chatgpt.com/", gemini: "https://gemini.google.com/app", copilot: "https://copilot.microsoft.com/" };
const aiSiteUrl = u => { try { return /^(chatgpt\.com|gemini\.google\.com|((www\.)?copilot|copilot\.microsoft)\.com)$/.test(new URL(u).hostname); } catch { return false; } };
const call = (f, ...args) => new Promise((ok, no) => f(...args, r => { const e = api.runtime.lastError; e ? no(new Error(e.message)) : ok(r); }));
const aiOpened = new Set();
// A page nobody sees is hardly ever drawn, and these sites write their answer as they draw: this has them go on meanwhile.
// (Once the chat itself is there, not on a check or sign-in page.)
function drawUnseen() {
  if (!window.unitexDraw) {
    const later = new Map(), real = window.requestAnimationFrame.bind(window), stop = window.cancelAnimationFrame.bind(window); let n = 1e9;
    window.requestAnimationFrame = f => { const id = ++n; later.set(id, f); real(t => { if (later.delete(id)) f(t); }); return id; }; // drawn, or done here: whichever is first
    window.cancelAnimationFrame = id => { if (!later.delete(id)) stop(id); };
    window.unitexDraw = () => { for (let i = 0, t = performance.now(); i < 40 && later.size; i++, t += 16) { const now = [...later.values()]; later.clear(); for (const f of now) try { f(t); } catch (e) { console.error(e); } } };
  }
  window.unitexDraw();
}
async function askAiSite({ op, site, tab, q, turn }, from) {
  if (!api.tabs?.create || !api.scripting) return { error: "this app can't open it yet" };
  if (op === "open") {
    if (!AI_SITES[site]) return { error: "not allowed" };
    const w = api.windows?.create && await call(api.windows.create.bind(api.windows), { url: AI_SITES[site], type: "popup", state: "minimized" }).catch(() => null);
    // (Some browsers open it in full all the same: then it's put away at once, and Unitex stays in front.)
    if (w && w.state !== "minimized") { await call(api.windows.update.bind(api.windows), w.id, { state: "minimized" }).catch(() => {}); if (from?.windowId != null) await call(api.windows.update.bind(api.windows), from.windowId, { focused: true }).catch(() => {}); }
    const t = w?.tabs?.[0] || await call(api.tabs.create.bind(api.tabs), { url: AI_SITES[site], active: false, ...(from?.id != null ? { openerTabId: from.id } : {}) });
    aiOpened.add(t.id);
    api.tabs.update(t.id, { autoDiscardable: false }, () => void api.runtime.lastError);
    return { tab: t.id };
  }
  const t = await call(api.tabs.get.bind(api.tabs), tab).catch(() => null);
  if (!t) return { state: "closed" };
  const win = t.windowId !== from?.windowId ? t.windowId : null, toWin = (id, how) => call(api.windows.update.bind(api.windows), id, how).catch(() => {}); // its own window
  if (op === "show") { await call(api.tabs.update.bind(api.tabs), tab, { active: true }); if (win) await toWin(win, { state: "normal", focused: true }); return {}; }
  if (op === "back") {
    if (win && (aiOpened.has(tab) || aiSiteUrl(t.url))) await toWin(win, { state: "minimized" });
    if (from?.id != null) { await call(api.tabs.update.bind(api.tabs), from.id, { active: true }); if (win) await toWin(from.windowId, { focused: true }); }
    return {};
  }
  if (op === "close" && aiOpened.delete(tab)) { await call(api.tabs.remove.bind(api.tabs), tab); return {}; }
  if (op === "step" && !/^https?:/.test(t.url || "")) return { state: "waiting" }; // just opening
  if (!aiSiteUrl(t.url)) return { state: op === "step" ? "check" : "closed" }; // a sign-in page: yours
  if (op === "close") { await call(api.tabs.remove.bind(api.tabs), tab); return {}; }
  if (op !== "step" && op !== "stop") return { error: "not allowed" };
  const run = (what) => call(api.scripting.executeScript.bind(api.scripting), { target: { tabId: tab }, ...what });
  try {
    await run({ files: ["ai-site.js"] });
    const [r] = await run({ func: (op, q, turn) => globalThis.unitexAiSite[op](q, turn), args: [op, String(q || ""), turn || 0] });
    if (/^(asking|writing)$/.test(r?.result?.state)) await run({ world: "MAIN", func: drawUnseen }).catch(() => {});
    return r?.result || { state: "waiting" };
  } catch { return { state: "waiting" }; } // between two pages
}

// ---------- copied-in front ends (projects/) ----------
// Hosts each front end's own server would talk to. Matched as the host itself or any host under it.
const FRONT_END_HOSTS = [
  // Materialious (YouTube): YouTube.js talks to YouTube itself, video comes from googlevideo.com.
  "youtube.com", "youtube-nocookie.com", "youtubei.googleapis.com", "googlevideo.com", "ytimg.com", "ggpht.com",
];
const frontEndHost = h => FRONT_END_HOSTS.some(d => h === d || h.endsWith("." + d));
// Headers browsers keep for themselves; YouTube wants its own Origin/Referer, set by a rule below.
const FORBIDDEN = /^(host|origin|referer|cookie|user-agent|content-length|connection|accept-encoding|sec-|proxy-)/i;
api.declarativeNetRequest?.updateSessionRules({ removeRuleIds: [10], addRules: [
  { id: 10, priority: 1, condition: { requestDomains: ["youtube.com", "youtubei.googleapis.com", "googlevideo.com"], initiatorDomains: [SELF], resourceTypes: ["xmlhttprequest", "other"] },
    action: { type: "modifyHeaders", requestHeaders: [{ header: "Origin", operation: "set", value: "https://www.youtube.com" }, { header: "Referer", operation: "set", value: "https://www.youtube.com/" }] } },
] }).catch?.(() => {});
// YouTube's playback token is made for the browser name YouTube.js uses (bgutils-js USER_AGENT, as Materialious's own
// server and apps send); with another name on the requests YouTube stops the video after about a minute.
api.declarativeNetRequest?.updateSessionRules({ removeRuleIds: [11], addRules: [
  { id: 11, priority: 1, condition: { requestDomains: ["www.youtube.com", "googlevideo.com"], initiatorDomains: [SELF], resourceTypes: ["xmlhttprequest", "other"] },
    action: { type: "modifyHeaders", requestHeaders: [{ header: "User-Agent", operation: "set", value: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36(KHTML, like Gecko)" }] } },
] }).catch?.(() => {});
const toB64 = bytes => { let bin = ""; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(bin); };
const fromB64 = b => Uint8Array.from(atob(b), c => c.charCodeAt(0));
async function frontEndRequest(req) {
  const url = new URL(req.url);
  if (url.protocol !== "https:" || !frontEndHost(url.hostname)) return { error: "not allowed" };
  const headers = {};
  for (const [k, v] of req.headers || []) if (!FORBIDDEN.test(k)) headers[k] = v;
  const method = (req.method || "GET").toUpperCase();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 30000);
  try {
    const r = await fetch(url, { method, headers, credentials: "omit", signal: ctrl.signal, ...(req.body != null && !/^(GET|HEAD)$/.test(method) ? { body: fromB64(req.body) } : {}) });
    const body = new Uint8Array(await r.arrayBuffer());
    return { status: r.status, url: r.url, headers: [...r.headers], body: toB64(body) };
  } finally { clearTimeout(timer); }
}

// ---------- Beatbump's server (projects/beatbump, compiled to WebAssembly by projects/beatbump-helper) ----------
// Started on first use; answers Beatbump's own /api/v1/… routes. Its requests to YouTube Music use the helper's fetch.
let beatbumpReady = null;
function startBeatbump() {
  beatbumpReady ??= (async () => {
    const go = new Go();
    const { instance } = await WebAssembly.instantiateStreaming(fetch(api.runtime.getURL("beatbump.wasm")), go.importObject);
    go.run(instance);
    for (let i = 0; i < 100 && !globalThis.beatbumpServe; i++) await new Promise(r => setTimeout(r, 50));
    if (!globalThis.beatbumpServe) throw new Error("Beatbump's server didn't start");
  })();
  return beatbumpReady;
}
async function beatbumpRequest(req) {
  if (!/^\/api\/v1\//.test(req.path || "")) return { error: "not allowed" };
  await startBeatbump();
  return beatbumpServe(req.method || "GET", req.path, req.headers || [], req.body ?? null);
}
