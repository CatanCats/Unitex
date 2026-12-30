// The Unitex app for Windows, Mac and Linux: all of Unitex and Unitex Helper in one program, no website or extension
// needed. It opens Unitex in its own window, and can be the helper for Unitex in your normal browser too (server.js).
// The helper is extension/ itself, loaded into the app's Chromium. New versions of Unitex (site.zip) and of the app
// are fetched from the project's GitHub releases by themselves; without internet it keeps running what it has.
const { app, BrowserWindow, Menu, Tray, session, shell, dialog, net, nativeImage } = require("electron");
const fs = require("fs"), path = require("path"), crypto = require("crypto");
const { startServer, PORT } = require("./server");
const HOME = `http://localhost:${PORT}/Unitex/`, SITE = "https://catancats.github.io/Unitex/";
const RELEASES = "https://github.com/CatanCats/Unitex/releases";
const TEST = process.env.UNITEX_TEST === "1"; // no updates or tray
const bundled = path.join(app.isPackaged ? process.resourcesPath : __dirname, "site");
const read = f => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return null; } };

if (!app.requestSingleInstanceLock()) app.quit();
else {
  // Websites see plain Chrome: the pages are then the ones the helper knows how to read.
  app.userAgentFallback = app.userAgentFallback.replace(/ (unitex|Electron)[^ ]*\/[\d.]+/gi, "");
  let win = null, relay = null, tray = null, server = null, site = bundled, next = null, quitting = false;
  const sites = path.join(app.getPath("userData"), "sites");

  const newest = () => {
    let best = bundled, n = read(path.join(bundled, "site.json"))?.n || 0;
    let dirs = []; try { dirs = fs.readdirSync(sites); } catch {}
    for (const d of dirs) { const v = read(path.join(sites, d, "site.json"))?.n; if (v > n) { best = path.join(sites, d); n = v; } }
    for (const d of dirs) if (path.join(sites, d) !== best) fs.rm(path.join(sites, d), { recursive: true, force: true }, () => {});
    return best;
  };
  const siteN = () => read(path.join(site, "site.json"))?.n || 0;
  const helperV = () => read(path.join(site, "extension", "manifest.json"))?.version || "";

  const ours = u => u.startsWith(`http://localhost:${PORT}/`);
  const outside = u => { if (/^(https?|mailto):/.test(u)) shell.openExternal(u); };
  const prefs = { contextIsolation: true, sandbox: true, nodeIntegration: false };
  function guard(w) {
    w.webContents.setWindowOpenHandler(({ url }) => { if (ours(url)) return { action: "allow", overrideBrowserWindowOptions: { autoHideMenuBar: true, webPreferences: prefs } }; outside(url); return { action: "deny" }; });
    w.webContents.on("will-navigate", (e, url) => { if (!ours(url)) { e.preventDefault(); outside(url); } });
    w.webContents.on("did-create-window", guard);
  }
  function show() {
    if (win) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); return; }
    const b = read(path.join(app.getPath("userData"), "window.json")) || {};
    win = new BrowserWindow({ width: b.width || 1280, height: b.height || 860, minWidth: 360, minHeight: 480, title: "Unitex", autoHideMenuBar: true, icon: path.join(__dirname, "icon.png"), webPreferences: prefs });
    guard(win);
    win.loadURL(HOME);
    // Closing the window leaves the app running for your browser; Quit is in the tray icon's menu and the app menu.
    win.on("close", e => { try { fs.writeFileSync(path.join(app.getPath("userData"), "window.json"), JSON.stringify(win.getNormalBounds())); } catch {} if (!quitting && keep()) { e.preventDefault(); win.hide(); useNext(); } });
    win.on("closed", () => { win = null; });
  }
  // Another site's page in the app (its CAPTCHA or cookie question): the answer is remembered for the helper.
  function openSite(url) { const w = new BrowserWindow({ width: 1000, height: 760, autoHideMenuBar: true, webPreferences: prefs }); w.webContents.setWindowOpenHandler(({ url }) => { outside(url); return { action: "deny" }; }); w.loadURL(url); }

  // ChatGPT, Gemini and Copilot, asked on their own websites: extension/background.js's askAiSite, with a window for the tab.
  const AI_SITES = { chatgpt: "https://chatgpt.com/", gemini: "https://gemini.google.com/app", copilot: "https://copilot.microsoft.com/" }, aiWindows = new Map();
  async function askAiSite({ op, site: name, tab, q, turn }) {
    if (op === "open") {
      if (!Object.hasOwn(AI_SITES, name)) return { error: "not allowed" };
      const w = new BrowserWindow({ show: false, width: 1000, height: 760, autoHideMenuBar: true, webPreferences: { ...prefs, backgroundThrottling: false } }), id = w.id;
      aiWindows.set(id, w); w.on("closed", () => aiWindows.delete(id));
      w.webContents.setWindowOpenHandler(({ url }) => { outside(url); return { action: "deny" }; });
      w.loadURL(AI_SITES[name]).catch(() => {});
      return { tab: id };
    }
    const w = aiWindows.get(tab); if (!w) return { state: "closed" };
    if (op === "show") { w.show(); w.focus(); return {}; }
    if (op === "back") { w.hide(); return {}; }
    if (op === "close") { w.destroy(); return {}; }
    if (op !== "step" && op !== "stop") return { error: "not allowed" };
    if (op === "step" && !/^https?:/.test(w.webContents.getURL())) return { state: "waiting" }; // just opening
    if (!/^https:\/\/(chatgpt\.com|gemini\.google\.com|((www\.)?copilot|copilot\.microsoft)\.com)\//.test(w.webContents.getURL())) return { state: "check" };
    const code = fs.readFileSync(path.join(site, "extension", "ai-site.js"), "utf8") + `\n;globalThis.unitexAiSite[${JSON.stringify(op)}](${JSON.stringify(String(q || ""))}, ${Number(turn) || 0})`;
    return Promise.race([w.webContents.executeJavaScriptInIsolatedWorld(987, [{ code }]).catch(() => null), new Promise(r => setTimeout(r, 8000))]).then(r => r || { state: "waiting" });
  }

  const optFile = () => path.join(app.getPath("userData"), "options.json");
  const opts = () => ({ keep: true, login: false, ...read(optFile()) });
  const setOpt = o => { fs.writeFileSync(optFile(), JSON.stringify({ ...opts(), ...o })); menus(); };
  const keep = () => opts().keep && !!tray;
  function setLogin(on) {
    if (process.platform === "linux") {
      const f = path.join(app.getPath("home"), ".config/autostart/unitex.desktop");
      if (on) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, `[Desktop Entry]\nType=Application\nName=Unitex\nExec="${process.env.APPIMAGE || process.execPath}" --hidden\n`); } else fs.rmSync(f, { force: true });
    } else app.setLoginItemSettings({ openAtLogin: on, args: ["--hidden"] });
    setOpt({ login: on });
  }
  function menus() {
    const o = opts();
    const items = [
      { label: "Open Unitex", click: show },
      { label: "Use it in my browser", click: () => shell.openExternal(SITE + "?app=1") },
      { type: "separator" },
      { label: "Keep running for my browser when closed", type: "checkbox", checked: o.keep, click: i => setOpt({ keep: i.checked }) },
      { label: "Start when I sign in", type: "checkbox", checked: o.login, click: i => setLogin(i.checked) },
      { type: "separator" },
      { label: `Version ${app.getVersion()} · Unitex ${siteN()} · Helper ${helperV()}`, enabled: false },
      { label: "Quit Unitex", accelerator: "CmdOrCtrl+Q", click: () => { quitting = true; app.quit(); } },
    ];
    tray?.setContextMenu(Menu.buildFromTemplate(items));
    Menu.setApplicationMenu(Menu.buildFromTemplate([{ label: "Unitex", submenu: items }, { role: "editMenu" },
      { label: "View", submenu: [{ label: "Back", accelerator: "Alt+Left", click: () => win?.webContents.navigationHistory.goBack() }, { label: "Forward", accelerator: "Alt+Right", click: () => win?.webContents.navigationHistory.goForward() }, { role: "reload" }, { type: "separator" }, { role: "resetZoom" }, { role: "zoomIn" }, { role: "zoomOut" }, { role: "togglefullscreen" }] }]));
  }

  // The helper, and the page that lets your browser use it.
  async function startHelper() {
    const ses = session.defaultSession;
    for (const e of ses.extensions.getAllExtensions()) ses.extensions.removeExtension(e.id);
    await ses.extensions.loadExtension(path.join(site, "extension"));
    relay ??= new BrowserWindow({ show: false, webPreferences: { ...prefs, backgroundThrottling: false } });
    await relay.loadURL(`${HOME}app/relay.html?k=${server.key}`);
  }
  // The addresses YouTube and YouTube Music want on the helper's requests: the extension's own rules
  // (declarativeNetRequest) aren't supported by the app's Chromium.
  function helperHeaders() {
    const YTM_UA = "com.google.ios.youtubemusic/6.33 (iPhone16,2; U; CPU iOS 18_1_0 like Mac OS X;)";
    session.defaultSession.webRequest.onBeforeSendHeaders({ urls: ["https://*.youtube.com/*", "https://youtubei.googleapis.com/*", "https://*.googlevideo.com/*", "https://www.bing.com/ttranslatev3*"] }, (d, cb) => {
      const h = d.requestHeaders, from = h.Origin || h.origin || "";
      if (d.webContentsId && !from.startsWith("chrome-extension://")) return cb({});
      if (d.url.startsWith("https://www.bing.com/")) { delete h.origin; h.Origin = "https://www.bing.com"; h.Referer = "https://www.bing.com/translator"; return cb({ requestHeaders: h }); }
      const music = d.url.startsWith("https://music.youtube.com/"), o = music ? "https://music.youtube.com" : "https://www.youtube.com";
      delete h.origin; h.Origin = o; h.Referer = o + "/";
      if (d.url.startsWith("https://music.youtube.com/youtubei/v1/player")) h["User-Agent"] = YTM_UA;
      else if (!music) h["User-Agent"] = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36(KHTML, like Gecko)"; // see rule 11 in extension/background.js
      cb({ requestHeaders: h });
    });
  }

  // ---------- updates ----------
  const get = async u => { const r = await net.fetch(u, { cache: "no-store" }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r; };
  async function updateSite() {
    const want = await (await get(`${RELEASES}/download/site/site.json`)).json();
    if (!(want.n > Math.max(siteN(), read(path.join(next || site, "site.json"))?.n || 0)) || !/^[0-9a-f]{64}$/.test(want.sha256)) return;
    const zip = Buffer.from(await (await get(`${RELEASES}/download/site/site.zip`)).arrayBuffer());
    if (crypto.createHash("sha256").update(zip).digest("hex") !== want.sha256) return; // a new one is being put up right now
    const dir = path.join(sites, String(want.n)), tmp = dir + ".part";
    fs.rmSync(tmp, { recursive: true, force: true }); fs.mkdirSync(tmp, { recursive: true });
    new (require("adm-zip"))(zip).extractAllTo(tmp, true);
    fs.rmSync(dir, { recursive: true, force: true }); fs.renameSync(tmp, dir);
    next = dir;
    if (!win?.isVisible()) await useNext();
  }
  async function useNext() { if (!next) return; site = next; next = null; menus(); await startHelper(); win?.webContents.reload(); }
  async function updateApp() {
    if (!app.isPackaged) return;
    if (process.platform !== "darwin") { const { autoUpdater } = require("electron-updater"); autoUpdater.on("error", () => {}); await autoUpdater.checkForUpdatesAndNotify(); return; }
    // Apps without a paid Apple certificate can't replace themselves on a Mac: say so once per version.
    const v = (await (await get("https://api.github.com/repos/CatanCats/Unitex/releases/latest")).json()).tag_name?.replace(/^v/, "");
    const less = (a, b) => { a = a.split("."); b = b.split("."); for (let i = 0; i < 3; i++) if (+a[i] !== +b[i]) return +a[i] < +b[i]; return false; };
    if (!v || !less(app.getVersion(), v) || opts().told === v) return;
    setOpt({ told: v });
    if ((await dialog.showMessageBox({ message: `Unitex ${v} is ready`, detail: "Download it and drag it to Applications, over the old one.", buttons: ["Download", "Later"] })).response === 0) shell.openExternal(SITE + "install.html#app");
  }
  const updates = () => { updateSite().catch(() => {}); updateApp().catch(() => {}); };

  app.on("second-instance", show); app.on("activate", show); app.on("open-url", show);
  app.on("before-quit", () => { quitting = true; });
  app.on("window-all-closed", () => { if (!keep()) app.quit(); });
  app.whenReady().then(async () => {
    try { site = newest(); } catch {}
    app.setAsDefaultProtocolClient("unitex"); // the "Open the app" link on Unitex's pages
    try { server = await startServer({ root: () => site, open: openSite, ai: askAiSite, info: () => ({ app: app.getVersion(), helper: helperV(), site: siteN(), platform: process.platform }) }); }
    catch { dialog.showErrorBox("Unitex", `Another program is using port ${PORT} (an older "Unitex offline" window?). Close it and open Unitex again.`); quitting = true; return app.quit(); }
    session.defaultSession.setPermissionRequestHandler((wc, p, cb, d) => cb(ours(d.requestingUrl || wc.getURL()) && ["fullscreen", "geolocation", "clipboard-sanitized-write", "clipboard-read", "notifications", "media", "pointerLock"].includes(p)));
    helperHeaders();
    if (!TEST) try { tray = new Tray(nativeImage.createFromPath(path.join(__dirname, "icon.png")).resize({ width: 18, height: 18 })); tray.setToolTip("Unitex"); tray.on("click", show); } catch {}
    menus();
    await startHelper().catch(e => console.error("helper:", e));
    if (!process.argv.includes("--hidden")) show();
    if (!TEST) { setTimeout(updates, 5000); setInterval(updates, 6 * 3600e3); }
  });
}
