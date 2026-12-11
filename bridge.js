// Unitex bridge for the front ends copied into Unitex (projects/, built into youtube/, music/, …).
// Those projects expect a server of their own. In Unitex, your browser plus Unitex Helper is that server:
// this file gives each front end the helper's general request (any method, headers and a binary body), and
// plugs it into the hook each project already has for this (Materialious: window.materialiousCompanionFetch).
// Loaded first in each front end's index.html by scripts/build-projects.sh; the projects' code is unchanged.
(() => {
  "use strict";
  const NEED = "1.19.0";
  const helper = () => document.documentElement.dataset.unitexHelper || "";
  const older = (a, b) => { const x = a.split(".").map(Number), y = b.split(".").map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) < (y[i] || 0); return false; };
  const ready = () => !!helper() && !older(helper(), NEED);
  const originalFetch = window.fetch.bind(window);

  let seq = 0;
  const waiting = new Map();
  window.addEventListener("message", e => {
    if (e.source !== window || e.data?.type !== "unitex-helper-result" || !waiting.has(e.data.id)) return;
    const done = waiting.get(e.data.id); waiting.delete(e.data.id); done(e.data);
  });
  const toB64 = bytes => { let bin = ""; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(bin); };
  const fromB64 = b => Uint8Array.from(atob(b || ""), c => c.charCodeAt(0));

  // fetch(), answered by Unitex Helper.
  async function unitexFetch(input, init) {
    const req = new Request(input, init);
    const body = /^(GET|HEAD)$/.test(req.method) ? null : new Uint8Array(await req.arrayBuffer());
    const id = "b" + (++seq) + Math.random().toString(36).slice(2);
    const res = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => { waiting.delete(id); reject(new TypeError("Unitex Helper didn't answer")); }, 35000);
      waiting.set(id, r => { clearTimeout(timer); resolve(r); });
      req.signal?.addEventListener("abort", () => { clearTimeout(timer); waiting.delete(id); reject(new DOMException("Aborted", "AbortError")); });
      window.postMessage({ type: "unitex-helper-fetch", id, request: { url: req.url, method: req.method, headers: [...req.headers], body: body && body.length ? toB64(body) : null } }, location.origin);
    });
    if (res.error) throw new TypeError(`Unitex Helper: ${res.error}`);
    const headers = new Headers();
    for (const [k, v] of res.headers || []) { try { headers.append(k, v); } catch {} }
    const noBody = [101, 204, 205, 304].includes(res.status) || req.method === "HEAD";
    const out = new Response(noBody ? null : fromB64(res.body), { status: res.status, headers });
    Object.defineProperty(out, "url", { value: res.url || req.url });
    return out;
  }

  // Which hosts a front end sends through the helper; everything else is fetched as usual.
  const viaHelper = hosts => (input, init) => {
    let host = "";
    try { host = new URL(input instanceof Request ? input.url : String(input), location.href).hostname; } catch {}
    return hosts.some(d => host === d || host.endsWith("." + d)) ? unitexFetch(input, init) : originalFetch(input, init);
  };

  window.unitexHelper = { ready, need: NEED, installed: helper, fetch: unitexFetch, viaHelper, originalFetch };

  const app = location.pathname.replace(/^\/Unitex\//, "").split("/")[0];
  // Materialious: with this hook it runs YouTube itself (its "YouTube" backend, YouTube.js) instead of needing an Invidious server.
  // Inside Unitex there's one search bar and one set of buttons: Unitex's. Materialious's own top bar is hidden
  // (whatever helper version is installed).
  if (app === "youtube" && window.top !== window)
    document.documentElement.appendChild(Object.assign(document.createElement("style"), { textContent: "#top-content{display:none!important}" }));
  // The shop (Vendure's storefront): Unitex's search bar searches the stores, so its own is hidden too.
  if (app === "shop" && window.top !== window)
    document.documentElement.appendChild(Object.assign(document.createElement("style"), { textContent: "vsf-product-search-bar{display:none!important}" }));
  // No branding: the storefront's "Get your own FREE storefront starter kit" line and its "Vendure Angular
  // Starter" home banner (with its picture from Vendure's demo server) are hidden.
  if (app === "shop")
    document.documentElement.appendChild(Object.assign(document.createElement("style"), { textContent:
      "vsf-layout-header p:has(a[href*='storefront-angular-starter']),vsf-home-page>div.relative:first-child,img[alt='Vendure Storefront'],vsf-layout-footer a[href*='github.com/vendure']{display:none!important}" }));
  // Inside Unitex the shop is the page: no header bar (its "Sign In" bar, menu and cart: the sections and
  // categories are tiles on its home page, the cart is Unitex's ♡ Saved) and no footer.
  if (app === "shop" && window.top !== window)
    document.documentElement.appendChild(Object.assign(document.createElement("style"), { textContent:
      "vsf-layout-header,vsf-collections-menu-mobile,vsf-layout-footer{display:none!important}" }));
  // The shop wears the area's colour (Houses red, Cars blue, Shopping amber… Unitex's accent for the area).
  if (app === "shop" && window.top !== window) {
    try {
      const accent = getComputedStyle(window.parent.document.body).getPropertyValue("--accent").trim();
      if (accent) document.documentElement.appendChild(Object.assign(document.createElement("style"), { textContent:
        `[class*="bg-primary-"]{background-color:${accent}!important}[class*="text-primary-"]{color:${accent}!important}[class*="border-primary-"]{border-color:${accent}!important}[class*="ring-primary-"]{--tw-ring-color:${accent}!important}` }));
    } catch {}
  }
  // The cart is Unitex's Saved list (the shop's Shop API saves what's added): the cart button opens Saved, and
  // "Add to cart" reads "♡ Save".
  if (app === "shop" && window.top !== window) {
    addEventListener("click", e => {
      if (!e.target.closest?.("vsf-cart-toggle") || !window.parent?.openSavedDrawer) return;
      e.preventDefault(); e.stopPropagation(); window.parent.openSavedDrawer();
    }, true);
    const words = [[/^\s*Add to cart\s*$/, "♡ Save"], [/\bin cart\b/, "saved"]];
    const relabel = root => { const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode());) for (const [re, to] of words) if (re.test(n.data)) n.data = n.data.replace(re, to); };
    addEventListener("DOMContentLoaded", () => { relabel(document.body); new MutationObserver(m => m.forEach(r => r.addedNodes.forEach(n => n.nodeType === 3 ? relabel(n.parentNode || document.body) : n.nodeType === 1 && relabel(n)))).observe(document.body, { childList: true, subtree: true, characterData: true }); });
  }
  // The area's sections in the shop's menu (Products, Houses, Cars…) open that section in Unitex.
  if (app === "shop") addEventListener("click", e => {
    const a = e.target.closest?.('a[href*="/category/go-"]');
    if (!a || !window.parent?.unitexGo) return;
    const [t, ...s] = a.getAttribute("href").split("/category/go-")[1].split("-");
    e.preventDefault(); e.stopPropagation(); window.parent.unitexGo(t, s.join("-"));
  }, true);
  // A category link in the shop (Unitex's categories: its menu, breadcrumbs, tiles) opens that category's page,
  // filled with what the stores have in it (search.js, openAreaCategory).
  if (app === "shop") addEventListener("click", e => {
    const a = e.target.closest?.('a[href*="/category/find-"]');
    if (!a || !window.parent?.openAreaCategory) return;
    const slug = a.getAttribute("href").split("/category/")[1].replace(/[/?#].*$/, "");
    let cats = []; try { cats = JSON.parse(sessionStorage.getItem("unitex.shop.cats") || "[]"); } catch {}
    const c = cats.find(c => "find-" + (c.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "store") === slug);
    if (c && window.parent.openAreaCategory(c.name, c.q)) { e.preventDefault(); e.stopPropagation(); }
  }, true);
  // A product's page in the shop: its reviews, read from the store's own page in the background once it's opened
  // (search.js, unitexReviews), under the product: the rating, how many reviews, and the reviews themselves.
  if (app === "shop" && window.parent?.unitexReviews) {
    const hash = s => { let h = 5381; for (let i = 0; i < s.length; i++) h = (h * 33 + s.charCodeAt(i)) >>> 0; return h.toString(36); };
    const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
    const stars = n => n == null ? "" : `<span style="color:#f59e0b;letter-spacing:1px" aria-label="${n} out of 5">${"★".repeat(Math.round(n))}${"☆".repeat(5 - Math.round(n))}</span>`;
    let shown = "";
    setInterval(() => {
      const m = location.pathname.match(/\/product\/(u[a-z0-9]+)/);
      const page = document.querySelector("vsf-product-detail > div");
      if (!m || !page) { if (!m) shown = ""; return; }
      if (shown === m[1] && page.querySelector(".unitex-reviews")) return;
      shown = m[1];
      let items = []; try { items = JSON.parse(sessionStorage.getItem("unitex.shop.results") || "[]"); } catch {}
      const it = items.find(x => x?.url && "u" + hash(x.url) === m[1]);
      if (!it) return;
      page.querySelector(".unitex-reviews")?.remove();
      const box = document.createElement("section");
      box.className = "unitex-reviews";
      box.style.cssText = "margin:48px 0 32px;padding-top:24px;border-top:1px solid #e5e7eb";
      const site = esc(it.site || "the store");
      box.innerHTML = `<h3 style="font-size:1.4rem;font-weight:500;margin:0 0 12px">Reviews</h3><p style="color:#6b7280">Reading the reviews at ${site}…</p>`;
      page.appendChild(box);
      const slug = m[1];
      window.parent.unitexReviews(it.url).then(r => {
        if (shown !== slug || !box.isConnected) return;
        if (!r) { box.innerHTML = `<h3 style="font-size:1.4rem;font-weight:500;margin:0 0 12px">Reviews</h3><p style="color:#6b7280">${window.parent.helperVersion?.() ? `No reviews could be read from ${site}.` : "Reviews are read from each store with Unitex Helper."} <a href="${esc(it.url)}" target="_blank" rel="noopener" style="text-decoration:underline">See it at ${site} ↗</a></p>`; return; }
        box.innerHTML = `<h3 style="font-size:1.4rem;font-weight:500;margin:0 0 8px">Reviews</h3>` +
          (r.rating != null ? `<p style="display:flex;gap:10px;align-items:center;font-size:1.1rem;margin:0 0 18px">${stars(r.rating)}<b>${r.rating.toFixed(1)} out of 5</b>${r.count ? `<span style="color:#6b7280">${Number(r.count).toLocaleString()} ratings at ${site}</span>` : ""}</p>` : "") +
          r.reviews.map(v => `<article style="padding:14px 0;border-bottom:1px solid #f0f0f0"><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">${stars(v.stars)}<b>${esc(v.title)}</b></div>` +
            `<div style="color:#6b7280;font-size:.85rem;margin:4px 0">${esc([v.author, v.date].filter(Boolean).join(" · "))}</div><p style="margin:6px 0 0;line-height:1.55">${esc(v.body.length > 900 ? v.body.slice(0, 900) + "…" : v.body)}</p></article>`).join("") +
          `<p style="margin-top:14px"><a href="${esc(it.url)}" target="_blank" rel="noopener" style="text-decoration:underline">All reviews at ${site} ↗</a></p>`;
      });
    }, 500);
  }
  // Apps (Flathub's front end): an app's Install button opens it in its own store (Google Play, the App Store,
  // Steam…), from the card Unitex listed it with (src/unitex/answers.ts keeps them in this tab).
  if (app === "appstore") addEventListener("click", e => {
    const a = e.target.closest?.('a[href*="/install"]');
    const m = a?.getAttribute("href").match(/\/apps\/([^/]+)\/install\/?$/);
    if (!m) return;
    let card; try { card = JSON.parse(sessionStorage.getItem("unitex.appstore.apps") || "{}")[decodeURIComponent(m[1])]; } catch {}
    if (!card?.url) return;
    e.preventDefault(); e.stopPropagation();
    window.open(card.url, "_blank", "noopener");
  }, true);
  // One page, not a page in a page: the shop and the games site take Unitex's background (light theme; in the
  // dark theme they keep their own, since their text is dark).
  if ((app === "shop" || app === "arcade" || app === "appstore") && window.top !== window) {
    try {
      const bg = getComputedStyle(window.parent.document.body).backgroundColor, m = bg.match(/\d+/g)?.map(Number);
      if (m && (0.299 * m[0] + 0.587 * m[1] + 0.114 * m[2]) > 160)
        document.documentElement.appendChild(Object.assign(document.createElement("style"), { textContent: `html,body{background:${bg}!important}` }));
    } catch {}
  }
  // Videos (Materialious, Beer CSS) in Unitex's colours and font, so it reads as Unitex's own page.
  if (app === "youtube" && window.top !== window) {
    try {
      const cs = getComputedStyle(window.parent.document.documentElement), v = n => cs.getPropertyValue(n).trim();
      const map = { "--primary": "--accent", "--on-primary": "--accent-fg", "--primary-container": "--accent-soft", "--on-primary-container": "--fg", "--secondary-container": "--accent-soft",
        "--on-secondary-container": "--fg", "--background": "--bg", "--on-background": "--fg", "--surface": "--bg", "--on-surface": "--fg", "--surface-variant": "--card-2",
        "--on-surface-variant": "--muted", "--outline": "--border", "--outline-variant": "--border", "--surface-container-lowest": "--card", "--surface-container-low": "--bg",
        "--surface-container": "--card-2", "--surface-container-high": "--card-2", "--surface-container-highest": "--card-2" };
      const vars = Object.entries(map).map(([k, u]) => v(u) && `${k}:${v(u)}!important`).filter(Boolean).join(";");
      const font = getComputedStyle(window.parent.document.body).fontFamily;
      document.documentElement.appendChild(Object.assign(document.createElement("style"), { textContent:
        `:root,body,body.light,body.dark{${vars}}html,body{background:${v("--bg")}!important}body,body *:not(i):not(.material-symbols-outlined){font-family:${font}!important}` }));
    } catch {}
  }
  // Settings › Videos opens Materialious's own settings dialog (youtube/#unitex-settings).
  if (app === "youtube" && location.hash === "#unitex-settings") {
    const t = setInterval(() => {
      const d = document.querySelector("#dialog-settings");
      if (!d || typeof window.ui !== "function") return;
      clearInterval(t);
      if (!d.open) window.ui("#dialog-settings");
    }, 300);
    setTimeout(() => clearInterval(t), 20000);
  }
  if (app === "youtube" && ready()) {
    window.materialiousCompanionFetch = viaHelper(["youtube.com", "youtube-nocookie.com", "youtubei.googleapis.com", "googlevideo.com"]);
    // Materialious's own "backendInUse" setting, chosen before it starts so it skips its Invidious setup page.
    try { if (localStorage.getItem("backendInUse") == null) localStorage.setItem("backendInUse", JSON.stringify("yt")); } catch {}
  }

  // Without the helper the front end can't reach its server: say so once, at the top.
  // (The shop needs no helper of its own: Unitex's page reads the stores before opening it.)
  if (!ready() && app !== "shop" && app !== "arcade" && app !== "appstore") addEventListener("DOMContentLoaded", () => {
    const bar = document.createElement("div");
    bar.style.cssText = "position:fixed;left:0;right:0;bottom:0;z-index:99999;padding:10px 14px;background:#fff3cd;color:#222;font:14px system-ui;text-align:center";
    bar.innerHTML = helper()
      ? `This part of Unitex needs Unitex Helper ${NEED} (you have ${helper()}). <a href="/Unitex/install.html" target="_top">Update it</a>.`
      : `This part of Unitex needs Unitex Helper, the browser extension that acts as its server. <a href="/Unitex/install.html" target="_top">Install it</a>.`;
    document.body.append(bar);
  });
})();
