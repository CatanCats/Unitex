// Port of Lingva Translate (github.com/thedaviddelta/lingva-translate, AGPL-3.0) and its scraper approach (lingva-scraper) to Unitex.
(() => {
  "use strict";

  // Known public Lingva instances (lingva-translate's instances.json). They all send CORS headers on /api/v1.
  const INSTANCES = [
    "https://lingva.ml",
    "https://translate.igna.wtf",
    "https://translate.plausibility.cloud",
    "https://lingva.lunar.icu",
    "https://translate.projectsegfau.lt",
    "https://lingva.garudalinux.org",
    "https://translate.dr460nf1r3.org",
    "https://translate.jae.fi",
  ];
  const NEED_HELPER = "1.18.0"; // the helper version that may read translate.google.com (fallback)
  const NEED_BING = "1.23.0";   // the helper version that may send Bing Translator's request
  const GOOGLE = "https://translate.google.com";

  // Lingva's language list (Google Translate's languages, Lingva's codes). Built in so the page works offline.
  const LANGS = {
    auto: "Detect", af: "Afrikaans", sq: "Albanian", am: "Amharic", ar: "Arabic", hy: "Armenian", as: "Assamese", ay: "Aymara",
    az: "Azerbaijani", bm: "Bambara", eu: "Basque", be: "Belarusian", bn: "Bengali", bho: "Bhojpuri", bs: "Bosnian", bg: "Bulgarian",
    ca: "Catalan", ceb: "Cebuano", ny: "Chichewa", zh: "Chinese", zh_HANT: "Chinese (Traditional)", co: "Corsican", hr: "Croatian",
    cs: "Czech", da: "Danish", dv: "Dhivehi", doi: "Dogri", nl: "Dutch", en: "English", eo: "Esperanto", et: "Estonian", ee: "Ewe",
    tl: "Filipino", fi: "Finnish", fr: "French", fy: "Frisian", gl: "Galician", ka: "Georgian", de: "German", el: "Greek", gn: "Guarani",
    gu: "Gujarati", ht: "Haitian Creole", ha: "Hausa", haw: "Hawaiian", he: "Hebrew", hi: "Hindi", hmn: "Hmong", hu: "Hungarian",
    is: "Icelandic", ig: "Igbo", ilo: "Ilocano", id: "Indonesian", ga: "Irish", it: "Italian", ja: "Japanese", jv: "Javanese",
    kn: "Kannada", kk: "Kazakh", km: "Khmer", rw: "Kinyarwanda", gom: "Konkani", ko: "Korean", kri: "Krio", ku: "Kurdish (Kurmanji)",
    ckb: "Kurdish (Sorani)", ky: "Kyrgyz", lo: "Lao", la: "Latin", lv: "Latvian", ln: "Lingala", lt: "Lithuanian", lg: "Luganda",
    lb: "Luxembourgish", mk: "Macedonian", mai: "Maithili", mg: "Malagasy", ms: "Malay", ml: "Malayalam", mt: "Maltese", mi: "Maori",
    mr: "Marathi", "mni-Mtei": "Meiteilon (Manipuri)", lus: "Mizo", mn: "Mongolian", my: "Myanmar (Burmese)", ne: "Nepali",
    no: "Norwegian", or: "Odia (Oriya)", om: "Oromo", ps: "Pashto", fa: "Persian", pl: "Polish", pt: "Portuguese", pa: "Punjabi",
    qu: "Quechua", ro: "Romanian", ru: "Russian", sm: "Samoan", sa: "Sanskrit", gd: "Scots Gaelic", nso: "Sepedi", sr: "Serbian",
    st: "Sesotho", sn: "Shona", sd: "Sindhi", si: "Sinhala", sk: "Slovak", sl: "Slovenian", so: "Somali", es: "Spanish",
    su: "Sundanese", sw: "Swahili", sv: "Swedish", tg: "Tajik", ta: "Tamil", tt: "Tatar", te: "Telugu", th: "Thai", ti: "Tigrinya",
    ts: "Tsonga", tr: "Turkish", tk: "Turkmen", ak: "Twi", uk: "Ukrainian", ur: "Urdu", ug: "Uyghur", uz: "Uzbek", vi: "Vietnamese",
    cy: "Welsh", xh: "Xhosa", yi: "Yiddish", yo: "Yoruba", zu: "Zulu",
  };
  // lingva-scraper's exceptions: "auto" can't be a target, "zh_HANT" can't be a source.
  const SOURCE_CODES = Object.keys(LANGS).filter(c => c !== "zh_HANT");
  const TARGET_CODES = Object.keys(LANGS).filter(c => c !== "auto");
  const isSource = c => SOURCE_CODES.includes(c);
  const isTarget = c => TARGET_CODES.includes(c);
  const asTarget = c => c === "auto" ? "en" : c;      // replaceExceptedCode(TARGET, …)
  const asSource = c => c === "zh_HANT" ? "zh" : c;   // replaceExceptedCode(SOURCE, …)
  // Lingva's codes → Google's (mapGoogleCode in lingva-scraper).
  const GOOGLE_CODE = { zh: "zh-CN", zh_HANT: "zh-TW", he: "iw", jv: "jw" };
  const gcode = c => GOOGLE_CODE[c] || c;
  const fromGoogle = c => ({ "zh-CN": "zh", "zh-TW": "zh_HANT", iw: "he", jw: "jv" })[c] || c;
  const speechLang = c => ({ zh: "zh-CN", zh_HANT: "zh-TW", jv: "jv-ID", tl: "fil-PH", no: "nb-NO" })[c] || c;

  // Names people type in searches ("hello in spanish").
  const NAME_TO_CODE = (() => {
    const m = {};
    for (const [c, n] of Object.entries(LANGS)) {
      if (c === "auto") continue;
      m[n.toLowerCase()] = c;
      m[n.toLowerCase().replace(/\s*\(.*\)/, "")] ??= c;
      const inner = n.match(/\((.*)\)/); if (inner && c !== "zh_HANT") m[inner[1].toLowerCase()] ??= c;
    }
    Object.assign(m, {
      chinese: "zh", "simplified chinese": "zh", "chinese simplified": "zh", mandarin: "zh", "traditional chinese": "zh_HANT",
      "chinese traditional": "zh_HANT", cantonese: "zh_HANT", farsi: "fa", tagalog: "tl", burmese: "my", kurdish: "ku",
      "haitian": "ht", creole: "ht", gaelic: "gd", "scottish gaelic": "gd", norwegian: "no", "bokmal": "no", "brazilian": "pt",
      "brazilian portuguese": "pt", "castilian": "es", hebrew: "he", "flemish": "nl", "persian": "fa", "punjabi": "pa", "odia": "or",
      oriya: "or", twi: "ak", sesotho: "st", "filipino": "tl", "malay": "ms", "kinyarwanda": "rw", "chichewa": "ny", "nyanja": "ny",
    });
    return m;
  })();
  const langFromWord = (w, allowCode) => {
    const s = String(w || "").trim().toLowerCase().replace(/[?.!]+$/, "").replace(/\s+(language|translation)$/, "").trim();
    if (NAME_TO_CODE[s]) return NAME_TO_CODE[s];
    if (allowCode) { const c = Object.keys(LANGS).find(k => k.toLowerCase() === s); if (c && c !== "auto") return c; }
    return null;
  };
  const unquote = s => String(s || "").trim().replace(/^["“'‘«]+|["”'’»]+$/g, "").trim();

  // "translate hello to french", "hello in spanish", "translate hola from spanish to english",
  // "how do you say thank you in german", "english to french: good night", "translate: bonjour".
  function parseQuery(q) {
    let s = String(q || "").trim();
    const out = { text: "", source: null, target: null };
    if (!s) return out;
    const lead = /^(?:please\s+)?(?:translate|translation(?:\s+of)?|traduire|traducir|übersetzen)\b\s*:?\s*/i;
    const how = /^(?:how\s+(?:do\s+(?:you|i|we)|to|would\s+you|can\s+i)\s+(?:say|write|spell)|what\s+is|what's|whats)\s+/i;
    const hadLead = lead.test(s);
    s = s.replace(lead, "").replace(how, "");
    let m = s.match(/^(.+?)\s+(?:to|into|->|→)\s+(.+?)\s*[:\-–]\s*(.+)$/i); // "english to french: text"
    if (m && langFromWord(m[1]) && langFromWord(m[2])) return { text: unquote(m[3]), source: langFromWord(m[1]), target: langFromWord(m[2]) };
    m = s.match(/^(.*\S)\s+from\s+(.+?)\s+(?:to|into|in)\s+(.+)$/i);
    if (m && langFromWord(m[2], hadLead) && langFromWord(m[3], hadLead)) return { text: unquote(m[1]), source: langFromWord(m[2], hadLead), target: langFromWord(m[3], hadLead) };
    m = s.match(/^(.*\S)\s+(?:to|into|in)\s+(.+)$/i);
    if (m && langFromWord(m[2], hadLead)) return { text: unquote(m[1]), source: null, target: langFromWord(m[2], hadLead) };
    m = s.match(/^(.*\S)\s+from\s+(.+)$/i);
    if (m && langFromWord(m[2], hadLead)) return { text: unquote(m[1]), source: langFromWord(m[2], hadLead), target: null };
    m = s.match(/^(.+?)\s+(?:to|in)\s+(.+?)\s+(?:translation|translate|translator)\s*:?\s*(.*)$/i); // "english to spanish translation hello"
    if (m && langFromWord(m[2])) return { text: unquote(m[3]), source: langFromWord(m[1]), target: langFromWord(m[2]) };
    m = s.match(/^(.+?)\s+(?:translation|translate|translator)\s*:?\s*(.*)$/i); // "spanish translation hello"
    if (m && langFromWord(m[1])) return { text: unquote(m[2]), source: null, target: langFromWord(m[1]) };
    out.text = unquote(s.replace(/\?$/, ""));
    return out;
  }
  const canonicalQuery = (text, source, target) => source === "auto"
    ? `translate ${text} to ${LANGS[target]}`
    : `translate ${text} from ${LANGS[source]} to ${LANGS[target]}`;

  // ---------- Lingva instances (REST API v1) ----------
  const isError = d => !d || typeof d !== "object" || typeof d.error === "string";
  async function fetchJson(url, ms) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), ms);
    try {
      const r = await fetch(url, { signal: ctrl.signal, credentials: "omit" });
      const d = await r.json().catch(() => null);
      if (!r.ok || isError(d)) throw new Error(d?.error || `HTTP ${r.status}`);
      return d;
    } finally { clearTimeout(timer); }
  }
  // The instance that answered last is asked first; if it doesn't, all the others race (Promise.any).
  async function lingva(path, ms = 9000) {
    const best = store.get("unitex.translate.instance");
    if (best && INSTANCES.includes(best)) {
      try { return { data: await fetchJson(best + path, 4500), instance: best }; } catch {}
    }
    const others = INSTANCES.filter(i => i !== best);
    const res = await Promise.any(others.map(i => fetchJson(i + path, ms).then(data => ({ data, instance: i }))));
    store.set("unitex.translate.instance", res.instance);
    return res;
  }
  const lingvaPath = (...parts) => "/api/v1/" + parts.map(p => encodeURIComponent(p)).join("/");

  // ---------- Google Translate through Unitex Helper (lingva-scraper's way) ----------
  const decodeHtml = s => { const t = document.createElement("textarea"); t.innerHTML = s; return t.value; };
  async function googleText(source, target, text) {
    const url = `${GOOGLE}/m?sl=${gcode(source)}&tl=${gcode(target)}&hl=${gcode(target)}&q=${encodeURIComponent(text)}`;
    const res = await helperFetch(url, 12000);
    if (res.status >= 400) throw new Error(`Google Translate answered with an error (HTTP ${res.status})`);
    const doc = new DOMParser().parseFromString(res.html, "text/html");
    const box = doc.querySelector(".result-container");
    if (!box) throw new Error("Google Translate's page didn't have a translation");
    return box.textContent.trim();
  }
  // batchexecute "MkEWBc": detected language, pronunciation, definitions, examples, similar words, other translations.
  async function googleInfo(source, target, text) {
    const req = [[["MkEWBc", JSON.stringify([[text, gcode(source), gcode(target), true], [null]]), null, "generic"]]];
    const url = `${GOOGLE}/_/TranslateWebserverUi/data/batchexecute?rpcids=MkEWBc&rt=c`;
    const res = await helperFetchNow(url, 12000, "f.req=" + encodeURIComponent(JSON.stringify(req)));
    if (res.status >= 400) throw new Error(`HTTP ${res.status}`);
    return parseBatch(res.html);
  }
  function parseBatch(body) {
    let data = null;
    for (const line of String(body).split("\n")) {
      if (!line.startsWith("[[")) continue;
      try {
        const entry = JSON.parse(line).find(e => e[0] === "wrb.fr" && e[1] === "MkEWBc");
        if (entry && entry[2]) { data = JSON.parse(entry[2]); break; }
      } catch {}
    }
    if (!data) throw new Error("no info");
    return infoFromGoogle(data);
  }
  const str = v => typeof v === "string" && v.trim() ? v : undefined;
  const strings = v => Array.isArray(v) ? v.flatMap(strings) : typeof v === "string" && v.trim() ? [v] : [];
  const uniq = a => [...new Set(a)];
  function infoFromGoogle(d) {
    const arr = v => Array.isArray(v) ? v : [];
    const sentences = arr(d?.[1]?.[0]?.[0]?.[5]);
    const extra = arr(d?.[3]);
    return {
      translation: sentences.map(s => str(s?.[0]) || "").join(" ").trim() || undefined,
      detectedSource: str(d?.[0]?.[2]) ? fromGoogle(d[0][2]) : str(d?.[2]) ? fromGoogle(d[2]) : undefined,
      typo: str(d?.[0]?.[1]?.[0]?.[0]?.[1]) ? d[0][1][0][0][1].replace(/<[^>]+>/g, "") : undefined,
      pronunciation: { query: str(d?.[0]?.[0]), translation: str(d?.[1]?.[0]?.[0]?.[1]) },
      definitions: arr(extra[1]?.[0]).map(g => ({
        type: str(g?.[0]) || "",
        list: arr(g?.[1]).map(item => ({
          definition: str(item?.[0]),
          example: str(item?.[1]),
          field: str(item?.[4]?.[0]?.[0]),
          synonyms: uniq(strings(item?.[5])).slice(0, 12),
        })).filter(x => x.definition),
      })).filter(g => g.list.length),
      examples: arr(extra[2]?.[0]).map(e => str(e?.[1])).filter(Boolean),
      similar: uniq(strings(extra[3]?.[0])),
      extraTranslations: arr(extra[5]?.[0]).map(g => ({
        type: str(g?.[0]) || "",
        list: arr(g?.[1]).map(item => ({
          word: str(item?.[0]),
          meanings: strings(item?.[2]),
          frequency: typeof item?.[3] === "number" ? item[3] : undefined,
          article: str(item?.[4]),
        })).filter(x => x.word),
      })).filter(g => g.list.length),
    };
  }

  // ---------- Google Translate directly ----------
  // The service Google's own Translate extension uses. It lets any website ask, so there's no helper and no CAPTCHA page.
  async function googleDirect(source, target, text) {
    const ctrl = new AbortController(), timer = setTimeout(() => ctrl.abort(), 12000);
    try {
      const r = await fetch(`https://translate.googleapis.com/translate_a/single?client=gtx&sl=${gcode(source)}&tl=${gcode(target)}&hl=${gcode(target)}&${["t", "bd", "rm", "md", "ex", "ss", "rw", "qca"].map(x => "dt=" + x).join("&")}`,
        { method: "POST", credentials: "omit", signal: ctrl.signal, body: new URLSearchParams({ q: text }) });
      if (!r.ok) throw new Error(`Google Translate answered with an error (HTTP ${r.status})`);
      const d = await r.json(), arr = v => Array.isArray(v) ? v : [], lines = arr(d[0]);
      const translation = lines.map(l => l?.[0] || "").join("").trim();
      if (!translation) throw new Error("Google Translate didn't have a translation");
      const like = Object.fromEntries(arr(d[11]).flatMap(g => arr(g?.[1]).map(x => [x?.[1], strings(x?.[0])])));
      return { translation, via: "google", info: {
        detectedSource: str(d[2]) ? fromGoogle(d[2]) : undefined,
        typo: str(d[7]?.[1]),
        pronunciation: { translation: str(lines.map(l => l?.[2] || "").join("")), query: str(lines.map(l => l?.[3] || "").join("")) },
        definitions: arr(d[12]).map(g => ({ type: str(g?.[0]) || "", list: arr(g?.[1]).map(x => ({ definition: str(x?.[0]), example: str(x?.[2]), synonyms: uniq(like[x?.[1]] || []).slice(0, 12) })).filter(x => x.definition) })).filter(g => g.list.length),
        examples: arr(d[13]?.[0]).map(e => str(e?.[0])).filter(Boolean),
        similar: uniq(strings(d[14]?.[0])),
        extraTranslations: arr(d[1]).map(g => ({ type: str(g?.[0]) || "", list: arr(g?.[2]).map(x => ({ word: str(x?.[0]), meanings: strings(x?.[1]), frequency: typeof x?.[3] === "number" ? (x[3] > 0.05 ? 3 : x[3] > 0.003 ? 2 : 1) : undefined, article: str(x?.[4]) })).filter(x => x.word) })).filter(g => g.list.length),
      } };
    } finally { clearTimeout(timer); }
  }

  // ---------- Bing Translator through Unitex Helper (bing.com/translator's own request) ----------
  const BING = "https://www.bing.com";
  const BING_CODE = { auto: "auto-detect", zh: "zh-Hans", zh_HANT: "zh-Hant", no: "nb", tl: "fil", sr: "sr-Cyrl", mn: "mn-Cyrl", ku: "ku", pa: "pa" };
  const bcode = c => BING_CODE[c] || c;
  const fromBing = c => ({ "zh-Hans": "zh", "zh-Hant": "zh_HANT", nb: "no", fil: "tl", "sr-Cyrl": "sr", "sr-Latn": "sr", "mn-Cyrl": "mn" })[c] || c;
  let bingSession = null; // { ig, iid, key, token, t }
  async function bingParams(fresh) {
    if (!fresh && bingSession && Date.now() - bingSession.t < 20 * 60e3) return bingSession;
    const res = await helperFetchNow(`${BING}/translator`, 15000);
    const html = res.html || "";
    const ig = html.match(/IG:"([0-9A-F]+)"/i)?.[1], iid = html.match(/data-iid="(translator\.\d+)"/)?.[1] || "translator.5028";
    const abuse = html.match(/params_AbusePreventionHelper\s*=\s*\[(\d+),"([^"]+)"/);
    if (/captcha|verify you are human/i.test(html.slice(0, 40000)) && !abuse) throw blocked("Bing asked for a CAPTCHA (open Bing Translator once yourself to clear it)", `${BING}/translator`);
    if (!ig || !abuse) throw new Error("Bing Translator's page changed (no session key)");
    bingSession = { ig, iid, key: abuse[1], token: abuse[2], t: Date.now() };
    return bingSession;
  }
  async function bingText(source, target, text, retried) {
    const p = await bingParams(retried);
    const body = new URLSearchParams({ fromLang: bcode(source), to: bcode(target), text, tryFetchingGenderDebiasedTranslations: "true", token: p.token, key: p.key }).toString();
    const res = await helperFetchNow(`${BING}/ttranslatev3?isVertical=1&IG=${p.ig}&IID=${p.iid}.1`, 15000, body).catch(e => {
      // "HTTP 401": the page's key isn't accepted (any more). Ask again with a new one, twice at most.
      if (/^HTTP (400|401|403)$/.test(e.message) && (retried || 0) < 2) { bingSession = null; return null; }
      throw e;
    });
    if (!res) return bingText(source, target, text, (retried || 0) + 1);
    let d = null; try { d = JSON.parse(res.html); } catch {}
    if (d?.ShowCaptcha || d?.showCaptcha) { bingSession = null; throw blocked("Bing asked for a CAPTCHA (open Bing Translator once yourself to clear it)", `${BING}/translator`); }
    if (!Array.isArray(d)) {
      if (!retried && (d?.statusCode === 205 || d?.statusCode === 400 || d?.statusCode === 401)) { bingSession = null; return bingText(source, target, text, 1); }
      throw new Error(d?.errorMessage || (d?.statusCode ? `Bing answered with an error (${d.statusCode})` : "Bing Translator didn't answer with a translation"));
    }
    const tr = d[0]?.translations?.[0];
    if (!tr?.text) throw new Error("Bing Translator didn't have a translation");
    const det = d[0]?.detectedLanguage?.language;
    return { translation: tr.text, info: { detectedSource: det ? fromBing(det) : undefined, pronunciation: { translation: tr.transliteration?.text } }, via: "bing" };
  }

  // ---------- Offline: Bergamot, the translator built into Firefox (offline-translate/, unchanged; MPL-2.0) ----------
  // Runs on this device. Each language is downloaded once (about 27 MB) and kept; between two others it goes through English.
  const OFFLINE = ["en", "bg", "cs", "de", "es", "et", "fr", "it", "pt", "ru", "uk"];
  let offline = null, offlineNote = () => {};
  function offlineTranslator() {
    return offline ??= import(new URL("offline-translate/translator.js", document.baseURI).href).then(({ LatencyOptimisedTranslator, TranslatorBacking }) => {
      class Kept extends TranslatorBacking {
        async fetch(url, checksum, extra) {
          const kept = await caches.open("unitex-offline-translate").catch(() => null), hit = await kept?.match(url);
          if (hit) return hit.arrayBuffer();
          offlineNote("Downloading this language for offline use (once, about 27 MB)…");
          const data = await super.fetch(url, checksum, extra);
          await kept?.put(url, new Response(data)).catch(() => {});
          return data;
        }
      }
      const options = { registryUrl: new URL("offline-translate/models.json", document.baseURI).href, downloadTimeout: 0, pivotLanguage: "en" };
      return new LatencyOptimisedTranslator(options, new Kept(options));
    }).catch(e => { offline = null; throw e; });
  }
  // The helper asks the browser which language it is; without an answer, the browser's own language is the best guess.
  async function detect(text, target) {
    let found = "";
    if (helperVersion() && !versionLess(helperVersion(), "1.25.2")) found = await new Promise(done => {
      const id = "detect" + Date.now(), t = setTimeout(() => done(""), 3000);
      addEventListener("message", function got(e) { if (e.source !== window || e.data?.type !== "unitex-helper-result" || e.data.id !== id) return; clearTimeout(t); removeEventListener("message", got); done(e.data.language || ""); });
      window.postMessage({ type: "unitex-helper-fetch", id, detect: text }, location.origin);
    });
    const own = (navigator.language || "en").split("-")[0];
    return [found, own, "en"].find(l => OFFLINE.includes(l) && l !== target) || "";
  }
  async function offlineText(source, target, text) {
    const from = source === "auto" ? await detect(text, target) : source;
    if (!from) throw Object.assign(new Error("source"), { kind: "picksource" });
    const no = [from, target].find(l => !OFFLINE.includes(l));
    if (no) throw Object.assign(new Error("language"), { kind: "nooffline", lang: LANGS[no] });
    const res = await (await offlineTranslator()).translate({ from, to: target, text, html: false });
    return { translation: res.target.text.trim(), info: { detectedSource: source === "auto" ? from : undefined }, via: "offline" };
  }

  // ---------- Your own LibreTranslate server (optional), used instead when its address is filled in ----------
  const LOCAL_DEFAULT = "http://localhost:5000";
  const localAddress = () => String(store.get("unitex.translate.local", "") || "").trim().replace(/\/+$/, "").replace(/^http:\/\/localhost:5000$/, m => store.get("unitex.translate.own") ? m : "");
  const LIBRE_CODE = { zh_HANT: "zt" };
  const lcode = c => LIBRE_CODE[c] || c;
  async function localCall(path, body) {
    const url = localAddress() + path, form = body ? new URLSearchParams(body).toString() : null;
    // Straight from the page first (LibreTranslate allows other sites), else through the helper.
    try {
      const ctrl = new AbortController(), timer = setTimeout(() => ctrl.abort(), 30000);
      const r = await fetch(url, form ? { method: "POST", body: form, headers: { "Content-Type": "application/x-www-form-urlencoded" }, signal: ctrl.signal } : { signal: ctrl.signal }).finally(() => clearTimeout(timer));
      return { status: r.status, data: await r.json().catch(() => null) };
    } catch (e) {
      if (!helperVersion()) throw e;
      const res = await helperFetchNow(url, 30000, form ?? undefined);
      let data = null; try { data = JSON.parse(res.html); } catch {}
      return { status: res.status, data };
    }
  }
  async function localText(source, target, text) {
    let r;
    try { r = await localCall("/translate", { q: text, source: lcode(source), target: lcode(target), format: "text" }); }
    catch { throw Object.assign(new Error("local"), { kind: "nolocal" }); }
    if (!r.data) throw Object.assign(new Error("local"), { kind: "nolocal" });
    if (r.status >= 400 || typeof r.data?.translatedText !== "string") throw new Error(r.data?.error || `LibreTranslate answered with an error (HTTP ${r.status})`);
    const det = r.data.detectedLanguage?.language;
    return { translation: r.data.translatedText, info: { detectedSource: det ? (det === "zt" ? "zh_HANT" : det) : undefined }, via: "local", instance: localAddress() };
  }

  // ---------- translate with the translator picked: Google (Lingva, then Google through the helper), Bing, or this computer ----------
  const ENGINES = [["google", "Google Translate"], ["bing", "Bing Translator"], ["local", "Offline (on this device)"]];
  const engineNow = () => { const e = store.get("unitex.translate.engine", "google"); return ENGINES.some(([k]) => k === e) ? e : "google"; };
  const needHelper = () => {
    if (!helperVersion()) throw Object.assign(new Error("helper"), { kind: "nohelper" });
    if (versionLess(helperVersion(), NEED_HELPER)) throw Object.assign(new Error("helper"), { kind: "oldhelper" });
  };
  const cache = new Map();
  // Bing sometimes wants a person first: Google translates meanwhile, and the page says so.
  async function bingOrGoogle(source, target, text) {
    try { return await bingText(source, target, text); }
    catch (e) { const out = await googleDirect(source, target, text).catch(() => { throw e; }); return { ...out, instead: e }; }
  }
  async function translate(source, target, text, engine = engineNow()) {
    const key = `${engine}|${source}|${target}|${text}`;
    if (cache.has(key)) return cache.get(key);
    if (engine !== "google") {
      if (engine === "bing") { needHelper(); if (versionLess(helperVersion(), NEED_BING)) throw Object.assign(new Error("helper"), { kind: "oldhelper", need: NEED_BING }); }
      const out = engine === "bing" ? await bingOrGoogle(source, target, text) : await (localAddress() ? localText : offlineText)(source, target, text);
      if (!out.instead) cache.set(key, out);
      return out;
    }
    if (cache.has(key)) return cache.get(key);
    let lingvaErr;
    try { const out = await googleDirect(source, target, text); cache.set(key, out); return out; } catch {}
    try {
      const { data, instance } = await lingva(lingvaPath(source, target, text));
      if (typeof data.translation !== "string") throw new Error("no translation");
      const out = { translation: data.translation, info: data.info || null, via: "lingva", instance };
      cache.set(key, out);
      return out;
    } catch (e) { lingvaErr = e; }
    needHelper();
    const [t, i] = await Promise.allSettled([googleText(source, target, text), googleInfo(source, target, text)]);
    const info = i.status === "fulfilled" ? i.value : null;
    const translation = t.status === "fulfilled" ? t.value : info?.translation;
    if (!translation) { const why = t.reason || i.reason; if (why?.solveUrl) throw why; throw new Error(why?.message || lingvaErr?.message || "no translation"); }
    const out = { translation, info, via: "google" };
    cache.set(key, out);
    return out;
  }

  // ---------- audio: Lingva's /api/v1/audio (mp3 bytes as number[]), else the browser's own voice ----------
  const audioCache = new Map();
  async function lingvaAudio(lang, text) {
    const key = lang + "|" + text;
    if (!audioCache.has(key)) {
      const p = lingva(lingvaPath("audio", lang, text), 9000).then(({ data }) => {
        if (!Array.isArray(data.audio) || !data.audio.length) throw new Error("no audio");
        return URL.createObjectURL(new Blob([new Uint8Array(data.audio)], { type: "audio/mpeg" }));
      });
      p.catch(() => audioCache.delete(key));
      audioCache.set(key, p);
    }
    return audioCache.get(key);
  }
  let playing = null; // { stop, btn }
  function stopAudio() { if (playing) { const p = playing; playing = null; p.stop(); setPlayIcon(p.btn, false); } }
  function setPlayIcon(btn, on) {
    btn.textContent = on ? "■" : "▶";
    btn.title = on ? "Stop audio" : "Listen";
    btn.setAttribute("aria-label", btn.title);
    btn.classList.toggle("tr-on", on);
  }
  async function playText(btn, lang, text) {
    if (playing && playing.btn === btn) return stopAudio();
    stopAudio();
    if (!text) return;
    setPlayIcon(btn, true);
    const me = { btn, stop: () => {} };
    playing = me;
    try {
      const src = await lingvaAudio(lang, text.slice(0, 600));
      if (playing !== me) return;
      const a = new Audio(src);
      me.stop = () => a.pause();
      a.onended = () => { if (playing === me) stopAudio(); };
      await a.play();
    } catch {
      if (playing !== me) return;
      if (!("speechSynthesis" in window)) { stopAudio(); btn.title = "Audio isn't available right now"; return; }
      const u = new SpeechSynthesisUtterance(text);
      u.lang = speechLang(lang);
      const v = speechSynthesis.getVoices().find(v => v.lang.toLowerCase().startsWith(u.lang.toLowerCase().split("-")[0]));
      if (v) u.voice = v;
      me.stop = () => speechSynthesis.cancel();
      u.onend = u.onerror = () => { if (playing === me) stopAudio(); };
      speechSynthesis.cancel();
      speechSynthesis.speak(u);
    }
  }

  // ---------- UI ----------
  const svgIcon = d => { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"); s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true"); s.innerHTML = d; return s; };
  const ICON_SWAP = '<path d="M7 7h12l-3-3M17 17H5l3 3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>';
  const ICON_TRANSLATE = '<path d="M4 5h9M8.5 3v2M6 5c.6 3 2.6 5.6 5 7M11 5c-.8 3.6-3.4 6.6-7 8.5M12.5 21l4-10 4 10M14 17.5h5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>';
  const ICON_BOLT = '<path d="M13 2 4 14h7l-1 8 9-12h-7z" fill="currentColor"/>';
  const ICON_COPY = '<rect x="9" y="9" width="11" height="11" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M5 15V5a2 2 0 0 1 2-2h8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>';

  // Google marks the searched word in examples with <b>; everything else is shown as text.
  function boldText(s) {
    const frag = document.createDocumentFragment();
    String(s).split(/(<b>.*?<\/b>)/g).forEach(part => {
      const m = part.match(/^<b>(.*)<\/b>$/);
      if (m) frag.append(el("b", {}, decodeHtml(m[1].replace(/<[^>]+>/g, ""))));
      else if (part) frag.append(decodeHtml(part.replace(/<[^>]+>/g, "")));
    });
    return frag;
  }

  function renderTranslateTab(query, host) {
    if (!host) return;
    stopAudio();
    host.textContent = "";
    const parsed = parseQuery(query);
    const savedS = store.get("unitex.translate.source"), savedT = store.get("unitex.translate.target");
    const nav = (navigator.language || "en").split("-")[0];
    const state = {
      source: parsed.source && isSource(parsed.source) ? parsed.source : isSource(savedS) ? savedS : "auto",
      target: parsed.target && isTarget(parsed.target) ? parsed.target : isTarget(savedT) ? savedT : isTarget(nav) ? nav : "en",
      text: parsed.text,
      translation: "", info: null, detected: null, loading: false, seq: 0, lastKey: "",
      auto: store.get("unitex.translate.auto", true),
    };
    if (state.source === state.target) state.source = "auto";
    const remember = () => { store.set("unitex.translate.source", state.source); store.set("unitex.translate.target", state.target); };

    const langSelect = (codes, label, onchange) => {
      const s = el("select", { className: "tr-select", onchange: () => onchange(s.value) });
      s.setAttribute("aria-label", label);
      s.append(...codes.map(c => el("option", { value: c }, LANGS[c])));
      return s;
    };
    // Which translator: Google, Bing, or one on this computer (LibreTranslate, at an address you can change).
    const engSel = el("select", { className: "tr-select tr-engine", onchange() { store.set("unitex.translate.engine", engSel.value); paintEngine(); run(true); } },
      ...ENGINES.map(([k, n]) => el("option", { value: k }, n)));
    engSel.setAttribute("aria-label", "Translator");
    engSel.value = engineNow();
    const localIn = el("input", { type: "url", className: "tr-local", value: localAddress(), placeholder: "Not needed", spellcheck: false,
      onchange() { store.set("unitex.translate.own", true); store.set("unitex.translate.local", localIn.value.trim()); localIn.value = localAddress(); run(true); } });
    localIn.setAttribute("aria-label", "LibreTranslate address");
    const localBox = el("label", { className: "tr-local-box" }, "Own LibreTranslate server ", localIn);
    const paintEngine = () => { localBox.hidden = engSel.value !== "local"; };
    paintEngine();
    const srcSel = langSelect(SOURCE_CODES, "Source language", c => setSource(c));
    const tgtSel = langSelect(TARGET_CODES, "Target language", c => setTarget(c));
    const swapBtn = el("button", { type: "button", className: "tr-icon tr-swap", title: "Switch languages (Ctrl+Shift+S)", onclick: () => swap() }, svgIcon(ICON_SWAP));
    swapBtn.setAttribute("aria-label", "Switch languages");

    const input = el("textarea", { className: "tr-text", placeholder: "Text", spellcheck: true, dir: "auto", rows: 6, value: state.text, maxLength: 5000 });
    input.setAttribute("aria-label", "Translation query");
    const output = el("textarea", { className: "tr-text", placeholder: "Translation", readOnly: true, dir: "auto", rows: 6 });
    output.setAttribute("aria-label", "Translation result");

    const srcPron = el("span", { className: "tr-pron" }), outPron = el("span", { className: "tr-pron" });
    const count = el("span", { className: "tr-count" });
    const srcPlay = el("button", { type: "button", className: "tr-icon tr-play", onclick: () => playText(srcPlay, audioLang("source"), input.value.trim()) });
    const outPlay = el("button", { type: "button", className: "tr-icon tr-play", onclick: () => playText(outPlay, audioLang("target"), state.translation) });
    setPlayIcon(srcPlay, false); setPlayIcon(outPlay, false);
    const clearBtn = el("button", { type: "button", className: "tr-icon", title: "Clear text", onclick: () => { input.value = ""; onInput(); input.focus(); } }, "✕");
    clearBtn.setAttribute("aria-label", "Clear text");
    const copyBtn = el("button", { type: "button", className: "tr-icon", title: "Copy to clipboard", onclick: copy }, svgIcon(ICON_COPY));
    copyBtn.setAttribute("aria-label", "Copy to clipboard");
    const spinner = el("div", { className: "tr-spinner", hidden: true });
    spinner.setAttribute("aria-label", "Loading translation");

    const goBtn = el("button", { type: "button", className: "tr-icon tr-go", title: "Translate (Ctrl+Enter)", onclick: () => run(true) }, svgIcon(ICON_TRANSLATE), el("span", { className: "tr-go-label" }, "Translate"));
    goBtn.setAttribute("aria-label", "Translate");
    const autoBtn = el("button", { type: "button", className: "tr-icon tr-auto", onclick: () => { state.auto = !state.auto; store.set("unitex.translate.auto", state.auto); paintAuto(); if (state.auto) run(); } }, svgIcon(ICON_BOLT), el("span", { className: "tr-go-label" }, "Auto"));
    const paintAuto = () => { autoBtn.classList.toggle("tr-on", state.auto); autoBtn.title = state.auto ? "Auto-translate is on (translates as you type)" : "Auto-translate is off"; autoBtn.setAttribute("aria-pressed", String(state.auto)); autoBtn.setAttribute("aria-label", "Auto-translate"); };
    paintAuto();

    const typo = el("div", { className: "tr-typo", hidden: true });
    const msg = el("div", { className: "tr-msg", hidden: true });
    msg.setAttribute("role", "status");
    const info = el("div", { className: "tr-info" });
    const credit = el("div", { className: "tr-credit" });

    host.append(el("div", { className: "tr-wrap" },
      el("div", { className: "tr-engines" }, engSel, localBox),
      el("div", { className: "tr-langs" }, srcSel, swapBtn, tgtSel),
      el("div", { className: "tr-panes" },
        el("div", { className: "tr-pane" }, input, el("div", { className: "tr-bar" }, srcPron, el("span", { className: "tr-acts" }, count, clearBtn, srcPlay))),
        el("div", { className: "tr-mid" }, goBtn, autoBtn),
        el("div", { className: "tr-pane tr-out" }, output, spinner, el("div", { className: "tr-bar" }, outPron, el("span", { className: "tr-acts" }, copyBtn, outPlay)))),
      typo, msg, info, credit));

    function audioLang(which) {
      if (which === "target") return state.target;
      return state.source === "auto" ? asTarget(state.detected || "en") : asTarget(state.source);
    }
    function paintLangs() {
      srcSel.value = state.source; tgtSel.value = state.target;
      srcSel.options[0].textContent = state.detected && LANGS[state.detected] ? `Detect (${LANGS[state.detected]})` : "Detect";
      swapBtn.disabled = state.loading || (state.source === "auto" && !state.detected);
    }
    function paintCount() { const n = input.value.length; count.textContent = n ? `${n} / 5000` : ""; clearBtn.hidden = !n; }
    function setMsg(text, link, ...more) {
      msg.textContent = "";
      msg.hidden = !text;
      if (!text) return;
      msg.append(text);
      if (link) msg.append(" ", el("a", { href: link.href }, link.text));
      if (more.length) msg.append(" ", ...more);
    }
    // A CAPTCHA (Google's /sorry page, Bing's check): Solve opens that page in a new tab with your cookies, like
    // the helper uses; when you come back to Unitex it translates again.
    // (In the app, or with the app as the helper, it opens in the app: that's whose cookies count.)
    function solveBtn(url) {
      return el("button", { type: "button", className: "tr-solve", textContent: "Solve", title: "Opens the page so you can do its check; Unitex translates again when you come back", onclick() {
        if (!window.unitexApp?.open(url)) window.open(url, "_blank", "noopener");
        addEventListener("focus", () => { try { helperCache.delete(url); } catch {} bingSession = null; cache.clear(); setTimeout(() => run(true), 300); }, { once: true });
      } });
    }
    const otherBtn = (k, label) => el("button", { type: "button", className: "tr-link", textContent: label, onclick() { engSel.value = k; store.set("unitex.translate.engine", k); paintEngine(); run(true); } });
    // reducer.ts SET_SOURCE / SET_TARGET: picking the other side's language swaps them.
    function setSource(c) {
      if (!isSource(c)) return;
      if (c === state.target) { const t = asTarget(state.source); state.target = t !== c ? t : "eo"; }
      state.source = c; state.detected = null; remember(); paintLangs(); run(true);
    }
    function setTarget(c) {
      if (!isTarget(c)) return;
      if (c === state.source) { const s = asSource(state.target); state.source = s !== c ? s : "auto"; }
      state.target = c; remember(); paintLangs(); run(true);
    }
    // reducer.ts SWITCH_LANGS
    function swap() {
      if (swapBtn.disabled) return;
      const newTarget = asTarget(state.source === "auto" && state.detected ? state.detected : state.source);
      const newSource = newTarget === state.target ? "auto" : asSource(state.target);
      const oldText = input.value, oldPron = state.info?.pronunciation || {};
      state.source = newSource; state.target = newTarget; state.detected = null;
      input.value = state.translation; state.translation = oldText; output.value = oldText;
      srcPron.textContent = oldPron.translation || ""; outPron.textContent = oldPron.query || "";
      remember(); paintLangs(); paintCount(); run(true);
    }
    async function copy() {
      if (!state.translation) return;
      try { await navigator.clipboard.writeText(state.translation); }
      catch { output.select(); try { document.execCommand("copy"); } catch {} }
      copyBtn.textContent = "✓"; copyBtn.title = "Copied!";
      setTimeout(() => { copyBtn.textContent = ""; copyBtn.append(svgIcon(ICON_COPY)); copyBtn.title = "Copy to clipboard"; }, 1500);
    }
    // Lingva's URL is /source/target/query; here the same state lives in the search box and the page address.
    function syncQuery(text) {
      if (!text || /\n/.test(text) || text.length > 300 || !host.isConnected) return;
      const q = canonicalQuery(text, state.source, state.target);
      const box = document.getElementById("q");
      if (box && document.activeElement !== box) box.value = q;
      try {
        if (/search\.html$/.test(location.pathname)) {
          const p = new URLSearchParams(location.search);
          if (p.get("q") !== q) { p.set("q", q); history.replaceState(history.state, "", location.pathname + "?" + p); }
        }
      } catch {}
    }

    let timer = 0;
    function onInput() {
      paintCount();
      clearTimeout(timer);
      if (!input.value.trim()) { clear(); return; }
      if (state.auto) timer = setTimeout(() => run(), 800);
    }
    function clear() {
      state.seq++; state.translation = ""; state.info = null; state.detected = null; state.lastKey = "";
      output.value = ""; srcPron.textContent = outPron.textContent = ""; info.textContent = ""; credit.textContent = "";
      typo.hidden = true; setLoading(false); setMsg(""); paintLangs();
    }
    function setLoading(on) { state.loading = on; spinner.hidden = !on; goBtn.disabled = on; host.querySelector(".tr-out")?.classList.toggle("tr-busy", on); paintLangs(); }

    async function run(force) {
      clearTimeout(timer);
      const text = input.value.trim();
      if (!text) { clear(); return; }
      const key = `${state.source}|${state.target}|${text}`;
      if (!force && key === state.lastKey) return;
      state.lastKey = key;
      const seq = ++state.seq;
      stopAudio(); setMsg(""); setLoading(true);
      offlineNote = t => { if (seq === state.seq) setMsg(t); };
      try {
        const res = await translate(state.source, state.target, text);
        if (seq !== state.seq) return;
        state.translation = res.translation; state.info = res.info;
        state.detected = state.source === "auto" && res.info?.detectedSource && LANGS[res.info.detectedSource] ? res.info.detectedSource : null;
        output.value = res.translation;
        const pq = res.info?.pronunciation?.query || "";
        srcPron.textContent = pq.trim().toLowerCase() === text.toLowerCase() ? "" : pq;
        outPron.textContent = res.info?.pronunciation?.translation || "";
        srcPron.title = srcPron.textContent; outPron.title = outPron.textContent;
        setMsg("");
        if (res.instead) setMsg(needsPerson(res.instead) ? "Bing wants to check you're a person, so this is Google's translation." : "Bing Translator didn't answer, so this is Google's translation.", null, ...(needsPerson(res.instead) && res.instead.solveUrl ? [solveBtn(res.instead.solveUrl)] : []));
        paintTypo(res.info?.typo);
        paintInfo(text, res.info);
        credit.textContent = res.via === "lingva" ? `Lingva Translate · ${new URL(res.instance).hostname} · translations by Google`
          : res.via === "bing" ? "Bing Translator · read through Unitex Helper"
          : res.via === "local" ? `LibreTranslate on this computer · ${res.instance}`
          : res.via === "offline" ? "Translated on this device by Firefox's open-source translator (Bergamot)" : "Google Translate";
        syncQuery(text);
      } catch (e) {
        if (seq !== state.seq) return;
        state.lastKey = "";
        output.value = ""; state.translation = ""; info.textContent = ""; credit.textContent = "";
        const eng = engSel.value;
        if (e.solveUrl && needsPerson(e)) setMsg(`${eng === "bing" ? "Bing Translator" : "Google Translate"} wants to check you're a person.`, null, solveBtn(e.solveUrl), " or ", otherBtn(eng === "bing" ? "google" : "bing", eng === "bing" ? "use Google Translate" : "use Bing Translator"));
        else if (e.kind === "nolocal") setMsg(`No LibreTranslate answered at ${localAddress()}. Clear the address above to translate on this device instead, or`, null, otherBtn("google", "use Google Translate"));
        else if (e.kind === "nooffline") setMsg(`${e.lang} isn't available offline yet (English, ${OFFLINE.slice(1).map(l => LANGS[l]).join(", ")} are).`, null, otherBtn("google", "Use Google Translate"));
        else if (e.kind === "picksource") setMsg("Pick the language you're translating from.");
        else if (e.kind === "nohelper") setMsg(eng === "bing" ? "Bing Translator is read through Unitex Helper —" : "The public Lingva translators didn't answer. Unitex Helper can translate through Google Translate instead —", { href: "install.html", text: "Install Unitex Helper" });
        else if (e.kind === "oldhelper" && e.need) setMsg(`Bing Translator needs Unitex Helper ${e.need} (you have ${helperVersion()}) —`, { href: "install.html", text: "Update Unitex Helper" });
        else if (e.kind === "oldhelper") setMsg(`The public Lingva translators didn't answer. Translating through Google needs Unitex Helper ${NEED_HELPER} (you have ${helperVersion()}) —`, { href: "install.html", text: "Update it" });
        else setMsg(`Couldn't translate right now: ${e.message || "no translator answered"}. Try again in a moment.`);
      } finally {
        if (seq === state.seq) setLoading(false);
      }
    }

    function paintTypo(t) {
      typo.textContent = "";
      typo.hidden = !t || t.trim().toLowerCase() === input.value.trim().toLowerCase();
      if (typo.hidden) return;
      typo.append("Did you mean: ", el("button", { type: "button", className: "tr-link", onclick: () => { input.value = t; paintCount(); run(true); } }, t), "?");
    }
    const wordBtn = (w, cls = "tr-chip") => el("button", { type: "button", className: cls, title: `Translate “${w}”`, onclick: () => { input.value = w; paintCount(); run(true); input.scrollIntoView({ block: "nearest", behavior: "smooth" }); } }, w);
    const section = (title, ...kids) => el("section", { className: "tr-sec" }, el("h3", { className: "tr-h" }, title), ...kids);
    function paintInfo(text, inf) {
      info.textContent = "";
      if (!inf) return;
      const sLang = LANGS[state.source === "auto" ? state.detected : state.source] || "", tLang = LANGS[state.target];
      if (inf.definitions?.length) info.append(section(`Definitions of ${text}`, ...inf.definitions.map(g => el("div", { className: "tr-group" },
        g.type ? el("div", { className: "tr-type" }, g.type) : null,
        el("ol", { className: "tr-defs" }, ...g.list.map(d => el("li", {},
          d.field ? el("span", { className: "tr-field" }, d.field) : null,
          el("div", { className: "tr-def" }, d.definition),
          d.example ? el("div", { className: "tr-ex" }, "“", boldText(d.example), "”") : null,
          d.synonyms?.length ? el("div", { className: "tr-syns" }, el("span", { className: "tr-syn-l" }, "Synonyms:"), ...d.synonyms.slice(0, 12).map(s => wordBtn(s))) : null)))))));
      if (inf.examples?.length) info.append(section(`Examples of ${text}`, el("ul", { className: "tr-exs" }, ...inf.examples.map(e => el("li", {}, boldText(e))))));
      if (inf.similar?.length) info.append(section("See also", el("div", { className: "tr-syns" }, ...inf.similar.map(s => wordBtn(s)))));
      if (inf.extraTranslations?.length) info.append(section(`Translations of ${text}${sLang && tLang ? ` (${sLang} → ${tLang})` : ""}`,
        ...inf.extraTranslations.map(g => el("div", { className: "tr-group" },
          g.type ? el("div", { className: "tr-type" }, g.type) : null,
          el("div", { className: "tr-table" }, ...g.list.map(x => el("div", { className: "tr-row" },
            el("div", { className: "tr-word" }, x.article ? el("span", { className: "tr-art" }, x.article + " ") : null, x.word),
            el("div", { className: "tr-means" }, ...(x.meanings || []).map(m => wordBtn(m, "tr-mean"))),
            frequency(x.frequency))))))));
    }
    function frequency(f) {
      if (typeof f !== "number") return el("span", { className: "tr-freq" });
      const n = Math.max(1, Math.min(3, Math.round(f)));
      const box = el("span", { className: "tr-freq", title: ["", "Uncommon translation", "Less common translation", "Common translation"][n] });
      for (let i = 1; i <= 3; i++) box.append(el("i", { className: i <= n ? "tr-f-on" : "" }));
      return box;
    }

    input.addEventListener("input", onInput);
    input.addEventListener("keydown", e => {
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); run(true); }
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && /^[sf]$/i.test(e.key)) { e.preventDefault(); swap(); }
    });
    paintLangs(); paintCount();
    if (state.text) run(true);
    else setTimeout(() => { if (host.isConnected && !document.activeElement?.matches?.("input,textarea")) input.focus({ preventScroll: true }); }, 0);
  }

  window.renderTranslateTab = renderTranslateTab;
})();
