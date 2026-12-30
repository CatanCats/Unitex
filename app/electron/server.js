// The app's own small web server, on this computer only (127.0.0.1). It serves Unitex the way GitHub Pages does, and
// answers Unitex pages in your normal browser (applink.js) through the app's copy of Unitex Helper (../relay.html).
// app/android/…/Server.java does the same on Android.
const http = require("http"), fs = require("fs"), path = require("path"), crypto = require("crypto");
const PORT = 8766;
const ORIGINS = ["https://catancats.github.io", `http://localhost:${PORT}`];
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png",
  ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp", ".avif": "image/avif", ".ico": "image/x-icon", ".wasm": "application/wasm", ".woff2": "font/woff2", ".woff": "font/woff",
  ".ttf": "font/ttf", ".txt": "text/plain", ".xml": "application/xml", ".webmanifest": "application/manifest+json", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".zip": "application/zip" };

function startServer({ root, info, open, ai }) {
  const key = crypto.randomBytes(24).toString("hex"); // only the app's own relay page knows it
  const jobs = [], waiting = new Map();
  let idle = null; // the relay's request, held open until there is something to do
  const hand = () => { if (idle && jobs.length) { const r = idle; idle = null; json(r, 200, jobs.splice(0)); } };
  const json = (res, status, data, headers = {}) => { if (res.writableEnded) return; res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store", ...headers }); res.end(JSON.stringify(data)); };
  const body = req => new Promise((ok, no) => { const parts = []; let n = 0; req.on("data", d => { n += d.length; if (n > 30e6) { req.destroy(); no(new Error("too big")); } else parts.push(d); }); req.on("end", () => ok(Buffer.concat(parts).toString("utf8"))); req.on("error", no); });

  const server = http.createServer(async (req, res) => {
    try {
      // Another website can't pretend to be this address (DNS rebinding).
      if (![`localhost:${PORT}`, `127.0.0.1:${PORT}`].includes(req.headers.host)) { res.writeHead(403); return res.end(); }
      const url = new URL(req.url, `http://localhost:${PORT}`);
      if (url.pathname.startsWith("/app/")) return await app(req, res, url);
      if (!["GET", "HEAD"].includes(req.method)) { res.writeHead(405); return res.end(); }
      file(req, res, url);
    } catch { if (!res.headersSent) res.writeHead(500); res.end(); }
  });

  async function app(req, res, url) {
    const what = url.pathname.slice(5);
    // The relay page's side.
    if (what === "next" || what === "done") {
      if (url.searchParams.get("k") !== key) return json(res, 403, { error: "not allowed" });
      if (what === "done") { const { id, res: r } = JSON.parse(await body(req)); waiting.get(id)?.(r); waiting.delete(id); return json(res, 200, {}); }
      if (idle) json(idle, 200, []);
      idle = res;
      const t = setTimeout(() => { if (idle === res) { idle = null; json(res, 200, []); } }, 25000);
      res.on("close", () => { clearTimeout(t); if (idle === res) idle = null; });
      return hand();
    }
    // Unitex's side: only Unitex's own pages may ask.
    const origin = req.headers.origin || (req.headers["sec-fetch-site"] === "same-origin" ? ORIGINS[1] : "");
    if (!ORIGINS.includes(origin)) return json(res, 403, { error: "not allowed" });
    const cors = { "Access-Control-Allow-Origin": origin, "Vary": "Origin", "Access-Control-Allow-Private-Network": "true", "Access-Control-Allow-Methods": "GET, POST", "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Max-Age": "600" };
    if (req.method === "OPTIONS") { res.writeHead(204, cors); return res.end(); }
    if (what === "info") return json(res, 200, info(), cors);
    if (req.method !== "POST") return json(res, 405, {}, cors);
    const msg = JSON.parse(await body(req));
    // A site's own page (its CAPTCHA or cookie question), opened in the app, whose cookies the helper uses.
    if (what === "open") { const u = new URL(msg.url); if (u.protocol === "https:") open(u.href); return json(res, 200, {}, cors); }
    if (what !== "helper") return json(res, 404, {}, cors);
    if (msg.ai) return json(res, 200, await ai(msg.ai).catch(e => ({ error: String(e?.message || e) })), cors);
    const id = "a" + crypto.randomUUID();
    const answer = await new Promise(ok => { waiting.set(id, ok); jobs.push({ id, msg }); hand(); setTimeout(() => { if (waiting.delete(id)) ok({ error: "the app didn't answer" }); }, 45000); });
    json(res, 200, answer, cors);
  }

  function file(req, res, url) {
    const base = root();
    if (!url.pathname.startsWith("/Unitex/")) { res.writeHead(302, { Location: "/Unitex/" }); return res.end(); }
    let f = path.resolve(base, "." + path.sep + decodeURIComponent(url.pathname.slice(8)));
    if (f !== base && !f.startsWith(base + path.sep)) { res.writeHead(403); return res.end(); }
    const is = p => { try { return fs.statSync(p); } catch { return null; } };
    let st = is(f), status = 200;
    if (st?.isDirectory()) {
      if (!url.pathname.endsWith("/")) { res.writeHead(301, { Location: url.pathname + "/" + url.search }); return res.end(); }
      f = path.join(f, "index.html"); st = is(f);
    }
    if (!st && is(f + ".html")) { f += ".html"; st = is(f); }
    if (!st) { f = path.join(base, "404.html"); st = is(f); status = 404; }
    if (!st) { res.writeHead(404); return res.end(); }
    res.writeHead(status, { "Content-Type": TYPES[path.extname(f).toLowerCase()] || "application/octet-stream", "Content-Length": st.size, "Cache-Control": "no-cache" });
    if (req.method === "HEAD") return res.end();
    fs.createReadStream(f).on("error", () => res.destroy()).pipe(res);
  }

  return new Promise((ok, no) => { server.once("error", no); server.listen(PORT, "127.0.0.1", () => {
    // "localhost" is ::1 first on some computers.
    const six = http.createServer((a, b) => server.emit("request", a, b)); six.on("error", () => {}); six.listen(PORT, "::1");
    ok({ key, close: () => { server.close(); six.close(); } });
  }); });
}
module.exports = { startServer, PORT };
