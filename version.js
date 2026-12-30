// The newest Unitex Helper version, and what changed. Bump this together with extension/manifest.json.
const HELPER_LATEST = "1.25.3";
const HELPER_CHANGES = {
  "1.25.3": "Games: reads Poki, Y8, Kongregate, Playgama and more.",
  "1.25.2": "Translate: Bing asks for fewer checks, and offline translation knows the language.",
  "1.25.1": "Works in Firefox and on Android again.",
  "1.25.0": "Updates itself from now on: Unitex saves the new version into the helper's folder and restarts it.",
  "1.24.0": "News about corruption and press freedom: Freedom of the Press Foundation, The Juice Media, The Shot, The Klaxon, Declassified Australia, OCCRP, ICIJ, Bellingcat and The Intercept.",
  "1.23.1": "Smaller: Lingva's bundled translation server is gone (Translate uses Google, Bing or your own LibreTranslate).",
  "1.23.0": "Translate: Bing Translator, and a LibreTranslate running on your own computer.",
  "1.22.1": "Fixes \"Cannot load extension with file or directory name _app\" when loading the helper in Chrome.",
  "1.22.0": "Carries Beatbump's own front end for the Music area.",
  "1.21.0": "Carries Lingva Translate's own server for the Translate area.",
  "1.20.0": "Carries Beatbump's own server (compiled to WebAssembly) for the Music area.",
  "1.19.0": "Acts as the server for the real front ends inside Unitex, starting with Materialious for Videos (YouTube).",
  "1.18.0": "Music (YouTube Music), Google Translate for the Translate tab, and more stores for price tracking.",
  "1.17.0": "Reads DuckDuckGo's own results page and instant answers.",
  "1.16.0": "Reads Qwant, Stract, Alexandria, Wiby and Marginalia, which websites aren't allowed to read themselves.",
  "1.15.0": "Microsoft Rewards: Bing's page now comes to the front for a few seconds (Bing only counts a search it can see), then you're back on Unitex.",
  "1.14.0": "Microsoft Rewards (switch it on in ⚙ Settings): each search you make also opens on bing.com in a background tab for a few seconds, so Bing counts it as your search.",
  "1.13.0": "Reads Bing without your Microsoft account (unless you switch it on in ⚙ Settings), so Unitex no longer uses up your Microsoft Rewards searches.",
  "1.12.0": "Shows eBay and Amazon pictures that your browser's tracking protection blocks, takes SearXNG out, and reads Bing Maps' places (ratings, hours, phone) for Maps and Apple Books' charts for the new book shop.",
  "1.11.0": "Each area now opens on a front page with live items: Apple's top app charts and Steam's top sellers on Apps, and products, jobs and homes on the others.",
  "1.10.2": "SEEK jobs load again: SEEK moved to au.seek.com and nz.seek.com.",
  "1.10.1": "Fixes news from Yle, TechRadar, Yahoo Tech, Tom's Hardware, The Register, Live Science, ESPNcricinfo and IGN, whose feeds moved.",
  "1.10.0": "Adds the new Apps area: reads Google Play, Steam, F-Droid, Flathub and the Microsoft Store, so apps and games show with their platforms, prices and licences.",
  "1.9.0": "Google News stories link straight to the article on the news website, instead of going through news.google.com.",
  "1.8.0": "More news: Teslarati, Electrek, CleanTechnica, InsideEVs, Rest of World, Global Voices, Democracy Now!, Wikinews, Tildes, and Lemmy and Mastodon community feeds.",
  "1.7.0": "Reads houses, cars, events, recipes and films straight from the companies: Homely, rent.com.au, view.com.au, Allhomes, Zoopla, Zillow, Trade Me, carsales, Autotrader, Drive, Gumtree, Cars.com, Eventbrite, Ticketmaster, Moshtix, Meetup, taste.com.au, Allrecipes, BBC Good Food, RecipeTin Eats and IMDb.",
  "1.6.0": "Reads jobs straight from SEEK, LinkedIn, Indeed and Jora, and Yahoo News search.",
  "1.5.0": "Reads the news live: Google News, Bing News, Yahoo News and over 100 news websites' own feeds, fresh every time you open Unitex.",
  "1.4.0": "Adds more stores for Shopping: Walmart, Best Buy, Target, Kogan, Big W, Kmart, JB Hi-Fi, Officeworks, The Good Guys, Harvey Norman, Argos, Currys, John Lewis, PB Tech, Noel Leeming, Gumtree, Trade Me, Kijiji and more.",
  "1.3.0": "Adds Amazon and eBay for the new Shopping area, Yandex Images, and SearXNG's image and video pages.",
  "1.2.0": "Drops Ecosia, Yahoo and DuckDuckGo web results (they repeat Bing's and Google's), so searches are faster with fewer duplicates.",
  "1.1.0": "Adds SearXNG and fixes Firefox.",
};

const helperInstalled = () => document.documentElement.dataset.unitexHelper || "";
const versionLess = (a, b) => {
  const x = a.split(".").map(Number), y = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) < (y[i] || 0);
  return false;
};
const helperOutdated = () => !!helperInstalled() && versionLess(helperInstalled(), HELPER_LATEST);

// What's new between the installed version and the latest.
const helperWhatsNew = () => Object.entries(HELPER_CHANGES).filter(([v]) => versionLess(helperInstalled(), v)).map(([v, t]) => `${v}: ${t}`);

// ---------- the helper updating itself ----------
// Chrome only updates extensions from its store by itself, but it lets a website save files into a folder you picked.
// install.html saved the helper into one and remembers it, so Unitex writes the new version there and tells the helper
// to start again from it. Chrome drops the permission when Unitex is closed, until "Allow on every visit" is picked
// once, which it only offers after a click (helperUpdateBanner). Firefox updates its signed helper itself.
const HELPER_SELF_UPDATES = "1.25.0"; // the first helper that can start itself again
const inApp = () => !!document.documentElement.dataset.unitexApp || location.origin === "http://localhost:8766";
const isFirefox = /firefox/i.test(navigator.userAgent), isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const helperFolder = {
  db: () => new Promise((ok, no) => { const r = indexedDB.open("unitex-helper", 1); r.onupgradeneeded = () => r.result.createObjectStore("folder"); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }),
  async get() { try { const db = await this.db(); return await new Promise(ok => { const r = db.transaction("folder").objectStore("folder").get("dir"); r.onsuccess = () => ok(r.result || null); r.onerror = () => ok(null); }); } catch { return null; } },
  async set(dir) { const db = await this.db(); await new Promise((ok, no) => { const t = db.transaction("folder", "readwrite"); t.objectStore("folder").put(dir, "dir"); t.oncomplete = ok; t.onerror = () => no(t.error); }); },
};
// Saves the newest helper into dir: only the files that changed, and manifest.json last. say(text) shows progress.
async function saveHelper(dir, say = () => {}) {
  const grab = async p => { const r = await fetch("extension/" + p.split("/").map(encodeURIComponent).join("/"), { cache: "no-store" }); if (!r.ok) throw new Error(`${p}: HTTP ${r.status}`); return r.blob(); };
  const files = JSON.parse(await (await grab("files.json")).text());
  let had = {}; try { had = JSON.parse(await (await (await dir.getFileHandle("files.json")).getFile()).text()); } catch {}
  const write = async (path, blob) => {
    const parts = path.split("/"), name = parts.pop();
    let d = dir; for (const x of parts) d = await d.getDirectoryHandle(x, { create: true });
    const w = await (await d.getFileHandle(name, { create: true })).createWritable(); await w.write(blob); await w.close();
  };
  const todo = Object.keys(files).filter(p => files[p] !== had[p]).sort((a, b) => (a === "manifest.json") - (b === "manifest.json"));
  let n = 0;
  for (const p of todo) { say(`Saving ${++n} of ${todo.length}: ${p}`); await write(p, await grab(p)); }
  await write("files.json", new Blob([JSON.stringify(files)]));
}
// The folder the helper runs from, picked by you: the folder itself, or the one it's in.
async function pickHelperFolder() {
  const root = await showDirectoryPicker({ id: "unitex-helper", mode: "readwrite", startIn: "documents" });
  let other = "";
  for (const get of [() => root, () => root.getDirectoryHandle("unitex-helper")]) try {
    const dir = await get(), m = JSON.parse(await (await (await dir.getFileHandle("manifest.json")).getFile()).text());
    if (!/Unitex Helper/.test(m.name)) continue;
    if (m.version === helperInstalled() || m.version === HELPER_LATEST) { await helperFolder.set(dir); return dir; }
    other = m.version;
  } catch {}
  throw new Error(other ? `That folder holds helper ${other}, but your browser runs ${helperInstalled()} from another folder.` : "That isn't the helper's folder.");
}
// Updates the installed helper. ask: a click is behind it, so Chrome may ask for the folder or the permission.
// Returns "" when it worked (the page starts again), "folder" or "allow" for what it needs from you, "no" if it can't.
const helperRestart = "unitex.helperRestart"; // {to, n}: the helper is starting again as version "to"; n page loads so far
const restarting = () => { try { return JSON.parse(sessionStorage.getItem(helperRestart)); } catch { return null; } };
async function updateHelper(ask, say) {
  if (versionLess(helperInstalled(), HELPER_SELF_UPDATES) || !window.showDirectoryPicker) return "no";
  let dir = await helperFolder.get();
  // It was updated and started again, and still runs the old one: the remembered folder isn't the one it runs from.
  if (dir && restarting()?.to === HELPER_LATEST) { sessionStorage.removeItem(helperRestart); await helperFolder.set(null); dir = null; }
  if (!dir) { if (!ask) return "folder"; dir = await pickHelperFolder(); }
  let ok = await dir.queryPermission({ mode: "readwrite" });
  if (ok === "prompt" && ask) ok = await dir.requestPermission({ mode: "readwrite" });
  if (ok !== "granted") return "allow";
  let v; try { v = JSON.parse(await (await (await dir.getFileHandle("manifest.json")).getFile()).text()).version; }
  catch { await helperFolder.set(null); return "folder"; } // moved or deleted
  if (v !== HELPER_LATEST) await saveHelper(dir, say);
  sessionStorage.setItem(helperRestart, JSON.stringify({ to: HELPER_LATEST, n: 0 }));
  window.postMessage({ type: "unitex-helper-fetch", id: "reload", reload: true }, location.origin);
  await new Promise(r => setTimeout(r, 1500));
  location.reload();
  return "";
}
// After that restart: the new helper can take a moment to be back, so the page looks again a few times.
if (restarting()) {
  const r = restarting();
  if (helperInstalled() && !helperOutdated()) sessionStorage.removeItem(helperRestart);
  else if (r.n < 4) { sessionStorage.setItem(helperRestart, JSON.stringify({ ...r, n: r.n + 1 })); setTimeout(() => location.reload(), 1200); }
  else if (!helperInstalled()) sessionStorage.removeItem(helperRestart);
}
const helperComingBack = () => (restarting()?.n || 9) <= 4;
// By itself, when Chrome lets it. What it needs from you otherwise ("folder", "allow", "no").
const helperNeeds = helperOutdated() && !inApp() && window.top === window && !helperComingBack() ? updateHelper(false).catch(() => "no") : Promise.resolve(helperComingBack() ? "" : "no");

// One small line, only when the update needs you. Closing it hides it until the next helper version.
const helperUpdateKey = "unitex.helperUpdate.dismissed";
const helperUpdateDismissed = () => { if (isFirefox && !inApp() && !versionLess(helperInstalled(), HELPER_SELF_UPDATES)) return true; try { return localStorage.getItem(helperUpdateKey) === HELPER_LATEST; } catch { return false; } };
function helperUpdateBanner() {
  const box = document.createElement("section");
  box.className = "notice slim update";
  box.setAttribute("role", "status");
  const t = document.createElement("span");
  const a = document.createElement("a");
  a.href = inApp() ? "install.html#app" : "install.html#extension";
  a.textContent = "Update";
  const show = need => {
    a.textContent = need === "folder" ? "Choose the folder" : "Update";
    t.textContent = inApp() ? "A new version of the Unitex app is ready."
      : need === "allow" ? `Unitex Helper ${HELPER_LATEST}: press Update and pick "Allow on every visit". After that it updates by itself.`
      : need === "folder" ? `Unitex Helper ${HELPER_LATEST}: show Unitex the helper's folder once, so it can update by itself (your extensions page › Unitex Helper › Details › "Loaded from" says where it is).`
      : `Unitex Helper ${HELPER_LATEST} is ready (you have ${helperInstalled()}).`;
  };
  show("no");
  if (!inApp()) {
    box.hidden = true;
    let need = "no";
    helperNeeds.then(n => { need = n; if (n) { show(n); box.hidden = false; } });
    a.onclick = e => {
      if (need === "no") return; // the install page
      e.preventDefault(); a.textContent = "Updating…";
      updateHelper(true, m => { t.textContent = m; }).then(n => { if (n) { need = n; show(n); } }, err => {
        if (err.name === "AbortError") return show(need); // the folder window was closed
        if (/helper/.test(err.message)) { need = "folder"; show(need); t.textContent = `${err.message} ${t.textContent}`; } // the wrong folder
        else { show(need); a.textContent = "Try again"; t.textContent = `Couldn't save Unitex Helper ${HELPER_LATEST} (${err.message || err}).`; }
      });
    };
  }
  a.title = helperWhatsNew().join(" ");
  const x = document.createElement("button");
  x.type = "button";
  x.className = "notice-x";
  x.setAttribute("aria-label", "Dismiss until the next update");
  x.title = "Dismiss";
  x.textContent = "✕";
  x.onclick = () => { try { localStorage.setItem(helperUpdateKey, HELPER_LATEST); } catch {} box.hidden = true; };
  box.append(t, a, x);
  return box;
}

// ---------- the full-screen choice ----------
// Without the app or the extension (or with one too old to update itself), Unitex opens on this: install the app,
// install the extension, or go on without. "Continue anyway" is remembered for a day. Not on iPhone and iPad, where
// neither can be installed.
function setupScreen(kind) {
  if (document.getElementById("setup")) return;
  const mk = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids.filter(Boolean)); return n; };
  const big = (icon, title, text, href, onclick) => mk("a", { className: "setup-big", href, ...(onclick ? { onclick } : {}) }, mk("span", { className: "setup-icon", ariaHidden: "true", textContent: icon }), mk("b", { textContent: title }), mk("span", { textContent: text }));
  const android = /android/i.test(navigator.userAgent);
  const T = {
    none: ["Set up Unitex", "Browsers don't let a website read Google, shops or news by itself. Pick one of these and Unitex can."],
    old: ["Update Unitex Helper", `You have ${helperInstalled()}, which can't update itself. Do this once more and it will from then on.`],
    app: ["Open the Unitex app", "Unitex uses the app on this device, and it isn't running right now."],
  }[kind];
  const wait = () => { const t = setInterval(async () => { if (await window.unitexApp.find()) { clearInterval(t); location.reload(); } }, 2500); };
  const box = mk("section", { id: "setup", tabIndex: -1, role: "dialog", ariaModal: "true", ariaLabel: T[0] },
    mk("div", { className: "setup-in" },
      mk("span", { className: "logo", ariaHidden: "true", textContent: "U" }), mk("h1", { textContent: T[0] }), mk("p", { textContent: T[1] }),
      mk("div", { className: "setup-row" },
        kind === "app" ? big("▶", "Open the app", "This page carries on once it's running.", "unitex://open", wait) : big("⬇", "Install the app", "Windows, Mac, Linux and Android. Unitex in its own window, and in your browser.", "install.html#app"),
        big("🧩", kind === "old" ? "Update the extension" : "Install the extension", android ? "For Firefox on Android." : "Chrome, Edge, Brave, Opera, Vivaldi and Firefox.", "install.html#extension", kind === "app" ? () => window.unitexApp.forget() : null)),
      mk("button", { type: "button", className: "setup-skip", textContent: "Continue anyway", onclick() {
        if (kind === "app") { try { sessionStorage.setItem("unitex.app.skip", "1"); } catch {} location.reload(); return; }
        try { localStorage.setItem("unitex.setup.later", String(Date.now())); } catch {}
        box.remove(); document.documentElement.classList.remove("setup-on");
      } })));
  document.documentElement.classList.add("setup-on");
  document.body.append(box);
  box.focus({ preventScroll: true });
}
if (document.documentElement.hasAttribute("data-setup") && window.top === window && !isIOS) {
  addEventListener("unitex-app-missing", () => setupScreen("app"));
  if (window.unitexApp?.running === false) setupScreen("app");
  let later = 0; try { later = +localStorage.getItem("unitex.setup.later") || 0; } catch {}
  const kind = !helperInstalled() ? "none" : versionLess(helperInstalled(), HELPER_SELF_UPDATES) && !inApp() ? "old" : "";
  if (kind && !helperComingBack() && Date.now() - later > 86400000) {
    // Just sent here by the app: it's being looked for, so wait for the answer first.
    if (kind === "none" && window.unitexApp?.ready) window.unitexApp.ready.then(i => { if (!i) setupScreen("none"); });
    else setupScreen(kind);
  }
}
