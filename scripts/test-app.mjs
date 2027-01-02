// Checks a running Unitex app from outside, the way your browser uses it: the site is served, its helper reads a real
// page through the relay, and other websites are turned away. Used by .github/workflows/app.yml on every platform.
const base = "http://localhost:8766", mine = { Origin: "https://catancats.github.io" };
const until = async (what, f, ms) => { const end = Date.now() + ms; let last; while (Date.now() < end) { try { const v = await f(); if (v) return v; } catch (e) { last = e; } await new Promise(r => setTimeout(r, 1500)); } throw new Error(`${what}: ${last || "no answer"}`); };
const info = await until("the app answers", async () => (await fetch(base + "/app/info", { headers: mine })).json(), 120000);
console.log("app:", JSON.stringify(info));
const page = await fetch(base + "/Unitex/search.html"); if (page.status !== 200 || !(await page.text()).includes("Unitex")) throw new Error("the site isn't served");
if ((await fetch(base + "/app/helper", { method: "POST", headers: { Origin: "https://example.com" }, body: "{}" })).status !== 403) throw new Error("another website got in");
const read = await until("the helper reads a page", async () => { const r = await (await fetch(base + "/app/helper", { method: "POST", headers: mine, body: JSON.stringify({ url: "https://www.icij.org/feed/" }) })).json(); if (!r.html) throw new Error(JSON.stringify(r).slice(0, 200)); return r; }, 150000);
console.log("helper read ICIJ's news:", read.status, read.html.length, "characters");

// The real sites people use, through the app. Only reported: these sites often refuse a build machine's address.
const ask = body => fetch(base + "/app/helper", { method: "POST", headers: mine, body: JSON.stringify(body) }).then(r => r.json());
const report = async (what, f) => { try { console.log(`${what}:`, await f()); } catch (e) { console.log(`${what}: failed,`, String(e).slice(0, 150)); } };
await Promise.all([
  report("Bing Translator", async () => {
    const h = (await ask({ url: "https://www.bing.com/translator" })).html || "";
    const ig = h.match(/IG:"([0-9A-F]+)"/i)?.[1], iid = h.match(/data-iid="(translator\.\d+)"/)?.[1] || "translator.5028", k = h.match(/params_AbusePreventionHelper\s*=\s*\[(\d+),"([^"]+)"/);
    if (!ig || !k) return `no session key (${h.length} characters)`;
    const r = await ask({ url: `https://www.bing.com/ttranslatev3?isVertical=1&IG=${ig}&IID=${iid}.1`, post: new URLSearchParams({ fromLang: "en", to: "fr", text: "good morning", token: k[2], key: k[1] }).toString() });
    return `${r.status} ${(r.html || r.error).slice(0, 160)}`;
  }),
  ...[["Google search", "https://www.google.com/search?q=lamp&hl=en"], ["a second Google search", "https://www.google.com/search?q=sofa&hl=en"], ["Google Images", "https://www.google.com/search?q=lamp&udm=2&hl=en"], ["Bing search", "https://www.bing.com/search?q=lamp"], ["eBay", "https://www.ebay.com/sch/i.html?_nkw=lamp"]].map(([n, url]) => report(n, async () => {
const t = Date.now(), r = await ask({ url }); return `${Math.round((Date.now() - t) / 100) / 10}s, ${r.status} ${r.error || ""} ${r.html?.length || 0} characters, ${(r.html?.match(/<h3|class="b_algo"|class="s-(item|card)\b/g) || []).length} results${/<title>Google Search<\/title>/.test(r.html || "") ? `, Google's unfinished page (${r.seen || "not opened"})` : ""}${/\/sorry\/|captcha/i.test(r.url + (r.html || "").slice(0, 3000)) ? ", asked for a CAPTCHA" : ""}`;
  })),
]);
