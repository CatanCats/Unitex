// Unitex bridge for the front ends copied into Unitex (projects/, built into youtube/, music/, …).
// Those projects expect a server of their own. In Unitex, your browser plus Unitex Helper is that server:
// this file gives each front end the helper's general request (any method, headers and a binary body), and
// plugs it into the hook each project already has for this (Materialious: window.materialiousCompanionFetch).
// Loaded first in each front end's index.html by scripts/build-projects.sh; the projects' code is unchanged.
(() => {
  "use strict";
  const NEED = "1.19.0";
  // Unitex is using its app as the helper (applink.js): this front end too.
  try { if (window.top !== window) window.top.unitexApp?.link(window); } catch {}
  const helper = () => document.documentElement.dataset.unitexHelper || "";
  const older = (a, b) => { const x = a.split(".").map(Number), y = b.split(".").map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) < (y[i] || 0); return false; };
  const ready = () => !!helper() && !older(helper(), NEED);
  const originalFetch = window.fetch.bind(window);

  // The browser kept this page from before an update, and the files it asks for are gone: a blank page. Gets the new page.
  const outdated = () => {
    const k = "unitex.fresh." + location.pathname; let last = Date.now(); // (without storage: never, rather than again and again)
    try { last = +sessionStorage.getItem(k) || 0; sessionStorage.setItem(k, Date.now()); } catch {}
    if (Date.now() - last > 60000) originalFetch(location.href.split("#")[0], { cache: "reload" }).then(r => { if (r.ok) location.reload(); }).catch(() => {});
  };
  addEventListener("error", e => { const u = e.target?.src || e.target?.href; if (/^(SCRIPT|LINK)$/.test(e.target?.tagName) && String(u).startsWith(location.origin + "/Unitex/") && !/^(icon|manifest)$/.test(e.target.rel)) outdated(); }, true);
  addEventListener("unhandledrejection", e => { if (/dynamically imported module|Importing a module script failed/i.test(e.reason?.message)) outdated(); });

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
    document.documentElement.appendChild(Object.assign(document.createElement("style"), { textContent: "#top-content,#left-nav>header{display:none!important}#left-nav{background:transparent!important}" }));
  // Videos before a search is Materialious's home page, with Unitex's own row of area tiles ("View all" included) under
  // its big videos (the place its +page.svelte leaves for them), so it's all one page that scrolls together.
  // AI has them under its typing box, for as long as nothing has been asked in the chat.
  if ((app === "youtube" || app === "ai") && window.top !== window) setInterval(() => {
    let row = document.getElementById("unitex-tiles"), up;
    try { up = window.parent; if (app === "youtube" ? !up.document.body.classList.contains("video-start") : /[?&]q=/.test(location.search)) up = null; } catch { up = null; }
    const host = document.querySelector(app === "ai" ? "[data-chat-form-lifted]" : ".unitex-tiles-place");
    if (!up || !host) { row?.remove(); return; }
    if (row?.isConnected || !up.unitexAreaTiles) return;
    // Their look: the tiles' rules from Unitex's own style sheets, in the colours this page already has from Unitex.
    // (Each sheet is tried by itself: a font's sheet from another site can't be read.)
    if (!document.getElementById("unitex-tiles-css")) {
      const rules = [];
      for (const sheet of up.document.styleSheets) { try { for (const r of sheet.cssRules) if (/\.(area-|quick\b|tiles-|view-all)/.test(r.cssText)) rules.push(r.cssText); } catch {} }
      document.head.appendChild(Object.assign(document.createElement("style"), { id: "unitex-tiles-css", textContent: rules.join("\n") + (app === "ai"
        ? "#unitex-tiles{--fg:var(--fg-default);--muted:var(--fg-muted);--accent:var(--action-primary);pointer-events:auto;margin-top:12px}:not([data-chat-form-lifted])>#unitex-tiles,.opacity-0~#unitex-tiles{display:none}" +
          "#unitex-tiles.all{max-height:calc(50dvh - 130px);overflow-y:auto}@media (min-width:768px){#unitex-tiles{position:absolute;top:100%;left:0;right:0}#unitex-tiles.all{max-height:calc(50dvh - 74px)}}"
        : ".unitex-tiles-place{padding:0 1rem}#unitex-tiles{--fg:var(--on-surface);--muted:var(--on-surface-variant);--accent:var(--primary);margin-bottom:12px}#unitex-tiles :is(a,button,span){letter-spacing:normal}" +
        "#unitex-tiles .view-all{height:auto;min-width:0;margin:0;color:var(--primary);background:none;box-shadow:none}#unitex-tiles .view-all::after{content:none}") }));
    }
    document.body.classList.toggle("tiles-small", up.document.body.classList.contains("tiles-small"));
    row = up.unitexAreaTiles(); // (the elements themselves, moved into this page with their clicks)
    row.id = "unitex-tiles";
    if (app === "ai") host.append(row); else host.prepend(row);
    // The area you're in, in the middle of the row (scrollIntoView would move the whole page too).
    const on = row.querySelector(".on"), strip = on?.parentElement;
    if (on) strip.scrollLeft += on.getBoundingClientRect().left - strip.getBoundingClientRect().left - (strip.clientWidth - on.offsetWidth) / 2;
  }, 300);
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
  // Apps (Flathub's front end) inside Unitex: no Flathub header (logo, its own search, Publish/About/Log In);
  // Unitex's search bar above searches the apps. Its colours are Unitex's: Flathub's colour variables hold
  // OKLCH numbers ("L C H"), so Unitex's colours are turned into those.
  if (app === "appstore" && window.top !== window) {
    let css = "header.fixed{display:none!important}main.pt-\\[68px\\]{padding-top:0!important}";
    try {
      const cx = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
      const oklch = c => {
        cx.clearRect(0, 0, 1, 1); cx.fillStyle = "#000"; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1);
        const [r, g, b] = [...cx.getImageData(0, 0, 1, 1).data].slice(0, 3).map(v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
        const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
        const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
        const h = (Math.atan2(B, A) * 180 / Math.PI + 360) % 360;
        return `${(L * 100).toFixed(2)}% ${Math.hypot(A, B).toFixed(4)} ${h.toFixed(2)}`;
      };
      const ps = getComputedStyle(window.parent.document.body), v = n => ps.getPropertyValue(n).trim();
      const light = (() => { const m = ps.backgroundColor.match(/\d+(\.\d+)?/g)?.map(Number); return !m || (m[0] > 1 ? 0.299 * m[0] + 0.587 * m[1] + 0.114 * m[2] > 160 : m[0] > 0.6); })();
      const set = { "--flathub-celestial-blue": v("--accent"), "--flathub-celestial-blue-dark": v("--accent"), "--flathub-celestial-blue-light": v("--accent") };
      if (light) Object.assign(set, { "--flathub-lotion": v("--bg"), "--flathub-white": v("--card") });
      else Object.assign(set, { "--flathub-dark-gunmetal": v("--bg"), "--flathub-arsenic": v("--card") });
      css += ":root,.light,.dark{" + Object.entries(set).filter(([, c]) => c).map(([k, c]) => `${k}:${oklch(c)}!important`).join(";") + "}";
    } catch {}
    document.documentElement.appendChild(Object.assign(document.createElement("style"), { textContent: css }));
  }
  // Shop pictures that won't load (browsers' tracking protection blocks eBay's and Amazon's picture servers on other
  // sites; some sites refuse other sites' pages): one more try, as Unitex's own pages do (helper.js): the shops'
  // picture servers through Unitex Helper, anything else (or if that fails) through the public image relay.
  // The storefront adds "#?preset=…" to picture addresses, which is left off.
  if (app === "shop") addEventListener("error", e => {
    const img = e.target;
    if (!(img instanceof HTMLImageElement) || img.dataset.rescued || !/^https?:/.test(img.src)) return;
    let h = ""; try { h = new URL(img.src).hostname; } catch { return; }
    if (h === "wsrv.nl" || h === location.hostname) return;
    img.dataset.rescued = "1";
    const src = img.src.replace(/#.*$/, "");
    const relay = () => { img.src = `https://wsrv.nl/?url=${encodeURIComponent(src.replace(/^https?:\/\//, ""))}&w=600&we`; };
    let viaHelper = null; try { viaHelper = window.parent !== window && window.parent.helperImage; } catch {}
    if (typeof viaHelper === "function" && /(^|\.)(ebayimg\.com|media-amazon\.com|ssl-images-amazon\.com|walmartimages\.com|bbystatic\.com)$/.test(h)) viaHelper(src).then(d => { img.src = d; }, relay);
    else relay();
  }, true);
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
  // dark theme they take its colours).
  if ((app === "shop" || app === "arcade" || app === "appstore") && window.top !== window) {
    try {
      const bg = getComputedStyle(window.parent.document.body).backgroundColor, m = bg.match(/\d+/g)?.map(Number);
      if (m && (0.299 * m[0] + 0.587 * m[1] + 0.114 * m[2]) > 160)
        document.documentElement.appendChild(Object.assign(document.createElement("style"), { textContent: `html,body{background:${bg}!important}` }));
      // Games in the dark theme: its own colour settings, in Unitex's colours.
      else if (m && app === "arcade") {
        const cs = getComputedStyle(window.parent.document.documentElement), v = n => cs.getPropertyValue(n).trim();
        document.documentElement.appendChild(Object.assign(document.createElement("style"), { textContent:
          `:root{--bg:${bg}!important;--bg-card:${v("--card")}!important;--bg-elevated:${v("--card")}!important;--bg-hover:${v("--card-2")}!important;--text:${v("--fg")}!important;--text-dim:${v("--muted")}!important;--text-muted:${v("--muted")}!important;--border:${v("--border")}!important;--border-light:${v("--border")}!important;--accent-light:${v("--accent-soft")}!important}html,body{background:${bg}!important}.control-btn:not(.control-btn--share):not(.favorited){background:${v("--card")}!important;color:${v("--fg")}!important}` }));
      }
      // The shop in the dark theme too: its white panels and grey text in Unitex's dark colours.
      else if (m && app === "shop") {
        const cs = getComputedStyle(window.parent.document.documentElement), v = n => cs.getPropertyValue(n).trim();
        document.documentElement.appendChild(Object.assign(document.createElement("style"), { textContent:
          `html,body{background:${bg}!important;color:${v("--fg")}!important}.bg-white,.bg-gray-50,.bg-gray-100{background-color:${v("--card")}!important}` +
          `.text-gray-900,.text-gray-800,.text-gray-700,h1,h2,h3{color:${v("--fg")}!important}.text-gray-600,.text-gray-500,.text-gray-400{color:${v("--muted")}!important}` +
          `.border-gray-100,.border-gray-200,.border-gray-300,.divide-gray-200>*{border-color:${v("--border")}!important}` +
          `input,select,textarea{background:${v("--card")}!important;color:${v("--fg")}!important;border-color:${v("--border")}!important}` }));
      }
    } catch {}
  }
  // Sized to its whole page by Unitex (fitFrame), a front end has no scroll bar of its own: Unitex's page scrolls it.
  if ((app === "shop" || app === "appstore" || app === "arcade") && window.top !== window) {
    document.documentElement.appendChild(Object.assign(document.createElement("style"), { textContent: "html.unitex-fit{overflow-y:hidden!important}" }));
    const fitted = () => { try { document.documentElement.classList.toggle("unitex-fit", window.frameElement?.dataset.fit === "1"); } catch {} };
    fitted(); setInterval(fitted, 1000);
    // Opening another of its pages (a product, an app) starts at the top, which is now Unitex's page to scroll.
    const push = history.pushState, page = () => location.pathname.split(";")[0];
    history.pushState = function (...a) {
      const was = page(), out = push.apply(this, a);
      try { if (page() !== was && window.frameElement?.dataset.fit === "1") { const top = window.frameElement.getBoundingClientRect().top + parent.scrollY - 80; if (parent.scrollY > top) parent.scrollTo(0, Math.max(0, top)); } } catch {}
      return out;
    };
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
  // AI is llama.cpp's web UI: what it asks llama-server is answered here, by the AIs of Unitex's page around it
  // (window.unitexAi in ai.js). Nothing it asks its server leaves the browser from here.
  if (app === "ai") {
    let up = null; try { if (window.parent !== window) up = window.parent; } catch {}
    if (!up) { location.replace("/Unitex/search.html?tab=ai"); return; }
    const json = (d, status = 200) => new Response(JSON.stringify(d), { status, headers: { "Content-Type": "application/json" } });
    const fail = (message, code = 500) => json({ error: { code, message, type: "server_error" } }, code);
    // Unitex's page may still be loading its own scripts.
    const ai = async () => { for (let i = 0; i < 100 && !up.unitexAi; i++) await new Promise(r => setTimeout(r, 100)); if (!up.unitexAi) throw new Error("Unitex's AI didn't load. Reload the page."); return up.unitexAi; };
    const modalities = { vision: false, audio: false, video: false };
    const props = { role: "router", total_slots: 1, model_path: "", modalities, chat_template: "", bos_token: "", eos_token: "", build_info: "Unitex", cors_proxy_enabled: false,
      default_generation_settings: { id: 0, id_task: -1, n_ctx: 0, speculative: false, is_processing: false, params: {}, prompt: "", next_token: {} } };
    async function chat(body, signal) {
      const id = "chatcmpl-" + Math.random().toString(36).slice(2), a = await ai();
      const ask = (onText, onNote) => a.answer({ model: body.model, messages: body.messages || [], maxTokens: body.max_tokens, onText, onNote, signal });
      if (!body.stream) { const r = await ask(() => {}, () => {}); return json({ id, object: "chat.completion", model: r.model, choices: [{ index: 0, message: { role: "assistant", content: r.text }, finish_reason: "stop" }] }); }
      // The answer starts once there's something to show, so what goes wrong before that is a plain error, which the page shows.
      const enc = new TextEncoder(), body_ = new TransformStream(), out = body_.writable.getWriter();
      let sent = "", noted = "", begun; const started = new Promise(r => { begun = r; });
      const put = s => { out.write(enc.encode(s)).catch(() => {}); begun(); };
      const chunk = (delta, model = body.model, finish_reason = null) => put(`data: ${JSON.stringify({ id, object: "chat.completion.chunk", model, choices: [{ index: 0, delta, finish_reason }] })}\n\n`);
      const text = (t, model) => { if (t.length > sent.length && t.startsWith(sent)) { chunk({ content: t.slice(sent.length) }, model); sent = t; } };
      signal?.addEventListener("abort", () => out.abort(new DOMException("Aborted", "AbortError")).catch(() => {}));
      const done = ask(text, n => { if (n !== noted) { noted = n; chunk({ reasoning_content: n + "\n\n" }); } })
        .then(r => { let n = 0; while (n < sent.length && sent[n] === r.text[n]) n++; text(sent + r.text.slice(n), r.model); // (a website can still tidy what it wrote)
          chunk({}, r.model, "stop"); }, e => { if (!sent) { if (!noted) throw e; text(e.message); } chunk({}, body.model, "stop"); });
      await Promise.race([started, done]);
      done.then(() => { put("data: [DONE]\n\n"); out.close().catch(() => {}); }, () => {});
      return new Response(body_.readable, { headers: { "Content-Type": "text/event-stream" } });
    }
    // Loading and unloading the AIs on this computer, reported the way llama-server does (its /models/sse feed).
    const feeds = new Set(), loading = new Map(), utf8 = new TextEncoder();
    const tell = (model, event, data) => feeds.forEach(c => { try { c.enqueue(utf8.encode(`data: ${JSON.stringify({ model, event, data })}\n\n`)); } catch { feeds.delete(c); } });
    const status = (model, value, more) => tell(model, "status_change", { status: value, ...more });
    async function load(model) {
      if (loading.has(model)) return;
      const run = {}; loading.set(model, run);
      const at = value => loading.get(model) === run && status(model, "loading", { progress: { stages: ["text_model"], current: "text_model", value: value || 0 } });
      at(0);
      try {
        const a = await ai(); await a.load(model, at);
        if (loading.get(model) !== run) { if (!loading.has(model)) await a.unload(model); return; } // stopped meanwhile
        loading.delete(model); status(model, "loaded");
      } catch (e) {
        console.error(`${model}:`, e);
        if (loading.get(model) === run) { loading.delete(model); status(model, "failed"); }
      }
      tell(model, "models_reload"); // it's downloaded now, and another one may have made room for it
    }
    async function unload(model) {
      if (loading.delete(model)) { status(model, "unloaded", { exit_code: 1 }); return; }
      await (await ai()).unload(model); status(model, "unloaded");
    }
    async function server(path, req) {
      if (path === "props") return json(props);
      if (path === "v1/models" || (path === "models" && req.method === "GET")) return json({ object: "list", data: (await (await ai()).models()).map(m => ({ id: m.id, name: m.id, object: "model", owned_by: "unitex", created: 0, in_cache: true, path: "",
        tags: [m.cloud ? "cloud" : "", m.download ? "download:" + m.download : "", m.start ? "start" : ""].filter(Boolean), status: { value: loading.has(m.id) ? "loading" : m.loaded ? "loaded" : "unloaded" }, architecture: { input_modalities: ["text"] } })) });
      if (path === "v1/chat/completions") return chat(await req.json(), req.signal);
      if (path === "slots" || path === "tools" || path === "v1/streams/lookup") return json([]);
      if (path === "models/load") { const { model } = await req.json(); load(model); return json({ success: true }); }
      if (path === "models/unload") { const { model } = await req.json(); await unload(model); return json({ success: true }); }
      if (path === "v1/stream" && req.method === "DELETE") return json({ success: true });
      if (path === "models/sse") { let feed; return new Response(new ReadableStream({ start(c) { feeds.add(feed = c); }, cancel() { feeds.delete(feed); } }), { headers: { "Content-Type": "text/event-stream" } }); }
      if (path === "storage/settings") return json({ writable: false });
      return fail("Unitex doesn't have this.", 404);
    }
    const root = "/Unitex/ai/";
    window.fetch = (input, init) => {
      const u = new URL(input instanceof Request ? input.url : String(input), location.href), path = u.pathname.slice(root.length);
      if (u.origin !== location.origin || !u.pathname.startsWith(root) || !/^(props|slots|tokenize|tools|models|storage|cors-proxy|v1)(\/|$)/.test(path)) return originalFetch(input, init);
      return server(path.replace(/\/$/, ""), new Request(input instanceof Request ? input : u, init)).catch(e => { if (e.name === "AbortError") throw e; return fail(e.message); });
    };
    // Its "System" theme is Unitex's light or dark, also when that's switched while it's open.
    const isDark = () => { try { const m = getComputedStyle(up.document.body).backgroundColor.match(/[\d.]+/g).map(Number); return 0.299 * m[0] + 0.587 * m[1] + 0.114 * m[2] <= 160; } catch { return false; } };
    let dark = isDark();
    const media = window.matchMedia.bind(window), schemes = [];
    window.matchMedia = q => {
      const want = /prefers-color-scheme:\s*(dark|light)/.exec(q)?.[1];
      if (!want) return media(q);
      const list = new EventTarget();
      Object.defineProperties(list, { matches: { get: () => dark === (want === "dark") }, media: { value: q } });
      list.addListener = f => list.addEventListener("change", f); list.removeListener = f => list.removeEventListener("change", f);
      schemes.push(list);
      return list;
    };
    // … and its page, buttons and font are Unitex's.
    const look = document.documentElement.appendChild(document.createElement("style"));
    const paint = () => {
      const cs = getComputedStyle(up.document.documentElement), v = n => cs.getPropertyValue(n).trim();
      look.textContent = ":root,.dark{" + Object.entries({ "--surface-page": "--bg", "--surface-raised": "--card", "--fg-default": "--fg", "--fg-muted": "--muted", "--action-primary": "--accent", "--fg-on-action": "--accent-fg", "--unitex-accent-2": "--accent-2" })
        .map(([k, u]) => v(u) && `${k}:${v(u)}!important`).filter(Boolean).join(";") + `;--font-sans:${getComputedStyle(up.document.body).fontFamily}!important}`;
    };
    try {
      paint();
      new up.MutationObserver(() => setTimeout(() => { paint(); const now = isDark(); if (now !== dark) { dark = now; schemes.forEach(l => l.dispatchEvent(Object.assign(new Event("change"), { matches: l.matches, media: l.media }))); } }, 50))
        .observe(up.document.documentElement, { attributes: true, attributeFilter: ["data-theme", "style", "class"] });
    } catch {}
    // Which chat this question got, so refreshing Unitex opens it again instead of asking once more (FRONTENDS.ai in search.js).
    const asked = new URLSearchParams(location.search).get("q") || (() => { try { return JSON.parse(sessionStorage.getItem("unitex.ai.at") || "{}").q; } catch {} })();
    if (asked) setInterval(() => { if (/^#\/chat\//.test(location.hash)) sessionStorage.setItem("unitex.ai.at", JSON.stringify({ q: asked, at: location.hash })); }, 500);
    // The page here before this one (NextChat) left a service worker behind.
    navigator.serviceWorker?.getRegistrations().then(rs => rs.forEach(r => { if (new URL(r.scope).pathname.startsWith(root)) r.unregister(); })).catch(() => {});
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
    const youtube = viaHelper(["youtube.com", "youtube-nocookie.com", "youtubei.googleapis.com", "googlevideo.com"]);
    // The script for YouTube's playback token is on www.google.com, which the helper reads as a plain page.
    window.materialiousCompanionFetch = (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      if (!/^https:\/\/www\.google\.com\/js\//.test(url)) return youtube(input, init);
      return new Promise((resolve, reject) => {
        const id = "b" + (++seq) + Math.random().toString(36).slice(2), timer = setTimeout(() => { waiting.delete(id); reject(new TypeError("Unitex Helper didn't answer")); }, 20000);
        waiting.set(id, r => { clearTimeout(timer); r.error ? reject(new TypeError(`Unitex Helper: ${r.error}`)) : resolve(new Response(r.html, { status: r.status })); });
        window.postMessage({ type: "unitex-helper-fetch", id, url, anon: true }, location.origin);
      });
    };
    // Other helpers send another browser name than the token is made for: YouTube would stop the video after a minute.
    window.unitexNoToken = older(helper(), "1.25.5") || helper() === "1.25.6";
    // Ads inside videos are skipped automatically, also for who opened Videos before that was so (once: it can be changed in its settings).
    try {
      if (!localStorage.getItem("unitex.videos.skipads")) {
        localStorage.setItem("unitex.videos.skipads", "1");
        if (localStorage.getItem("sponsorBlockCategoriesv2") === "{}") localStorage.removeItem("sponsorBlockCategoriesv2");
      }
    } catch {}
    // Materialious's own "backendInUse" setting, chosen before it starts so it skips its Invidious setup page.
    try { if (localStorage.getItem("backendInUse") == null) localStorage.setItem("backendInUse", JSON.stringify("yt")); } catch {}
  }

  // Without the helper the front end can't reach its server: say so once, at the top.
  // (The shop needs no helper of its own: Unitex's page reads the stores before opening it.)
  if (!ready() && app !== "shop" && app !== "ai" && app !== "arcade" && app !== "appstore") addEventListener("DOMContentLoaded", () => {
    const bar = document.createElement("div");
    bar.style.cssText = "position:fixed;left:0;right:0;bottom:0;z-index:99999;padding:10px 14px;background:#fff3cd;color:#222;font:14px system-ui;text-align:center";
    bar.innerHTML = helper()
      ? `This part of Unitex needs Unitex Helper ${NEED} (you have ${helper()}). <a href="/Unitex/install.html" target="_top">Update it</a>.`
      : `This part of Unitex needs Unitex Helper, the browser extension that acts as its server. <a href="/Unitex/install.html" target="_top">Install it</a>.`;
    document.body.append(bar);
  });
  // The admin editor's notes and changes on every page: a front end opened by itself has it too (inside Unitex,
  // Unitex's own page picks into it).
  if (window.top === window && localStorage.getItem("unitex.admin") === "1") document.documentElement.appendChild(Object.assign(document.createElement("script"), { src: "/Unitex/admin.js?v=180" }));
})();
