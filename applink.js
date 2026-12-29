// Lets Unitex in a normal browser use the Unitex app (app/) as its helper, instead of the extension: the page's helper
// requests go to the app on this same device (http://localhost:8766), which answers with its own Unitex Helper.
// Loaded first. The app is only looked for once you've chosen it (the app's "Use it in my browser", or "I've installed
// the app"), since browsers ask before a website may talk to your device.
(() => {
  const root = document.documentElement, APP = "http://localhost:8766", KEY = "unitex.app";
  const inside = location.origin === APP;
  const saved = () => { try { return JSON.parse(localStorage.getItem(KEY) || "null"); } catch { return null; } };
  const save = v => { try { v ? localStorage.setItem(KEY, JSON.stringify(v)) : localStorage.removeItem(KEY); } catch {} };
  const ask = (path, body, ms = 50000) => fetch(`${APP}/app/${path}`, { ...(body ? { method: "POST", body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(ms) }).then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); });
  // Does what the extension's content.js does, for this page or one of its frames (bridge.js).
  function link(win, version) {
    const d = win.document.documentElement.dataset;
    if (d.unitexHelper) return;
    d.unitexHelper = version; d.unitexApp = "1";
    win.addEventListener("message", e => {
      if (e.source !== win || e.data?.type !== "unitex-helper-fetch") return;
      const { type, id, ...msg } = e.data;
      ask("helper", msg).catch(() => ({ error: "the Unitex app isn't running" })).then(r => win.postMessage({ ...r, type: "unitex-helper-result", id }, win.location.origin));
    });
  }
  const app = window.unitexApp = {
    linked: false, running: null, // running: true / false once the app has answered (or not)
    link: win => { if (app.linked) link(win, root.dataset.unitexHelper); },
    // Looks for the app now. Returns what it says about itself, or null.
    find: async () => { try { const i = await ask("info", null, 60000); if (!i.helper) return null; save(i); return i; } catch { return null; } },
    forget: () => save(null),
    // A site's CAPTCHA page has to open in the app, whose cookies the helper uses.
    // (On Android the app can only come to the front by itself when a link asks for it.)
    open: url => {
      if (!inside && !app.linked) return false;
      if (!inside && /android/i.test(navigator.userAgent)) location.href = "unitex://open?url=" + encodeURIComponent(url);
      else ask("open", { url }).catch(() => {});
      return true;
    },
  };
  if (inside || root.dataset.unitexHelper) return; // the app's own window, or the extension
  const back = new URLSearchParams(location.search).get("app") === "1"; // sent here by the app
  if (back) { const u = new URL(location.href); u.searchParams.delete("app"); history.replaceState(null, "", u); }
  // "Continue anyway" while the app isn't running: this tab goes on without it.
  let skip = false; try { skip = sessionStorage.getItem("unitex.app.skip") === "1"; if (back) sessionStorage.removeItem("unitex.app.skip"); } catch {}
  if (skip && !back) return;
  const known = saved();
  if (known) { app.linked = true; link(window, known.helper); }
  if (known || back) app.ready = app.find().then(i => {
    app.running = !!i;
    if (i && i.helper !== known?.helper) location.reload(); // newly linked, or the app updated itself
    else if (!i) dispatchEvent(new Event("unitex-app-missing"));
    return i;
  });
})();
