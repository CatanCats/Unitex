// Unitex glue for Beatbump's front end (index.html, bb_app/ (its _app/, renamed: Chrome refuses top-level names starting with "_") … copied from Beatbump's published image).
// Beatbump expects to be the whole site and to have its server at /api/v1: here the site is this extension,
// and its server is Beatbump's own Go server in the helper (beatbump.wasm, see background.js).
(() => {
  const api = globalThis.chrome || globalThis.browser;
  // Beatbump's router wants "/" (or /search/…), not /index.html. ?q= opens a search.
  const q = new URLSearchParams(location.search).get("q");
  if (location.pathname === "/index.html") history.replaceState(null, "", q ? `/search/${encodeURIComponent(q)}?filter=all` : "/home");

  const toB64 = bytes => { let bin = ""; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(bin); };
  const fromB64 = b => Uint8Array.from(atob(b || ""), c => c.charCodeAt(0));
  const originalFetch = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const req = new Request(input, init);
    const url = new URL(req.url);
    if (url.origin !== location.origin || !url.pathname.startsWith("/api/v1/")) return originalFetch(input, init);
    const body = /^(GET|HEAD)$/.test(req.method) ? null : new Uint8Array(await req.arrayBuffer());
    const res = await new Promise(resolve => api.runtime.sendMessage({ beatbump: { method: req.method, path: url.pathname + url.search, headers: [...req.headers], body: body && body.length ? toB64(body) : null } }, r => resolve(r || { error: api.runtime.lastError?.message || "no answer" })));
    if (res.error) throw new TypeError(`Beatbump's server: ${res.error}`);
    const headers = new Headers(res.headers || []);
    return new Response([204, 304].includes(res.status) ? null : fromB64(res.body), { status: res.status, headers });
  };
})();
