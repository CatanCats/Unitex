// Runs only on Unitex pages. Tells the page the helper is installed and relays its fetch requests
// to the background script, which is allowed to load search-engine pages.
// Use the chrome.* API: Chrome only has this one, and Firefox supports it with callbacks too
// (Firefox's browser.* API is promise-based and rejects the callback style used here).
const api = globalThis.chrome || globalThis.browser;
document.documentElement.dataset.unitexHelper = api.runtime.getManifest().version;
// Where the helper's own pages are (Beatbump's front end for the Music tab).
document.documentElement.dataset.unitexHelperBase = api.runtime.getURL("");

window.addEventListener("message", e => {
  if (e.source !== window || e.data?.type !== "unitex-helper-fetch") return;
  const { id, url, post, image, anon, bingTab, request, beatbump, reload, detect, ai } = e.data;
  api.runtime.sendMessage(ai ? { ai } : detect != null ? { detect } : reload ? { reload: true } : beatbump ? { beatbump } : request ? { request } : bingTab ? { url, bingTab: true } : image ? { url, image: true } : post != null ? { url, post } : anon ? { url, anon: true } : { url }, res => {
    const error = api.runtime.lastError?.message;
    window.postMessage({ type: "unitex-helper-result", id, ...(res || { error: error || "no response" }) }, location.origin);
  });
});
