// The welcome: a few full-page slides on why Unitex, then setting up the app or the extension, each step by step.
// The reasons show once (until seen); the set-up slide shows alone, at most once a day, while neither is there.
// See it again any time with #intro on the address. install.html uses the downloads here too.
const REPO = "CatanCats/Unitex";
const OS = isIOS ? "ios" : /android/i.test(navigator.userAgent) ? "android" : /windows/i.test(navigator.userAgent) ? "windows" : /mac/i.test(navigator.userAgent) ? "mac" : "linux";
const APPS = [["windows", "Windows", "Unitex-Windows.exe"], ["mac", "Mac (Apple chip)", "Unitex-Mac-arm64.dmg"], ["mac", "Mac (Intel)", "Unitex-Mac-x64.dmg"], ["linux", "Linux", "Unitex-Linux-x86_64.AppImage"],
  ["linux", "Linux (ARM)", "Unitex-Linux-arm64.AppImage"], ["android", "Android", "Unitex-Android.apk"], ["android", "Android (older, 32-bit)", "Unitex-Android-32bit.apk"]];
const appUrl = f => `https://github.com/${REPO}/releases/latest/download/${f}`;
// The files in a release, or null when GitHub didn't say.
const releaseFiles = tag => fetch(`https://api.github.com/repos/${REPO}/releases/${tag}`).then(async r => r.status === 404 ? new Set() : r.ok ? new Set((await r.json()).assets.map(a => a.name)) : null).catch(() => null);
// Saves the helper as a normal folder. A website can't choose where by itself: the browser always asks.
// An empty folder (one just made in that window) or an older helper's is used itself; else a new folder in it.
async function downloadHelper(say) {
  const root = await showDirectoryPicker({ id: "unitex-helper", mode: "readwrite", startIn: "documents" });
  const own = await root.getFileHandle("manifest.json").then(async h => /Unitex Helper/.test(await (await h.getFile()).text()), () => false);
  let empty = true; for await (const _ of root.keys()) { empty = false; break; }
  const dir = own || empty ? root : await root.getDirectoryHandle("unitex-helper", { create: true });
  await saveHelper(dir, say); await helperFolder.set(dir);
  return { name: dir.name, inside: dir === root ? "" : root.name };
}

(() => {
  if (!document.documentElement.hasAttribute("data-setup") || window.top !== window || location.origin === "http://localhost:8766") return;
  const mk = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids.flat().filter(k => k != null && k !== false)); return n; };
  const html = (cls, s) => { const n = mk("div", { className: cls, innerHTML: s }); n.setAttribute("aria-hidden", "true"); return n; }; // fixed drawings only
  const p = s => mk("p", { innerHTML: s }); // fixed text only
  const get = (st, k) => { try { return st.getItem(k); } catch { return null; } }, put = (st, k, v) => { try { v == null ? st.removeItem(k) : st.setItem(k, v); } catch {} };
  const SEEN = "unitex.intro.seen", LATER = "unitex.setup.later", AT = "unitex.intro.at";
  const tooOld = () => !!helperInstalled() && !inApp() && versionLess(helperInstalled(), HELPER_SELF_UPDATES);
  const ready = () => !!helperInstalled() && !tooOld();

  // ---------- drawings ----------
  const ICONS = ["🛍️", "🏠", "💼", "🚗", "🎮", "📰", "🎵", "▶️", "🗺️", "📚", "✈️", "🍳"];
  const ART = {
    hello: `<div class="ia-orbit">${ICONS.map((x, i) => `<i style="--i:${i}"><b>${x}</b></i>`).join("")}<span class="ia-u">U</span></div>`,
    many: `<div class="ia-search">🔍 <span>running shoes</span></div><div class="ia-cards">${[["#4285f4", "Google"], ["#0f8b8d", "Bing"], ["#fb542b", "Brave"], ["#ff9900", "Amazon"], ["#e53238", "eBay"], ["#7c4dff", "Reddit"]]
      .map(([c, n], i) => `<div class="ia-card" style="--c:${c};--i:${i}"><b>${n}</b><u></u><u></u></div>`).join("")}</div>`,
    direct: `<svg viewBox="0 0 420 340" class="ia-net"><g stroke="currentColor" stroke-width="2" stroke-dasharray="6 7" fill="none">${[[70, 60], [210, 34], [350, 60], [40, 180], [380, 180], [100, 296], [320, 296]].map(([x, y]) => `<path d="M210 176 L${x} ${y}"/>`).join("")}</g>
      ${[[70, 60, "🔎"], [210, 34, "📰"], [350, 60, "🛍️"], [40, 180, "🎵"], [380, 180, "🎮"], [100, 296, "🏠"], [320, 296, "▶️"]].map(([x, y, e]) => `<circle cx="${x}" cy="${y}" r="29" class="ia-node"/><text x="${x}" y="${y + 9}" text-anchor="middle" font-size="25">${e}</text>`).join("")}
      <rect x="152" y="134" width="116" height="84" rx="20" class="ia-you"/><text x="210" y="170" text-anchor="middle" font-size="26">💻</text><text x="210" y="201" text-anchor="middle" font-size="14" font-weight="700" fill="#fff">You</text></svg>`,
    yours: `<div class="ia-list">${[["🙅", "No Unitex account"], ["📊", "No Unitex tracking or ads"], ["💾", "Settings stay in your browser"], ["🔓", "All the code is public"]].map(([e, t], i) => `<div style="--i:${i}"><span>${e}</span><b>${t}</b><em>✓</em></div>`).join("")}</div>`,
    ext: `<div class="ia-win"><div class="ia-bar"><s></s><s></s><s></s><span>chrome://extensions</span></div><div class="ia-dev">Developer mode <em></em></div><div class="ia-load">Load unpacked</div><div class="ia-folder">📁 unitex-helper</div></div>`,
    folder: `<div class="ia-one ia-float">📁</div>`, allow: `<div class="ia-ask"><b>Let this site edit files?</b><span>Allow this time</span><span class="on">Allow on every visit</span><span>Don't allow</span></div>`,
    app: `<div class="ia-win"><div class="ia-bar"><s></s><s></s><s></s><span>Unitex</span></div><div class="ia-app"><span class="ia-u">U</span></div></div>`, link: `<div class="ia-pair"><span class="ia-u">U</span><i></i><span class="ia-one">🌐</span></div>`, done: `<div class="ia-done">✓</div>`,
  };

  // ---------- slides ----------
  const WHY = ["hello", "many", "direct", "yours"];
  const APP_STEPS = { windows: ["Open the downloaded <b>Unitex-Windows.exe</b>.", "If Windows says it “protected your PC”, that's because the app has no paid certificate yet. <b>More info</b> › <b>Run anyway</b> opens it."],
    mac: ["Open the <b>.dmg</b> and drag Unitex to Applications.", "Open it. If macOS refuses the first time: <b>System Settings › Privacy &amp; Security › Open Anyway</b>."],
    linux: ["Right-click the download › Properties › <b>Allow running as a program</b>.", "Open it."],
    android: ["Open the downloaded <b>.apk</b>. Allow installs from your browser when Android asks, then go back.", "Choose <b>Install</b>."] };
  const steps = list => mk("ol", { className: "intro-steps" }, list.map(x => mk("li", { innerHTML: x })));
  const msg = () => mk("p", { className: "intro-msg", role: "status" });
  const btn = (text, onclick, cls = "intro-go") => mk("button", { type: "button", className: cls, textContent: text, onclick });
  let box, at, signed = null;

  const SLIDES = {
    hello: { art: "hello", h: "Welcome to Unitex", body: () => [p("One place for searching, shopping, news, homes, jobs, videos, music, games and more. Free, and nothing to sign up for.")] },
    many: { art: "many", h: "Many providers, all at once", body: () => [p("Search once and see Google, Bing, Brave and others side by side. Compare Amazon with eBay, or one job site with the next, without opening ten tabs."), p("If one site buries something, another may show it.")] },
    direct: { art: "direct", h: "Decentralised: no one in the middle", body: () => [p("Unitex has no search server of its own. With the app or extension, your device asks each site directly and puts the answers together itself."), p("So no single company decides what you see, and there's no Unitex server that could keep your searches. Each site still sees its own visits, like always.")] },
    yours: { art: "yours", h: "It's yours", body: () => [p("No account, no tracking and no ads from Unitex. Choose your sources, colours and layout, and it's remembered only in your browser.")] },
    setup: { art: null, h: () => tooOld() ? "Update Unitex Helper" : "Set up Unitex", wide: true, body: () => [
      p(tooOld() ? `You have ${helperInstalled()}, which can't update itself. Pick the extension to do this once more.` : "Browsers don't let a website read Google, shops or news by itself. Pick one of these and Unitex can."),
      mk("div", { className: "setup-row" },
        mk("button", { type: "button", className: "setup-big", onclick: () => go("app-get") }, mk("span", { className: "setup-icon", textContent: "⬇" }), mk("b", { textContent: "The app" }), mk("span", { textContent: "Windows, Mac, Linux and Android. Its own window, and it helps your browser too." })),
        mk("button", { type: "button", className: "setup-big", disabled: OS === "android" && !isFirefox, onclick: () => go("ext-get") }, mk("span", { className: "setup-icon", textContent: "🧩" }), mk("b", { textContent: "The extension" }), mk("span", { textContent: OS === "android" && !isFirefox ? "Not possible in this browser on Android. Use the app, or Firefox." : "Chrome, Edge, Brave, Opera, Vivaldi and Firefox. Unitex stays a website." }))),
      btn("Continue without", close, "setup-skip")] },

    // the app
    "app-get": { art: "app", back: "setup", next: "app-open", h: "Download the app", body: () => {
      const mine = APPS.find(a => a[0] === OS), others = mk("div", { className: "intro-dls" }), a = mk("a", { className: "intro-go", href: mine ? appUrl(mine[2]) : "install.html#app", textContent: mine ? `Download for ${mine[1]}` : "All downloads", onclick: () => setTimeout(() => go("app-open"), 1200) });
      const draw = have => others.replaceChildren(...APPS.filter(x => x !== mine && (!have || have.has(x[2]))).map(x => mk("a", { href: appUrl(x[2]), textContent: x[1] })));
      draw(null); releaseFiles("latest").then(have => { draw(have); if (mine && have && !have.has(mine[2])) { a.textContent = "Still being built. See all downloads"; a.href = "install.html#app"; a.onclick = null; } });
      return [p("Everything is inside: all of Unitex and its helper. It keeps its pages up to date by itself."), a, mk("details", { className: "intro-more" }, mk("summary", { textContent: "Another device" }), others)];
    } },
    "app-open": { art: "app", back: "app-get", next: "app-link", h: "Open it", body: () => [steps(APP_STEPS[OS] || APP_STEPS.windows), p("You can use Unitex there right away. To use it in this browser too, go on.")] },
    "app-link": { art: "link", back: "app-open", h: "Connect this browser", body: () => {
      const m = msg(), b = btn("Connect to the app", async () => {
        b.disabled = true; m.textContent = "Looking for the app… If your browser asks, choose Allow.";
        const i = await window.unitexApp.find(); b.disabled = false;
        if (i) { put(sessionStorage, AT, "done"); location.reload(); } else m.textContent = "The app didn't answer. Open it first, then try again.";
      });
      return [p("With the app open, Unitex here can use it instead of an extension."), b, m, btn("I'll only use the app's window", () => finish(), "setup-skip")];
    } },

    // the extension
    "ext-get": { art: "folder", back: "setup", next: "ext-load", h: "Download the extension", body: () => {
      const m = msg();
      if (isFirefox) {
        const a = mk("a", { className: "intro-go", href: `https://github.com/${REPO}/releases/download/firefox/unitex-helper.xpi`, textContent: "Add to Firefox", hidden: true, onclick: () => setTimeout(() => go("ext-load"), 1500) });
        const no = p("Firefox only keeps extensions that Mozilla has signed, and this one is still waiting for that. For now, <a href=\"#\">use the app</a>, or <a href=\"install.html#extension\">load it until Firefox restarts</a>."); no.querySelector("a").onclick = e => { e.preventDefault(); go("app-get"); };
        no.hidden = true; releaseFiles("tags/firefox").then(h => { signed = !!h?.has("unitex-helper.xpi"); a.hidden = !signed; no.hidden = signed; });
        return [p("Firefox checks the extension and keeps it up to date by itself."), a, no];
      }
      if (!window.showDirectoryPicker) return [p("This browser doesn't let websites save a folder, so it comes as a .zip."), mk("a", { className: "intro-go", href: "unitex-helper.zip", download: "", textContent: "Download (.zip)", onclick: () => setTimeout(() => go("ext-load"), 1200) }), p("When it's downloaded, right-click it › <b>Extract all</b>.")];
      const b = btn("Download the folder", async () => {
        b.disabled = true;
        try { const d = await downloadHelper(t => { m.textContent = t; }); put(sessionStorage, "unitex.intro.folder", d.name); go("ext-load"); }
        catch (e) { m.textContent = e.name === "AbortError" ? "Nothing was saved. Press the button to choose a place again." : `Couldn't save it (${e.message || e}). You can use the .zip below instead.`; }
        b.disabled = false;
      });
      return [p("It's saved as a normal folder, not a zip. Your browser asks where to put it:"), steps(["Press the button, and in the window make a <b>New folder</b> called <b>unitex-helper</b>.", "Open it, choose <b>Select Folder</b>, then <b>allow</b> Unitex to save there."]), b, m,
        mk("details", { className: "intro-more" }, mk("summary", { textContent: "It doesn't work?" }), p("Browsers refuse whole system places like Documents or Downloads: pick a folder <i>inside</i> them. Or <a href=\"unitex-helper.zip\" download>download the .zip</a> and extract it."))];
    } },
    "ext-load": { art: "ext", back: "ext-get", next: "ext-allow", h: "Add it to your browser", body: () => {
      if (isFirefox) return [p("Choose <b>Add</b> when Firefox asks, then press Next.")];
      const page = /Edg\//.test(navigator.userAgent) ? "edge://extensions" : "chrome://extensions", copy = btn("Copy", async () => { try { await navigator.clipboard.writeText(page); copy.textContent = "Copied"; } catch {} }, "intro-copy");
      const list = steps([`Open this in a new tab: <code>${page}</code> `, "Turn on <b>Developer mode</b>.", "Choose <b>Load unpacked</b>.", `Select the <b class="f"></b> folder you just saved.`]);
      list.querySelector(".f").textContent = get(sessionStorage, "unitex.intro.folder") || "unitex-helper"; list.firstChild.append(copy);
      const m = msg(); if (get(sessionStorage, "unitex.intro.tried")) m.textContent = "Not found yet. Check that it's in the list and switched on."; put(sessionStorage, "unitex.intro.tried", null);
      return [list, p("Then come back here: Unitex notices it by itself."), m];
    }, check: true },
    "ext-allow": { art: "allow", back: "ext-load", next: "done", h: "Let it update itself", body: () => {
      if (isFirefox) return [p("Firefox does this for you. Nothing to do here.")];
      const m = msg(), b = btn("Allow updates", async () => {
        try {
          const dir = await helperFolder.get() || await pickHelperFolder(), had = await dir.queryPermission({ mode: "readwrite" });
          const ok = had === "granted" ? had : await dir.requestPermission({ mode: "readwrite" });
          if (ok !== "granted") { m.textContent = "Not allowed. You can allow it later, when there's an update."; return; }
          m.textContent = had === "granted" ? "Allowed. If your browser asks once more at the next update, pick “Allow on every visit”." : "Done. New versions now install by themselves."; b.disabled = true; setTimeout(() => go("done"), 2200);
        } catch (e) { if (e.name !== "AbortError") m.textContent = e.message; }
      });
      if (!window.showDirectoryPicker) return [p("This browser doesn't let websites save into folders, so Unitex tells you when there's a new version. The app updates itself.")];
      return [p("Unitex saves new versions into that folder. If your browser asks, pick <b>Allow on every visit</b> and it won't ask again."), b, m];
    } },
    done: { art: "done", h: "You're all set", body: () => [p(ready() ? "Unitex can now read everything for you. Have a look around." : "Have a look around. You can set up the app or extension any time: Unitex asks again tomorrow."), btn("Start using Unitex", close)] },
  };

  // ---------- moving through it ----------
  let line = []; // the slides Next walks through before the set-up splits in two
  const nextOf = id => id in SLIDES && SLIDES[id].next || (line.includes(id) && line[line.indexOf(id) + 1]) || "", backOf = id => SLIDES[id].back || (line.indexOf(id) > 0 ? line[line.indexOf(id) - 1] : "");
  function close() { put(localStorage, SEEN, "1"); if (!ready()) put(localStorage, LATER, String(Date.now())); put(sessionStorage, AT, null); removeEventListener("keydown", keys); document.removeEventListener("visibilitychange", returned); box.remove(); box = null; document.documentElement.classList.remove("setup-on"); if (location.hash === "#intro") history.replaceState(null, "", location.pathname + location.search); }
  const finish = () => go("done");
  const look = () => { put(sessionStorage, "unitex.intro.tried", "1"); location.reload(); }; // an extension only reaches pages opened after it
  const returned = () => { if (!document.hidden && box && at === "ext-load") look(); };
  function forward() { if (SLIDES[at].check && !ready()) return look(); const n = nextOf(at); n ? go(n) : close(); }
  function keys(e) { if (/INPUT|TEXTAREA/.test(e.target.tagName)) return; if (e.key === "ArrowRight" && nextOf(at)) forward(); else if (e.key === "ArrowLeft" && backOf(at)) go(backOf(at)); else if (e.key === "Escape") skip(); }
  const skip = () => WHY.includes(at) && line.includes("setup") ? go("setup") : close();
  function go(id) {
    at = id; put(sessionStorage, AT, id); const s = SLIDES[id], n = nextOf(id), b = backOf(id), h = mk("h1", { textContent: typeof s.h === "function" ? s.h() : s.h, tabIndex: -1 });
    const branch = id.startsWith("app-") ? ["app-get", "app-open", "app-link"] : id.startsWith("ext-") ? ["ext-get", "ext-load", "ext-allow"] : line, k = branch.indexOf(id);
    box.replaceChildren(
      mk("header", { className: "intro-top" }, mk("span", { className: "intro-brand" }, mk("span", { className: "logo", textContent: "U", ariaHidden: "true" }), "Unitex"), id !== "setup" && id !== "done" && btn("Skip", skip, "intro-skip")),
      mk("div", { className: "intro-main" + (s.wide || !s.art ? " wide" : "") }, s.art && html("intro-art", ART[s.art]), mk("div", { className: "intro-text" }, branch !== line && mk("span", { className: "intro-kicker", textContent: `${id.startsWith("app-") ? "The app" : "The extension"} · step ${k + 1} of ${branch.length}` }), h, s.body())),
      mk("footer", { className: "intro-foot" }, btn("Back", () => go(b), "intro-back"),
        mk("div", { className: "intro-dots", ariaLabel: k < 0 ? "" : `${k + 1} of ${branch.length}` }, k < 0 ? [] : branch.map((_, i) => mk("i", { className: i === k ? "on" : "" }))), btn(SLIDES[id].check && !ready() ? "I've added it" : "Next", forward, "intro-next")));
    box.querySelector(".intro-back").style.visibility = b ? "" : "hidden"; box.querySelector(".intro-next").style.visibility = n ? "" : "hidden";
    box.scrollTop = 0; h.focus({ preventScroll: true });
  }
  function open(start) {
    line = [...WHY, ...(ready() || isIOS ? ["done"] : ["setup"])];
    if (start === "setup" || !WHY.includes(start)) line = line.includes(start) ? [start] : ["setup"];
    box = mk("section", { id: "intro", role: "dialog", ariaModal: "true", ariaLabel: "Welcome to Unitex" });
    document.documentElement.classList.add("setup-on"); document.body.append(box);
    addEventListener("keydown", keys); document.addEventListener("visibilitychange", returned);
    go(start);
  }
  function begin() {
    let was = get(sessionStorage, AT); if (!(was in SLIDES)) was = null;
    if (was === "ext-load" && ready()) was = "ext-allow";
    if (location.hash === "#intro") return open("hello");
    if (was) return open(was);
    if (!get(localStorage, SEEN)) return open("hello");
    if (!ready() && !isIOS && Date.now() - (+get(localStorage, LATER) || 0) > 86400000) open("setup");
  }
  if (helperComingBack()) return;                               // just updated: the page starts again in a moment
  if (window.unitexApp?.running === false) return;              // "Open the app" (setupScreen) is up instead
  if (!helperInstalled() && window.unitexApp?.ready) window.unitexApp.ready.then(i => { if (!i) begin(); }); // sent here by the app: it's being looked for
  else begin();
})();
