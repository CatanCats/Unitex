// Lingva Translate's server inside Unitex Helper: its own API route handlers (pages/api/v1/…), unchanged,
// called with a small stand-in for Next.js's req/res instead of a Node server.
// axios is 1.x here (falls back to fetch, which the helper's service worker has; 0.27 needed XMLHttpRequest).
import translate from "../lingva-translate/pages/api/v1/[[...slug]]";
import languages from "../lingva-translate/pages/api/v1/languages/[[...slug]]";

function serve(handler, method, path, query) {
  return new Promise(resolve => {
    const headers = {};
    let status = 200;
    const res = {
      statusCode: 200,
      setHeader(k, v) { headers[k.toLowerCase()] = String(v); return res; },
      getHeader(k) { return headers[k.toLowerCase()]; },
      removeHeader(k) { delete headers[k.toLowerCase()]; },
      status(c) { status = res.statusCode = c; return res; },
      json(o) { headers["content-type"] = "application/json"; resolve({ status, headers: Object.entries(headers), body: JSON.stringify(o) }); return res; },
      end(b) { resolve({ status: res.statusCode || status, headers: Object.entries(headers), body: b == null ? "" : String(b) }); return res; },
    };
    const req = { method, url: path, headers: {}, query };
    Promise.resolve(handler(req, res)).catch(e => resolve({ status: 500, headers: [], body: JSON.stringify({ error: String(e) }) }));
  });
}

// lingvaServe("GET", "/api/v1/en/es/hello") -> { status, headers, body }
globalThis.lingvaServe = (method, target) => {
  const url = new URL(target, "https://lingva.invalid");
  const parts = url.pathname.split("/").filter(Boolean).map(decodeURIComponent); // api, v1, …
  if (parts[0] !== "api" || parts[1] !== "v1") return Promise.resolve({ status: 404, headers: [], body: '{"error":"Not Found"}' });
  const rest = parts.slice(2);
  const query = Object.fromEntries(url.searchParams);
  if (rest[0] === "languages") return serve(languages, method, target, { ...query, slug: rest.slice(1) });
  return serve(translate, method, target, { ...query, slug: rest });
};
