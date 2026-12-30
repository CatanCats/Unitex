// The welcome: a few full-page slides on why Unitex, then setting up the app or the extension, each step by step.
// The reasons show once (until seen); the set-up slide shows alone, at most once a day, while neither is there.
// Links to it: #intro, #setup, #app and #extension on the home page's address (install.html sends old links there).
const REPO = "CatanCats/Unitex";
const OS = isIOS ? "ios" : /CrOS/.test(navigator.userAgent) ? "chromeos" : /android/i.test(navigator.userAgent) ? "android" : /windows/i.test(navigator.userAgent) ? "windows" : /mac/i.test(navigator.userAgent) ? "mac" : "linux";
const APPS = [["windows", "Windows", "Unitex-Windows.exe"], ["mac", "Mac (Apple chip)", "Unitex-Mac-arm64.dmg"], ["mac", "Mac (Intel)", "Unitex-Mac-x64.dmg"], ["linux", "Linux", "Unitex-Linux-x86_64.AppImage"],
  ["linux", "Linux (ARM)", "Unitex-Linux-arm64.AppImage"], ["android", "Android", "Unitex-Android.apk"], ["android", "Android (older, 32-bit)", "Unitex-Android-32bit.apk"]];
const appUrl = f => `https://github.com/${REPO}/releases/latest/download/${f}`;
// The files in a release, or null when GitHub didn't say.
const releaseFiles = tag => fetch(`https://api.github.com/repos/${REPO}/releases/${tag}`).then(async r => r.status === 404 ? new Set() : r.ok ? new Set((await r.json()).assets.map(a => a.name)) : null).catch(() => null);
// Saves the helper as a normal folder. A website can't choose where by itself: the browser always asks.
// It opens in Music because Chrome refuses Documents, Downloads and Desktop as a whole ("contains system files"): there
// "Select Folder" is enough, and the helper gets a folder of its own in it. An older helper's own folder is used itself.
// Returns once a place is picked; saving goes on by itself ("saved").
async function downloadHelper() {
  const root = await showDirectoryPicker(HELPER_PLACE);
  const own = await root.getFileHandle("manifest.json").then(async h => /Unitex Helper/.test(await (await h.getFile()).text()), () => false);
  const dir = own || root.name === "unitex-helper" ? root : await root.getDirectoryHandle("unitex-helper", { create: true });
  return { name: dir.name, inside: dir === root ? "" : root.name, saved: saveHelper(dir).then(() => helperFolder.set(dir)) };
}

(() => {
  if (!document.documentElement.hasAttribute("data-setup") || window.top !== window) return;
  const LINKS = { "#intro": "hello", "#setup": "setup", "#app": "app-get", "#extension": "ext-get" };
  if (location.origin === "http://localhost:8766" && !LINKS[location.hash]) return; // the app itself: only when asked for
  const mk = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids.flat().filter(k => k != null && k !== false)); return n; };
  const html = (cls, s) => { const n = mk("div", { className: cls, innerHTML: s }); n.setAttribute("aria-hidden", "true"); return n; }; // fixed drawings only
  const p = s => mk("p", { innerHTML: s }); // fixed text only
  const get = (st, k) => { try { return st.getItem(k); } catch { return null; } }, put = (st, k, v) => { try { v == null ? st.removeItem(k) : st.setItem(k, v); } catch {} };
  const SEEN = "unitex.intro.seen", LATER = "unitex.setup.later", AT = "unitex.intro.at";
  const tooOld = () => !!helperInstalled() && !inApp() && versionLess(helperInstalled(), HELPER_SELF_UPDATES);
  const ready = () => !!helperInstalled() && !tooOld();
  const chromium = !!navigator.userAgentData || /Chrome\//.test(navigator.userAgent);
  // Firefox needs Mozilla's approval for extensions, which Unitex doesn't ask for; Safari has other ones; phones' browsers have none.
  const noExt = isFirefox || !chromium || OS === "android" || isIOS, noApp = OS === "chromeos" || isIOS;
  const brands = (navigator.userAgentData?.brands || []).map(b => b.brand).join();
  const [BROWSER, EXT_PAGE] = /Edg\//.test(navigator.userAgent) ? ["Edge", "edge://extensions"] : /OPR\//.test(navigator.userAgent) ? ["Opera", "opera://extensions"] : navigator.brave ? ["Brave", "brave://extensions"] : /Vivaldi/.test(brands + navigator.userAgent) ? ["Vivaldi", "vivaldi://extensions"] : ["Chrome", "chrome://extensions"];
  const PICK = { windows: "Press <b>Select Folder</b>", linux: "Press <b>Open</b>" }[OS] || "Press the <b>Open</b> or <b>Select</b> button";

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
  let box, at, from = "", line = [...WHY, "setup"], saving = null, failed = ""; // saving: the extension being saved, whatever slide is open

  // App or extension: one is already picked, so Next always leads on.
  const picked = () => noExt ? "app" : noApp ? "ext" : get(sessionStorage, "unitex.intro.pick") || (tooOld() ? "ext" : "app");
  const option = (id, icon, title, text, off) => mk("button", { type: "button", className: "setup-big" + (picked() === id ? " on" : ""), role: "radio", ariaChecked: String(picked() === id), disabled: off, onclick: () => { put(sessionStorage, "unitex.intro.pick", id); go(id + "-get"); } },
    mk("span", { className: "setup-icon", textContent: icon }), mk("b", { textContent: title }), mk("span", { textContent: text }));
  const SLIDES = {
    hello: { art: "hello", h: "Welcome to Unitex", body: () => [p("One place for searching, shopping, news, homes, jobs, videos, music, games and more. Free, and nothing to sign up for.")] },
    many: { art: "many", h: "Many providers, all at once", body: () => [p("Search once and see Google, Bing, Brave and others side by side. Compare Amazon with eBay, or one job site with the next, without opening ten tabs."), p("If one site buries something, another may show it.")] },
    direct: { art: "direct", h: "Decentralised: no one in the middle", body: () => [p("Unitex has no search server of its own. With the app or extension, your device asks each site directly and puts the answers together itself."), p("So no single company decides what you see, and there's no Unitex server that could keep your searches. Each site still sees its own visits, like always.")] },
    yours: { art: "yours", h: "It's yours", body: () => [p("No account, no tracking and no ads from Unitex. Choose your sources, colours and layout, and it's remembered only in your browser.")] },
    setup: { art: null, h: () => tooOld() ? "Update Unitex Helper" : isIOS ? "On iPhone and iPad" : "Set up Unitex", wide: true, body: () => isIOS
      ? [p("Apple doesn't let a website install an app or this extension here. Unitex works without one, with fewer sources."), btn("Start using Unitex", close)]
      : [p(tooOld() ? `You have ${helperInstalled()}, which can't update itself. Do this once more and it will.` : "Browsers don't let a website read Google, shops or news by itself. Pick one of these and Unitex can."),
        mk("div", { className: "setup-row", role: "radiogroup", ariaLabel: "App or extension" },
          option("app", "⬇", "The app", noApp ? "Not for Chromebooks. Use the extension." : "Windows, Mac, Linux and Android. Its own window, and it helps your browser too.", noApp),
          option("ext", "🧩", "The extension", !noExt ? `For ${BROWSER} and browsers like it. Unitex stays a website.` : isFirefox ? "Not for Firefox: it only keeps extensions Mozilla has approved. Use the app." : OS === "android" ? "Phone browsers can't have it. Use the app." : "Not for this browser. Use the app, or Chrome, Edge, Brave, Opera or Vivaldi.", noExt)),
        mk("details", { className: "intro-more" }, mk("summary", { textContent: "What do they do, exactly?" }), p(`They load each engine's or store's page on your device, with your cookies, and Unitex picks out the results. Only Unitex can use them, and only for a fixed list of sites. All of it is <a href="https://github.com/${REPO}" target="_blank" rel="noopener">public code</a>.`)),
        btn("Continue without", close, "setup-skip")] },

    // this browser uses the app, and it's closed
    closed: { art: "app", h: "Open the Unitex app", body: () => [p("Unitex uses the app on this device, and it isn't running right now. This page carries on once it is."),
      mk("a", { className: "intro-go", href: "unitex://open", textContent: "Open the app", onclick: () => { const t = setInterval(async () => { if (await window.unitexApp.find()) { clearInterval(t); location.reload(); } }, 2500); } }),
      !noExt && btn("Use the extension instead", () => { window.unitexApp.forget(); go("ext-get"); }, "setup-skip"),
      btn("Continue anyway", () => { put(sessionStorage, "unitex.app.skip", "1"); location.reload(); }, "setup-skip")] },

    // the app
    "app-get": { art: "app", back: "setup", next: "app-open", h: "Download the app", body: () => {
      const here = APPS.filter(a => a[0] === OS), main = mk("div", { className: "intro-mains" }), others = mk("div", { className: "intro-dls" });
      let have = null, arm = null; // arm: the browser says which chip it is (not all do)
      const draw = () => {
        let mine = OS === "mac" ? (arm == null ? here : [here[arm ? 0 : 1]]) : [here[OS === "linux" && arm ? 1 : 0]].filter(Boolean); mine = mine.filter(a => !have || have.has(a[2]));
        main.replaceChildren(...mine.map(a => mk("a", { className: "intro-go", href: appUrl(a[2]), textContent: `Download for ${a[1]}`, onclick: () => setTimeout(() => go("app-open"), 1200) })), ...(mine.length ? [] : [p("This one is still being built. Try again a little later.")]));
        others.replaceChildren(...APPS.filter(x => !mine.includes(x) && (!have || have.has(x[2]))).map(x => mk("a", { href: appUrl(x[2]), textContent: x[1] })));
      };
      draw(); releaseFiles("latest").then(h => { have = h; draw(); }); navigator.userAgentData?.getHighEntropyValues?.(["architecture"]).then(v => { if (v.architecture) { arm = v.architecture === "arm"; draw(); } }).catch(() => {});
      return [p("Everything is inside: all of Unitex and its helper. It keeps its pages up to date by itself."), main, mk("details", { className: "intro-more" }, mk("summary", { textContent: "Another device" }), others)];
    } },
    "app-open": { art: "app", back: "app-get", next: "app-link", h: "Open it", body: () => [steps(APP_STEPS[OS] || APP_STEPS.windows), p("You can use Unitex there right away. To use it in this browser too, go on.")] },
    "app-link": { art: "link", back: "app-open", next: "done", h: "Connect this browser", body: () => {
      if (!chromium && !isFirefox) return [p("Safari doesn't let websites use apps on your device. Use Unitex in the app's own window, or open it in another browser.")];
      const m = msg(), b = btn("Connect to the app", async () => {
        b.disabled = true; m.textContent = "Looking for the app… If your browser asks, choose Allow.";
        const i = await window.unitexApp.find(); b.disabled = false;
        if (i) { put(sessionStorage, AT, "done"); location.reload(); } else m.textContent = "The app didn't answer. Open it first, then try again.";
      });
      return [p("With the app open, Unitex here can use it instead of an extension."), b, m, btn("I'll only use the app's window", () => finish(), "setup-skip")];
    } },

    // the extension
    "ext-get": { art: "folder", back: "setup", next: "ext-load", h: "Download the extension", body: () => {
      const m = msg(); m.textContent = failed; failed = "";
      if (!window.showDirectoryPicker) return [p(`${BROWSER} doesn't let websites save a folder, so it comes as a .zip.`), mk("a", { className: "intro-go", href: "unitex-helper.zip", download: "", textContent: "Download (.zip)", onclick: () => setTimeout(() => go("ext-load"), 1200) }), p("When it's downloaded, extract it (on Windows: right-click › <b>Extract all</b>).")];
      const b = btn("Download the folder", async () => {
        try {
          const d = await downloadHelper(); put(sessionStorage, "unitex.intro.folder", (d.inside ? d.inside + " › " : "") + d.name);
          saving = d.saved.catch(e => { failed = `It couldn't be saved (${e.message || e}). Try again, or use the .zip below.`; if (box) go("ext-get"); }).finally(() => { saving = null; });
          go("ext-load");
        } catch (e) { m.textContent = e.name === "AbortError" ? "Nothing was saved. Press the button to try again." : `Couldn't open the folder (${e.message || e}). Use the .zip below.`; }
      });
      return [p("It's saved as a normal folder, not a zip."), steps(["Press the button. A window opens in your Music folder.", `${PICK}: Unitex makes its own folder there.`, "Press <b>Allow</b>."]), b, m,
        mk("details", { className: "intro-more" }, mk("summary", { textContent: "It doesn't work?" }), p("Want it somewhere else, or your browser refuses the place? Any folder you make works. Only Documents, Downloads and Desktop themselves are refused. Or <a href=\"unitex-helper.zip\" download>download the .zip</a> and extract it."))];
    } },
    "ext-load": { art: "ext", back: "ext-get", next: "ext-allow", h: "Add it to your browser", body: () => {
      const keys = OS === "mac" ? "⌘T, ⌘V, Return" : "Ctrl+T, Ctrl+V, Enter", m = msg();
      // Browsers block links to their own pages, so this one copies the address.
      const link = mk("a", { className: "intro-addr", href: EXT_PAGE, title: "Copy this address", textContent: EXT_PAGE, onclick: async e => { e.preventDefault(); let ok = true; try { await navigator.clipboard.writeText(EXT_PAGE); } catch { ok = false; } m.textContent = ok ? `Copied. Now press ${keys}.` : `Type ${EXT_PAGE} in a new tab.`; } });
      const list = steps([`Open ${BROWSER}'s extensions page: `, "Turn on <b>Developer mode</b>.", "Drag the folder onto that page, or press <b>Load unpacked</b> and select it: <b class=\"f\"></b>"]);
      list.querySelector(".f").textContent = get(sessionStorage, "unitex.intro.folder") || "unitex-helper"; list.firstChild.append(link);
      if (get(sessionStorage, "unitex.intro.tried")) m.textContent = "Not found yet. Check that it's in the list and switched on."; put(sessionStorage, "unitex.intro.tried", null);
      return [list, helperInstalled() && !inApp() ? p("Already in the list from this folder? Press <b>↻</b> on it instead. From another folder? Remove that one.") : p("Then come back here: Unitex notices it by itself."), m,
        mk("details", { className: "intro-more" }, mk("summary", { textContent: "It doesn't work?" }), p("“Manifest file is missing”? Select the folder with <b>manifest.json</b> directly in it. School and work computers can block extensions: use the app there."))];
    }, check: true },
    "ext-allow": { art: "allow", back: "ext-load", next: "done", h: "Let it update itself", body: () => {
      const m = msg(), b = btn("Allow updates", async () => {
        try {
          await saving; const dir = await helperFolder.get() || await pickHelperFolder(), had = await dir.queryPermission({ mode: "readwrite" });
          const ok = had === "granted" ? had : await dir.requestPermission({ mode: "readwrite" });
          if (ok !== "granted") { m.textContent = "Not allowed. You can allow it later, when there's an update."; return; }
          m.textContent = had === "granted" ? "Allowed. If your browser asks once more at the next update, pick “Allow on every visit”." : "Done. New versions now install by themselves."; b.disabled = true; setTimeout(() => go("done"), 2200);
        } catch (e) { if (e.name !== "AbortError") m.textContent = e.message; }
      });
      if (!window.showDirectoryPicker) return [p("This browser doesn't let websites save into folders, so Unitex tells you when there's a new version. The app updates itself.")];
      return [p("Unitex saves new versions into that folder. If your browser asks, pick <b>Allow on every visit</b> and it won't ask again."), b, m];
    } },
    done: { art: "done", h: "You're all set", body: () => [p(helperInstalled() ? "Unitex can now read everything for you. Have a look around." : "Have a look around. You can set up the app or extension any time: Unitex asks again tomorrow."), btn("Start using Unitex", close)] },
  };

  // ---------- moving through it ----------
  const nextOf = id => id === "setup" ? !isIOS && picked() + "-get" : SLIDES[id].next || (line.includes(id) && line[line.indexOf(id) + 1]) || "", backOf = id => id === "done" && from ? from : SLIDES[id].back || (line.indexOf(id) > 0 ? line[line.indexOf(id) - 1] : "");
  function close() { put(localStorage, SEEN, "1"); if (!ready()) put(localStorage, LATER, String(Date.now())); put(sessionStorage, AT, null); removeEventListener("keydown", keys); document.removeEventListener("visibilitychange", returned); box.remove(); box = null; document.documentElement.classList.remove("setup-on"); }
  const finish = () => go("done");
  const look = async () => { await saving; if (!box || at !== "ext-load") return; put(sessionStorage, "unitex.intro.tried", "1"); location.reload(); }; // an extension only reaches pages opened after it
  const returned = () => { if (!document.hidden && box && at === "ext-load") look(); };
  function forward() { if (SLIDES[at].check && !ready()) return look(); const n = nextOf(at); n ? go(n) : close(); }
  function keys(e) { if (/INPUT|TEXTAREA/.test(e.target.tagName)) return; if (e.key === "ArrowRight" && nextOf(at)) forward(); else if (e.key === "ArrowLeft" && backOf(at)) go(backOf(at)); else if (e.key === "Escape") skip(); }
  const skip = () => WHY.includes(at) && line.includes("setup") ? go("setup") : at === "closed" ? 0 : close();
  function go(id) {
    if (id === "done" && at !== "done") from = at || ""; at = id; if (id !== "closed") put(sessionStorage, AT, id); const s = SLIDES[id], n = nextOf(id), b = backOf(id), h = mk("h1", { textContent: typeof s.h === "function" ? s.h() : s.h, tabIndex: -1 });
    const branch = id.startsWith("app-") ? ["app-get", "app-open", "app-link"] : id.startsWith("ext-") ? ["ext-get", "ext-load", "ext-allow"] : line, k = branch.indexOf(id);
    box.replaceChildren(
      mk("header", { className: "intro-top" }, mk("span", { className: "intro-brand" }, mk("span", { className: "logo", textContent: "U", ariaHidden: "true" }), "Unitex"), !["setup", "done", "closed"].includes(id) && btn("Skip", skip, "intro-skip")),
      mk("div", { className: "intro-main" + (s.wide || !s.art ? " wide" : "") }, s.art && html("intro-art", ART[s.art].replace("chrome://extensions", EXT_PAGE)), mk("div", { className: "intro-text" }, branch !== line && mk("span", { className: "intro-kicker", textContent: `${id.startsWith("app-") ? "The app" : "The extension"} · step ${k + 1} of ${branch.length}` }), h, s.body())),
      mk("footer", { className: "intro-foot" }, Object.assign(btn("Back", () => go(b), "intro-back"), { disabled: !b }),
        mk("div", { className: "intro-dots", ariaLabel: k < 0 ? "" : `${k + 1} of ${branch.length}` }, k < 0 ? [] : branch.map((x, i) => mk("button", { type: "button", className: i === k ? "on" : "", ariaLabel: `Page ${i + 1}`, ariaCurrent: i === k ? "step" : null, onclick: () => go(x) }))), btn(SLIDES[id].check && !ready() ? "I've added it" : id === "done" ? "Finish" : "Next", forward, "intro-next")));
    box.querySelector(".intro-next").disabled = !n && id !== "done";
    box.scrollTop = 0; h.focus({ preventScroll: true });
  }
  function open(start) {
    if (box) return go(start);
    if (ready() && start === "hello") line = [...WHY, "done"];
    box = mk("section", { id: "intro", role: "dialog", ariaModal: "true", ariaLabel: "Welcome to Unitex" });
    document.documentElement.classList.add("setup-on"); document.body.append(box);
    addEventListener("keydown", keys); document.addEventListener("visibilitychange", returned);
    go(start);
  }
  // The hash goes once it's used, so a refresh stays on the slide you're at.
  function fromLink() { const id = LINKS[location.hash]; history.replaceState(null, "", location.pathname + location.search); open(id); }
  function begin() {
    let was = get(sessionStorage, AT); if (!(was in SLIDES)) was = null;
    if (was === "ext-load" && ready()) was = "ext-allow";
    if (window.unitexApp?.running === false) return open("closed");
    if (LINKS[location.hash]) return fromLink();
    if (was) return open(was);
    if (!get(localStorage, SEEN)) return open("hello");
    if (!ready() && !isIOS && Date.now() - (+get(localStorage, LATER) || 0) > 86400000) open("setup");
  }
  if (helperComingBack()) return;                               // just updated: the page starts again in a moment
  addEventListener("unitex-app-missing", () => open("closed"));
  addEventListener("hashchange", () => { if (LINKS[location.hash]) fromLink(); });
  if (!helperInstalled() && window.unitexApp?.ready) window.unitexApp.ready.then(i => { if (!i) begin(); }); // sent here by the app: it's being looked for
  else begin();
})();
