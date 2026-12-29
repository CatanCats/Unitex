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
