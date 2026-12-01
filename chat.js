// Port of LibreChat (github.com/danny-avila/LibreChat, MIT) to Unitex.
// The AI area as a LibreChat-style chat: conversation sidebar (grouped by date, search, rename, archive, delete),
// endpoint/model selector, markdown messages with code blocks, edit & resubmit, regenerate, message branches (< 1/2 >),
// stop, presets, per-conversation settings, export, and the landing greeting with starters.
// Endpoints: "Unitex AI" (ai.js: Google AI Overview / Bing Copilot / Brave through Unitex Helper, or a model on this computer;
// no key) and "your own key" endpoints called straight from the browser: OpenAI, OpenAI-compatible custom endpoints,
// Anthropic and Google Gemini. Keys stay in this browser's localStorage.
// Exports only window.renderLibreChat(query, host, results).
(() => {
  "use strict";

  // ---------- small helpers ----------
  const NS = "unitex.lc.";
  const ls = {
    get(k, d) { try { const v = localStorage.getItem(NS + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem(NS + k, JSON.stringify(v)); } catch {} },
  };
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
  const ROOT = "00000000-0000-0000-0000-000000000000"; // LibreChat's NO_PARENT
  // ai.js and helper.js are classic scripts: their top-level names are shared, but not on window.
  const GLOBALS = {
    ONLINE_AIS: () => typeof ONLINE_AIS === "undefined" ? undefined : ONLINE_AIS,
    AI_MODELS: () => typeof AI_MODELS === "undefined" ? undefined : AI_MODELS,
    runAi: () => typeof runAi === "undefined" ? undefined : runAi,
    aiChain: () => typeof aiChain === "undefined" ? undefined : aiChain,
    chosenAi: () => typeof chosenAi === "undefined" ? undefined : chosenAi,
    aiName: () => typeof aiName === "undefined" ? undefined : aiName,
    helperVersion: () => typeof helperVersion === "undefined" ? undefined : helperVersion,
  };
  const glob = name => { try { return GLOBALS[name](); } catch { return undefined; } };
  const hostOf = u => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return ""; } };
  const clip = (s, n) => (s && s.length > n ? s.slice(0, n).replace(/\s+\S*$/, "") + "…" : s || "");

  function h(tag, props, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k.startsWith("on") && typeof v === "function") n.addEventListener(k.slice(2), v);
      else if (k === "className" || k === "textContent" || k === "value" || k === "checked" || k === "disabled" || k === "hidden" || k === "type" || k === "placeholder" || k === "title" || k === "rows" || k === "href" || k === "download") n[k] = v;
      else if (k === "html") n.innerHTML = v; // only ever used with this file's own SVG constants
      else n.setAttribute(k, v === true ? "" : v);
    }
    for (const kid of kids.flat(Infinity)) if (kid !== null && kid !== undefined && kid !== false && kid !== "") n.append(kid);
    return n;
  }

  // Icons (lucide-style strokes), as constants only.
  const P = {
    plus: '<path d="M12 5v14M5 12h14"/>',
    sidebar: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
    regen: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>',
    left: '<path d="m15 18-6-6 6-6"/>',
    right: '<path d="m9 18 6-6-6-6"/>',
    down: '<path d="m6 9 6 6 6-6"/>',
    stop: '<rect x="7" y="7" width="10" height="10" rx="1.5" fill="currentColor"/>',
    send: '<path d="M12 19V5M5 12l7-7 7 7"/>',
    sliders: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>',
    download: '<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>',
    trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>',
    archive: '<rect x="3" y="4" width="18" height="4" rx="1"/><path d="M5 8v11h14V8M10 12h4"/>',
    unarchive: '<rect x="3" y="4" width="18" height="4" rx="1"/><path d="M5 8v11h14V8M12 17v-6M9.5 13.5 12 11l2.5 2.5"/>',
    more: '<circle cx="5" cy="12" r="1.3" fill="currentColor"/><circle cx="12" cy="12" r="1.3" fill="currentColor"/><circle cx="19" cy="12" r="1.3" fill="currentColor"/>',
    key: '<circle cx="7.5" cy="15.5" r="4.5"/><path d="m10.7 12.3 9.3-9.3M17 6l3 3M15 8l2 2"/>',
    x: '<path d="M18 6 6 18M6 6l12 12"/>',
    preset: '<path d="M19 21 12 16 5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2Z"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    arrowDown: '<path d="M12 5v14M5 12l7 7 7-7"/>',
  };
  const icon = (name, size = 18) => h("span", { className: "lc-ic", "aria-hidden": "true", html: `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${P[name]}</svg>` });
  const iconBtn = (name, label, onclick, extra = "") => h("button", { type: "button", className: "lc-ibtn " + extra, title: label, "aria-label": label, onclick }, icon(name));

  // ---------- storage (IndexedDB, falling back to localStorage) ----------
  const DB = {
    db: null, mode: "idb",
    open() {
      if (this.ready) return this.ready;
      this.ready = new Promise(resolve => {
        try {
          const req = indexedDB.open("unitex-librechat", 1);
          req.onupgradeneeded = () => req.result.createObjectStore("convos", { keyPath: "id" });
          req.onsuccess = () => { this.db = req.result; resolve(); };
          req.onerror = req.onblocked = () => { this.mode = "ls"; resolve(); };
        } catch { this.mode = "ls"; resolve(); }
      });
      return this.ready;
    },
    tx(mode, fn) {
      return new Promise((resolve, reject) => {
        const t = this.db.transaction("convos", mode), st = t.objectStore("convos");
        const r = fn(st);
        t.oncomplete = () => resolve(r && r.result);
        t.onerror = () => reject(t.error);
      });
    },
    async all() {
      await this.open();
      if (this.mode === "ls") return ls.get("convos", []);
      try { return (await this.tx("readonly", st => st.getAll())) || []; } catch { this.mode = "ls"; return ls.get("convos", []); }
    },
    async put(c) {
      await this.open();
      const plain = JSON.parse(JSON.stringify(c));
      if (this.mode === "ls") { ls.set("convos", [plain, ...ls.get("convos", []).filter(x => x.id !== c.id)].slice(0, 200)); return; }
      try { await this.tx("readwrite", st => st.put(plain)); } catch {}
    },
    async del(id) {
      await this.open();
      if (this.mode === "ls") { ls.set("convos", ls.get("convos", []).filter(x => x.id !== id)); return; }
      try { await this.tx("readwrite", st => st.delete(id)); } catch {}
    },
  };

  // ---------- endpoints ----------
  const ANTHROPIC_MODELS = ["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5"];
  const OPENAI_MODELS = ["gpt-5", "gpt-5-mini", "gpt-5-nano", "gpt-4.1", "gpt-4o"];
  const GOOGLE_MODELS = ["gemini-2.5-pro", "gemini-2.5-flash", "gemini-2.5-flash-lite"];
  const BASE = {
    unitex: { name: "Unitex AI", letter: "U", keyless: true, note: "No key needed. Google's AI answer through Unitex Helper, or an AI on this computer." },
    openAI: { name: "OpenAI", letter: "O", base: "https://api.openai.com/v1", models: OPENAI_MODELS, keyHost: "api.openai.com", keyHint: "sk-…" },
    anthropic: { name: "Anthropic", letter: "A", models: ANTHROPIC_MODELS, keyHost: "api.anthropic.com", keyHint: "sk-ant-…" },
    google: { name: "Google", letter: "G", models: GOOGLE_MODELS, keyHost: "generativelanguage.googleapis.com", keyHint: "AIza…" },
  };
  const customs = () => ls.get("custom", []); // [{ id, name, baseURL, models: [] }]
  const endpointIds = () => ["unitex", "openAI", "anthropic", "google", ...customs().map(c => "c:" + c.id)];
  function endpoint(id) {
    if (BASE[id]) return { id, kind: id, ...BASE[id] };
    const c = id && id.startsWith("c:") && customs().find(x => "c:" + x.id === id);
    if (c) return { id, kind: "custom", name: c.name, letter: (c.name[0] || "C").toUpperCase(), base: c.baseURL.replace(/\/+$/, ""), models: c.models, keyHost: hostOf(c.baseURL) };
    return null;
  }
  const keys = () => ls.get("keys", {});
  const keyFor = id => keys()[id] || "";
  const setKey = (id, k) => { const all = keys(); if (k) all[id] = k; else delete all[id]; ls.set("keys", all); };

  function unitexModels() {
    const online = glob("ONLINE_AIS") || [], local = glob("AI_MODELS") || [];
    return [{ id: "auto", name: "Auto", note: "the AI picked in Settings, with back-ups" },
      ...online.map(e => ({ id: e.id, name: e.name, note: e.note + " · needs Unitex Helper" })),
      ...local.map(m => ({ id: m.id, name: m.name, note: m.note + " · on this computer" }))];
  }
  function modelsOf(epId) {
    const ep = endpoint(epId);
    if (!ep) return [];
    if (ep.kind === "unitex") return unitexModels();
    const fetched = ls.get("models." + epId, null);
    const list = [...new Set([...(ep.models || []), ...(fetched || [])])];
    return list.map(id => ({ id, name: id }));
  }
  const modelName = (epId, model) => (modelsOf(epId).find(m => m.id === model) || {}).name || model;
  const defaultModel = epId => (modelsOf(epId)[0] || {}).id || "";

  // ---------- conversations & the message tree ----------
  const S = { convos: [], cur: null, busy: null, search: "", showArchived: false, panel: false, menu: null,
    navOpen: ls.get("navOpen", window.innerWidth >= 768), loaded: false, query: "", results: [], root: null, renamingId: null, editingId: null, atBottom: true };

  function newConv(from = {}) {
    const last = ls.get("last", {});
    const epId = endpoint(from.endpoint) ? from.endpoint : endpoint(last.endpoint) ? last.endpoint : "unitex";
    return { id: uid(), title: "New chat", endpoint: epId, model: from.model || (epId === last.endpoint && last.model) || defaultModel(epId),
      instructions: from.instructions ?? "", temperature: from.temperature ?? null, useResults: from.useResults ?? true,
      createdAt: Date.now(), updatedAt: Date.now(), archived: false, messages: [], current: {}, query: "" };
  }
  const children = (c, pid) => c.messages.filter(m => m.parentId === pid).sort((a, b) => a.createdAt - b.createdAt);
  function activePath(c) {
    const out = [];
    let pid = ROOT;
    for (let guard = 0; guard < 10000; guard++) {
      const kids = children(c, pid);
      if (!kids.length) break;
      const sel = kids.find(k => k.id === c.current[pid]) || kids[kids.length - 1];
      out.push(sel);
      pid = sel.id;
    }
    return out;
  }
  function pathTo(c, id) {
    const out = [];
    let m = c.messages.find(x => x.id === id);
    while (m) { out.unshift(m); m = c.messages.find(x => x.id === m.parentId); }
    return out;
  }
  async function save(c) {
    if (!c.messages.length) return;
    if (!S.convos.includes(c)) S.convos.unshift(c);
    await DB.put(c);
  }

  // ---------- search results as context ----------
  const resultCtx = () => (S.results || []).filter(r => r && r.title && r.url).slice(0, 10).map((r, i) => ({
    n: i + 1, title: String(r.title).replace(/<[^>]+>/g, "").trim(), url: r.url, site: hostOf(r.url),
    text: clip(String(r.snippet || r.description || "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim(), 320) }));
  function systemText(c, forQuery) {
    const parts = [];
    if (c.instructions && c.instructions.trim()) parts.push(c.instructions.trim());
    const ctx = c.useResults ? resultCtx() : [];
    if (ctx.length) parts.push(`Web search results for "${forQuery || S.query}" (cite the ones you use like [1] or [2]; ignore them if they don't help):\n` +
      ctx.map(x => `[${x.n}] ${x.title} (${x.site}): ${x.text}`).join("\n"));
    return parts.join("\n\n");
  }

  // ---------- streaming (Server-Sent Events) ----------
  async function* sse(res) {
    const reader = res.body.getReader(), dec = new TextDecoder();
    let buf = "";
    const parse = chunk => {
      let event = "message"; const data = [];
      for (const line of chunk.split(/\r?\n/)) {
        if (line.startsWith("event:")) event = line.slice(6).trim();
        else if (line.startsWith("data:")) data.push(line.slice(5).replace(/^ /, ""));
      }
      return { event, data: data.join("\n") };
    };
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let m;
      while ((m = buf.match(/\r?\n\r?\n/))) {
        const chunk = buf.slice(0, m.index);
        buf = buf.slice(m.index + m[0].length);
        if (chunk.trim()) yield parse(chunk);
      }
    }
    if (buf.trim()) yield parse(buf);
  }
  async function httpError(res, epName) {
    let msg = "";
    try { const t = await res.text(); try { const j = JSON.parse(t); msg = j.error?.message || j.message || (typeof j.error === "string" ? j.error : "") || t; } catch { msg = t; } } catch {}
    const e = new Error(`${epName} said ${res.status}${msg ? ": " + clip(msg, 300) : ""}`);
    e.status = res.status;
    if (res.status === 401 || res.status === 403) e.needsKey = true;
    return e;
  }
  const json = obj => JSON.stringify(obj);
  const netError = (e, ep) => {
    if (e.name === "AbortError") return e;
    const x = new Error(`Couldn't reach ${ep.keyHost || ep.name} (${e.message}). Check the address and your connection; the server must allow requests from web pages (CORS).`);
    return x;
  };

  // OpenAI and OpenAI-compatible: POST {base}/chat/completions, stream: true.
  async function runOpenAI(ep, c, path, signal, onText) {
    const key = keyFor(ep.id);
    if (!key && ep.kind === "openAI") throw Object.assign(new Error("Add your OpenAI API key to use OpenAI."), { needsKey: true });
    const sys = systemText(c);
    const body = { model: c.model, stream: true, messages: [...(sys ? [{ role: "system", content: sys }] : []), ...path.map(m => ({ role: m.role, content: m.text }))] };
    if (c.temperature !== null && c.temperature !== undefined) body.temperature = c.temperature;
    let res;
    try {
      res = await fetch(ep.base + "/chat/completions", { method: "POST", signal, body: json(body),
        headers: { "Content-Type": "application/json", ...(key ? { Authorization: "Bearer " + key } : {}) } });
    } catch (e) { throw netError(e, ep); }
    if (!res.ok) throw await httpError(res, ep.name);
    let out = "";
    if (!/event-stream/.test(res.headers.get("content-type") || "") && res.headers.get("content-type")) {
      const j = await res.json(); out = j.choices?.[0]?.message?.content || ""; onText(out); return out;
    }
    for await (const ev of sse(res)) {
      if (ev.data === "[DONE]") break;
      let j; try { j = JSON.parse(ev.data); } catch { continue; }
      if (j.error) throw new Error(`${ep.name}: ${j.error.message || j.error}`);
      const d = j.choices?.[0]?.delta?.content;
      if (d) { out += d; onText(out); }
    }
    return out;
  }

  // Anthropic Messages API, straight from the browser.
  const NEW_CLAUDE = /^claude-(fable|mythos|opus-5|sonnet-5|haiku-5|opus-4-[678]|sonnet-4-6)/;
  const FALLBACK_CLAUDE = /^claude-(opus-5-5|sonnet-5-5|opus-5|fable-5)/;
  async function runAnthropic(ep, c, path, signal, onText, useFallbacks = true) {
    const key = keyFor("anthropic");
    if (!key) throw Object.assign(new Error("Add your Anthropic API key to use Claude."), { needsKey: true });
    const sys = systemText(c);
    const body = { model: c.model, max_tokens: NEW_CLAUDE.test(c.model) ? 64000 : 8192, stream: true,
      messages: path.map(m => ({ role: m.role, content: m.text })) };
    if (sys) body.system = sys;
    // Claude's newest models set their own sampling and reject temperature.
    if (!NEW_CLAUDE.test(c.model) && c.temperature !== null && c.temperature !== undefined) body.temperature = Math.min(1, c.temperature);
    const headers = { "Content-Type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01", "anthropic-dangerous-direct-browser-access": "true" };
    if (useFallbacks && FALLBACK_CLAUDE.test(c.model)) { body.fallbacks = "default"; headers["anthropic-beta"] = "server-side-fallback-2026-07-01"; }
    let res;
    try { res = await fetch("https://api.anthropic.com/v1/messages", { method: "POST", signal, headers, body: json(body) }); }
    catch (e) { throw netError(e, ep); }
    if (!res.ok) {
      const err = await httpError(res, ep.name);
      if (useFallbacks && body.fallbacks && res.status === 400 && /fallback|beta/i.test(err.message)) return runAnthropic(ep, c, path, signal, onText, false);
      throw err;
    }
    let out = "", stop = "";
    for await (const ev of sse(res)) {
      let j; try { j = JSON.parse(ev.data); } catch { continue; }
      if (j.type === "error" || ev.event === "error") throw new Error(`Anthropic: ${j.error?.message || "stream error"}`);
      if (j.type === "content_block_delta" && j.delta?.type === "text_delta") { out += j.delta.text; onText(out); }
      if (j.type === "message_delta" && j.delta?.stop_reason) stop = j.delta.stop_reason;
    }
    if (stop === "refusal") { out += (out ? "\n\n" : "") + "_Claude declined to answer this._"; onText(out); }
    else if (stop === "max_tokens") { out += "\n\n_(The answer hit the length limit.)_"; onText(out); }
    return out;
  }

  // Google Gemini: streamGenerateContent with alt=sse.
  async function runGoogle(ep, c, path, signal, onText) {
    const key = keyFor("google");
    if (!key) throw Object.assign(new Error("Add your Google AI Studio API key to use Gemini."), { needsKey: true });
    const sys = systemText(c);
    const body = { contents: path.map(m => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.text }] })) };
    if (sys) body.systemInstruction = { parts: [{ text: sys }] };
    if (c.temperature !== null && c.temperature !== undefined) body.generationConfig = { temperature: c.temperature };
    let res;
    try {
      res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(c.model)}:streamGenerateContent?alt=sse`,
        { method: "POST", signal, headers: { "Content-Type": "application/json", "x-goog-api-key": key }, body: json(body) });
    } catch (e) { throw netError(e, ep); }
    if (!res.ok) throw await httpError(res, ep.name);
    let out = "", blocked = "";
    for await (const ev of sse(res)) {
      let j; try { j = JSON.parse(ev.data); } catch { continue; }
      if (j.error) throw new Error(`Google: ${j.error.message}`);
      if (j.promptFeedback?.blockReason) blocked = j.promptFeedback.blockReason;
      const t = (j.candidates?.[0]?.content?.parts || []).filter(p => !p.thought).map(p => p.text || "").join("");
      if (t) { out += t; onText(out); }
    }
    if (!out && blocked) throw new Error(`Gemini blocked this prompt (${blocked}).`);
    return out;
  }

  // Unitex AI: ai.js's answer functions (runAi / aiChain), exactly as its AI tab calls them.
  async function runUnitex(ep, c, path, signal, onText, onStatus) {
    const runAi = glob("runAi"), aiChain = glob("aiChain"), chosenAi = glob("chosenAi"), aiName = glob("aiName");
    if (typeof runAi !== "function") throw new Error("Unitex AI isn't loaded on this page.");
    const question = path[path.length - 1].text;
    const first = (path.find(m => m.role === "user") || {}).text || question;
    // Google/Bing/Brave answer one search at a time: a short follow-up keeps the topic, as ai.js does.
    const asked = path.length === 1 || question.trim().split(/\s+/).length >= 4 || question.toLowerCase().includes(first.toLowerCase()) ? question : `${first} ${question}`;
    const sys = systemText(c, first);
    const messages = [{ role: "system", content: "You are Unitex, a helpful assistant. Be clear and concise." + (sys ? "\n\n" + sys : "") }, ...path.map(m => ({ role: m.role, content: m.text }))];
    let chain = [c.model];
    if (c.model === "auto" || !c.model) {
      if (typeof aiChain !== "function") throw new Error("Unitex AI isn't loaded on this page.");
      chain = (await aiChain(typeof chosenAi === "function" ? chosenAi() : "google")).chain;
    }
    if (!chain.length) {
      const hv = glob("helperVersion");
      throw Object.assign(new Error(typeof hv === "function" && hv() ? "No AI can answer here right now. Pick another model above." : "Unitex AI needs Unitex Helper, or an AI on this computer."), { needsHelper: !(typeof hv === "function" && hv()) });
    }
    let last;
    for (const id of chain) {
      if (signal.aborted) break;
      const name = typeof aiName === "function" ? aiName(id) : id;
      onStatus({ model: name, text: `Asking ${name}…` });
      try {
        const text = await runAi(id, asked, messages, t => { if (!signal.aborted) onText(t); }, (v, t) => onStatus({ progress: v, text: t }));
        if (signal.aborted) return "";
        if (!String(text || "").trim()) throw new Error(`${name} wrote nothing`);
        onStatus({ model: name, text: "" });
        return text;
      } catch (e) {
        last = e;
        if (/needs Unitex Helper/i.test(e.message)) e.needsHelper = true;
      }
    }
    throw last || new Error("No answer this time.");
  }

  function generate(c, path, signal, onText, onStatus) {
    const ep = endpoint(c.endpoint);
    if (!ep) throw new Error("This endpoint no longer exists. Pick another one above.");
    if (ep.kind === "unitex") return runUnitex(ep, c, path, signal, onText, onStatus);
    if (ep.kind === "anthropic") return runAnthropic(ep, c, path, signal, onText);
    if (ep.kind === "google") return runGoogle(ep, c, path, signal, onText);
    return runOpenAI(ep, c, path, signal, onText);
  }

  // Lists the models an endpoint offers, with the user's key.
  async function fetchModels(epId) {
    const ep = endpoint(epId), key = keyFor(epId);
    let ids = [];
    if (ep.kind === "anthropic") {
      const r = await fetch("https://api.anthropic.com/v1/models?limit=100", { headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "anthropic-dangerous-direct-browser-access": "true" } });
      if (!r.ok) throw await httpError(r, ep.name);
      ids = ((await r.json()).data || []).map(m => m.id);
    } else if (ep.kind === "google") {
      const r = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=200", { headers: { "x-goog-api-key": key } });
      if (!r.ok) throw await httpError(r, ep.name);
      ids = ((await r.json()).models || []).filter(m => (m.supportedGenerationMethods || []).includes("generateContent")).map(m => m.name.replace(/^models\//, ""));
    } else {
      const r = await fetch(ep.base + "/models", { headers: key ? { Authorization: "Bearer " + key } : {} });
      if (!r.ok) throw await httpError(r, ep.name);
      ids = ((await r.json()).data || []).map(m => m.id);
      if (ep.kind === "openAI") ids = ids.filter(id => /^(gpt|o\d|chatgpt)/.test(id) && !/(audio|realtime|tts|transcribe|image|search)/.test(id));
    }
    ids.sort();
    ls.set("models." + epId, ids);
    return ids;
  }

  // ---------- markdown ----------
  const KW = "abstract|and|as|async|await|break|case|catch|class|const|continue|def|default|defer|del|do|elif|else|enum|except|export|extends|false|final|finally|fn|for|from|func|function|go|if|impl|import|in|interface|is|lambda|let|loop|match|mod|module|mut|new|nil|None|not|null|or|package|pass|private|protected|pub|public|raise|return|self|static|struct|super|switch|this|throw|throws|trait|True|true|False|try|type|typeof|undefined|use|var|void|where|while|with|yield|SELECT|FROM|WHERE|INSERT|UPDATE|DELETE|JOIN|ON|GROUP|ORDER|BY|LIMIT|AND|OR|NOT|CREATE|TABLE";
  const HASH_LANGS = /^(py|python|sh|bash|shell|zsh|console|rb|ruby|ya?ml|toml|r|perl|ps1|powershell|dockerfile|make|makefile|conf|ini)$/i;
  function highlight(code, lang) {
    const hash = HASH_LANGS.test(lang || "");
    const re = new RegExp(String.raw`(\/\*[\s\S]*?\*\/|\/\/[^\n]*` + (hash ? String.raw`|#[^\n]*` : "") +
      String.raw`)|("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|\x60(?:\\.|[^\x60\\])*\x60)|(\b\d+(?:\.\d+)?\b)|\b(${KW})\b`, "g");
    const frag = document.createDocumentFragment();
    let i = 0, m;
    while ((m = re.exec(code))) {
      if (m.index > i) frag.append(code.slice(i, m.index));
      const cls = m[1] ? "com" : m[2] ? "str" : m[3] ? "num" : "kw";
      frag.append(h("span", { className: "lc-tk-" + cls, textContent: m[0] }));
      i = m.index + m[0].length;
      if (!m[0].length) re.lastIndex++;
    }
    frag.append(code.slice(i));
    return frag;
  }

  function copyText(text, btn) {
    const done = () => { if (!btn) return; btn.classList.add("lc-copied"); const was = btn.title; btn.title = "Copied"; setTimeout(() => { btn.classList.remove("lc-copied"); btn.title = was; }, 1400); };
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(text).then(done, () => fallbackCopy(text, done));
    else fallbackCopy(text, done);
  }
  function fallbackCopy(text, done) {
    const t = h("textarea", { value: text, style: "position:fixed;opacity:0" });
    document.body.append(t); t.select();
    try { document.execCommand("copy"); done(); } catch {}
    t.remove();
  }

  const INLINE = /(`+)([\s\S]*?[^`])\1(?!`)|\*\*([\s\S]+?)\*\*|__([^_][\s\S]*?)__|~~([\s\S]+?)~~|\*([^*\s](?:[^*]*[^*\s])?)\*|(^|[^\w])_([^_\s](?:[^_]*[^_\s])?)_(?![\w])|\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)|\[(\d+(?:\s*,\s*\d+)*)\]|(https?:\/\/[^\s<>()\[\]]+[^\s<>()\[\].,;:!?'"])/g;
  function inline(text, ctx) {
    const out = [];
    let i = 0, m;
    const re = new RegExp(INLINE.source, "g");
    while ((m = re.exec(text))) {
      let start = m.index;
      if (m[7] !== undefined) { start += m[7].length; }
      if (start > i) out.push(text.slice(i, start));
      if (m[1]) out.push(h("code", { className: "lc-icode", textContent: m[2] }));
      else if (m[3] !== undefined) out.push(h("strong", {}, inline(m[3], ctx)));
      else if (m[4] !== undefined) out.push(h("strong", {}, inline(m[4], ctx)));
      else if (m[5] !== undefined) out.push(h("del", {}, inline(m[5], ctx)));
      else if (m[6] !== undefined) out.push(h("em", {}, inline(m[6], ctx)));
      else if (m[8] !== undefined) out.push(h("em", {}, inline(m[8], ctx)));
      else if (m[9] !== undefined) out.push(h("a", { href: m[10], rel: "noopener noreferrer", target: "_blank" }, inline(m[9], ctx)));
      else if (m[11] !== undefined) {
        for (const n of m[11].split(/\s*,\s*/)) {
          const c = ctx.find(x => x.n === +n);
          out.push(c ? h("a", { className: "lc-cite", href: c.url, rel: "noopener", target: "_blank", title: `${c.title} (${c.site})`, textContent: n }) : `[${n}]`);
        }
      } else if (m[12]) out.push(h("a", { href: m[12], rel: "noopener noreferrer", target: "_blank", textContent: m[12] }));
      i = m.index + m[0].length;
    }
    if (i < text.length) out.push(text.slice(i));
    return out;
  }

  function codeBlock(code, lang) {
    const btn = h("button", { type: "button", className: "lc-code-copy", title: "Copy code" }, icon("copy", 14), h("span", { textContent: "Copy code" }));
    btn.onclick = () => copyText(code, btn);
    return h("div", { className: "lc-code" },
      h("div", { className: "lc-code-head" }, h("span", { textContent: lang || "code" }), btn),
      h("pre", {}, h("code", {}, highlight(code, lang))));
  }

  function markdown(src, ctx = []) {
    const root = h("div", { className: "lc-md" });
    const lines = String(src || "").replace(/\r\n?/g, "\n").split("\n");
    let para = [];
    const flush = () => {
      if (!para.length) return;
      const p = h("p");
      para.forEach((l, k) => { if (k) p.append(h("br")); p.append(...inline(l, ctx)); });
      root.append(p); para = [];
    };
    const isTableSep = l => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l);
    const cells = l => l.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map(x => x.trim());
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const fence = line.match(/^\s*(```+|~~~+)\s*([\w#+.-]*)/);
      if (fence) {
        flush();
        const body = [];
        i++;
        while (i < lines.length && !lines[i].trim().startsWith(fence[1])) body.push(lines[i++]);
        root.append(codeBlock(body.join("\n"), fence[2]));
        continue;
      }
      if (!line.trim()) { flush(); continue; }
      const head = line.match(/^\s*(#{1,6})\s+(.*?)\s*#*\s*$/);
      if (head) { flush(); root.append(h("h" + Math.min(6, head[1].length + 1), {}, inline(head[2], ctx))); continue; }
      if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) { flush(); root.append(h("hr")); continue; }
      if (/^\s*>/.test(line)) {
        flush();
        const body = [];
        while (i < lines.length && /^\s*>/.test(lines[i])) body.push(lines[i++].replace(/^\s*>\s?/, ""));
        i--;
        root.append(h("blockquote", {}, markdown(body.join("\n"), ctx)));
        continue;
      }
      if (line.includes("|") && i + 1 < lines.length && isTableSep(lines[i + 1])) {
        flush();
        const head = cells(line);
        i += 2;
        const rows = [];
        while (i < lines.length && lines[i].includes("|") && lines[i].trim()) rows.push(cells(lines[i++]));
        i--;
        root.append(h("div", { className: "lc-table" }, h("table", {},
          h("thead", {}, h("tr", {}, head.map(x => h("th", {}, inline(x, ctx))))),
          h("tbody", {}, rows.map(r => h("tr", {}, head.map((_, k) => h("td", {}, inline(r[k] || "", ctx)))))))));
        continue;
      }
      const item = line.match(/^(\s*)([-*+•]|\d+[.)])\s+(.*)$/);
      if (item) {
        flush();
        // A list, nested by indentation.
        const stack = [];
        let lastLi = null;
        while (i < lines.length) {
          const it = lines[i].match(/^(\s*)([-*+•]|\d+[.)])\s+(.*)$/);
          if (!it) {
            if (lines[i].trim() && /^\s{2,}/.test(lines[i]) && lastLi) { lastLi.append(h("br"), ...inline(lines[i].trim(), ctx)); i++; continue; }
            break;
          }
          const indent = it[1].replace(/\t/g, "    ").length, ordered = /\d/.test(it[2]);
          while (stack.length && indent < stack[stack.length - 1].indent) stack.pop();
          let top = stack[stack.length - 1];
          if (!top || indent > top.indent) {
            const list = h(ordered ? "ol" : "ul", ordered && parseInt(it[2], 10) !== 1 ? { start: parseInt(it[2], 10) } : {});
            if (top && lastLi) lastLi.append(list); else root.append(list);
            stack.push(top = { indent, list });
          }
          lastLi = h("li", {}, inline(it[3], ctx));
          top.list.append(lastLi);
          i++;
        }
        i--;
        continue;
      }
      para.push(line.trim());
    }
    flush();
    return root;
  }

  // ---------- greeting (LibreChat's time-of-day greetings) ----------
  function greeting() {
    const hr = new Date().getHours();
    const slots = hr < 4 || hr >= 22 ? ["Up late?", "Still up?", "What shall we think through?"]
      : hr < 7 ? ["Early bird or night owl?", "Still up, or up already?", "Up before the sun", "Hey, early bird"]
      : hr < 12 ? ["Good morning", "What's the first move?", "Ready when you are"]
      : hr < 17 ? ["Good afternoon", "How's the day going?", "What are we working on?"]
      : ["Good evening", "Winding down?", "What's left on the list?"];
    return slots[(new Date().getDate() + hr) % slots.length];
  }
  function starters() {
    const q = S.query.trim();
    if (q) return [`Explain ${q} simply`, `Summarise what the search results say about ${q}`, `What are the pros and cons of ${q}?`, `What should I know before I start with ${q}?`];
    return ["Explain quantum computing in simple terms", "Write a short, friendly email asking for a day off", "Give me ideas for a quick weeknight dinner", "How do I make a good first impression at a new job?"];
  }

  // ---------- rendering ----------
  const DAY = 86400000;
  function groupName(t) {
    const now = new Date(), start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    if (t >= start) return "Today";
    if (t >= start - DAY) return "Yesterday";
    if (t >= now - 7 * DAY) return "Previous 7 days";
    if (t >= now - 30 * DAY) return "Previous 30 days";
    const d = new Date(t);
    if (d.getFullYear() === now.getFullYear()) return d.toLocaleString("en", { month: "long" });
    return String(d.getFullYear());
  }
  const isPhone = () => window.innerWidth < 768;
  const q = sel => S.root && S.root.querySelector(sel);

  function avatar(epId, user) {
    if (user) return h("span", { className: "lc-av lc-av-user" }, icon("user", 16));
    const ep = endpoint(epId) || { kind: "custom", letter: "?" };
    return h("span", { className: "lc-av lc-av-" + ep.kind, textContent: ep.letter });
  }

  function render() {
    if (!S.root || !S.root.isConnected) return;
    S.root.classList.toggle("lc-nav-open", !!S.navOpen);
    S.root.classList.toggle("lc-panel-open", !!S.panel);
    renderNav(); renderHeader(); renderBody(); renderComposer(); renderPanel();
  }

  // Left sidebar: New chat, search, conversations by date, archived chats.
  function renderNav() {
    const nav = q(".lc-nav");
    const needle = S.search.trim().toLowerCase();
    const match = c => !needle || c.title.toLowerCase().includes(needle) || c.messages.some(m => m.text.toLowerCase().includes(needle));
    const list = S.convos.filter(c => c.messages.length && !!c.archived === !!S.showArchived && match(c)).sort((a, b) => b.updatedAt - a.updatedAt);
    const groups = [];
    for (const c of list) {
      const g = groupName(c.updatedAt);
      let grp = groups.find(x => x.name === g);
      if (!grp) groups.push(grp = { name: g, items: [] });
      grp.items.push(c);
    }
    const searchIn = h("input", { type: "search", className: "lc-nav-search", placeholder: "Search messages", "aria-label": "Search conversations", value: S.search });
    searchIn.oninput = () => { S.search = searchIn.value; const pos = searchIn.selectionStart; renderNav(); const n = q(".lc-nav-search"); n.focus(); try { n.setSelectionRange(pos, pos); } catch {} };
    const archivedCount = S.convos.filter(c => c.archived && c.messages.length).length;
    nav.replaceChildren(...[
      h("div", { className: "lc-nav-top" },
        iconBtn("sidebar", "Close sidebar", () => setNav(false)),
        iconBtn("plus", "New chat", () => newChat(), "lc-nav-new")),
      h("button", { type: "button", className: "lc-new-chat", onclick: () => newChat() }, avatar("unitex"), h("span", { textContent: "New chat" }), icon("edit", 16)),
      h("label", { className: "lc-nav-search-box" }, icon("search", 16), searchIn),
      S.showArchived && h("div", { className: "lc-nav-archived-head" }, h("b", { textContent: "Archived chats" }), h("button", { type: "button", className: "lc-link", textContent: "Back", onclick() { S.showArchived = false; renderNav(); } })),
      h("nav", { className: "lc-convos", "aria-label": "Conversations" },
        groups.length ? groups.map(g => h("div", { className: "lc-group" }, h("div", { className: "lc-group-name", textContent: g.name }), g.items.map(convoItem)))
          : h("p", { className: "lc-empty", textContent: needle ? "No conversations match." : S.showArchived ? "No archived chats." : "Your chats show up here." })),
      h("div", { className: "lc-nav-foot" },
        !S.showArchived && archivedCount > 0 && h("button", { type: "button", className: "lc-nav-foot-btn", onclick() { S.showArchived = true; renderNav(); } }, icon("archive", 16), h("span", { textContent: `Archived chats (${archivedCount})` })),
        h("button", { type: "button", className: "lc-nav-foot-btn", onclick: () => keyDialog() }, icon("key", 16), h("span", { textContent: "API keys" })))].filter(Boolean));
  }

  function convoItem(c) {
    const active = S.cur && S.cur.id === c.id;
    if (S.renamingId === c.id) {
      const input = h("input", { className: "lc-rename", value: c.title, "aria-label": "Rename conversation" });
      const done = ok => { if (S.renamingId !== c.id) return; S.renamingId = null; if (ok && input.value.trim()) { c.title = input.value.trim().slice(0, 120); DB.put(c); } render(); };
      input.onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); done(true); } if (e.key === "Escape") done(false); };
      input.onblur = () => done(true);
      setTimeout(() => { input.focus(); input.select(); });
      return h("div", { className: "lc-convo active" }, input);
    }
    const more = iconBtn("more", "Conversation options", e => { e.stopPropagation(); openMenu(e.currentTarget, [
      { icon: "edit", label: "Rename", run() { S.renamingId = c.id; renderNav(); } },
      { icon: "download", label: "Export", run: () => exportDialog(c) },
      { icon: c.archived ? "unarchive" : "archive", label: c.archived ? "Unarchive" : "Archive", run() { c.archived = !c.archived; DB.put(c); if (S.cur === c && c.archived) newChat(); render(); } },
      { icon: "trash", label: "Delete", danger: true, run: () => confirmDelete(c) },
    ]); }, "lc-convo-more");
    return h("div", { className: "lc-convo" + (active ? " active" : "") },
      h("button", { type: "button", className: "lc-convo-open", title: c.title, ondblclick() { S.renamingId = c.id; renderNav(); }, onclick() { openConv(c); } },
        avatar(c.endpoint), h("span", { className: "lc-convo-title", textContent: c.title })),
      more);
  }

  // Header: sidebar toggle, the endpoint/model selector, presets, settings, export.
  function renderHeader() {
    const c = S.cur, ep = endpoint(c.endpoint);
    const label = ep ? (ep.kind === "unitex" ? `${ep.name} · ${modelName(c.endpoint, c.model)}` : modelName(c.endpoint, c.model)) : "Pick a model";
    q(".lc-header").replaceChildren(
      h("div", { className: "lc-head-left" },
        !S.navOpen && iconBtn("sidebar", "Open sidebar", () => setNav(true)),
        !S.navOpen && iconBtn("plus", "New chat", () => newChat()),
        h("button", { type: "button", className: "lc-model-btn", "aria-haspopup": "menu", onclick: e => { e.stopPropagation(); modelMenu(e.currentTarget); } },
          avatar(c.endpoint), h("span", { className: "lc-model-label", textContent: label }), icon("down", 16))),
      h("div", { className: "lc-head-right" },
        iconBtn("preset", "Presets", e => { e.stopPropagation(); presetMenu(e.currentTarget); }),
        iconBtn("sliders", "Conversation settings", () => { S.panel = !S.panel; render(); }, S.panel ? "on" : ""),
        c.messages.length > 0 && iconBtn("download", "Export conversation", () => exportDialog(c))));
  }

  // The message list, or the landing view.
  function renderBody() {
    const body = q(".lc-body"), c = S.cur;
    const keepScroll = body.scrollTop, wasBottom = S.atBottom;
    if (!c.messages.length) {
      const ep = endpoint(c.endpoint);
      body.replaceChildren(h("div", { className: "lc-landing" },
        h("div", { className: "lc-landing-icon" }, avatar(c.endpoint)),
        h("h2", { className: "lc-greeting", textContent: greeting() }),
        ep && h("p", { className: "lc-landing-desc", textContent: ep.kind === "unitex" ? ep.note : `${ep.name} · ${modelName(c.endpoint, c.model)}${keyFor(ep.id) || ep.kind === "custom" ? "" : " — add your API key to start"}` }),
        h("div", { className: "lc-starters" }, starters().map(s => h("button", { type: "button", className: "lc-starter", onclick: () => submit(s) }, h("span", { textContent: s }))))));
      return;
    }
    const ctx = resultCtx();
    const path = activePath(c);
    body.replaceChildren(h("div", { className: "lc-thread" }, path.map(m => messageEl(c, m, ctx, m === path[path.length - 1]))),
      h("button", { type: "button", className: "lc-to-bottom", title: "Scroll to bottom", "aria-label": "Scroll to bottom", hidden: true, onclick() { body.scrollTo({ top: body.scrollHeight, behavior: "smooth" }); } }, icon("arrowDown", 16)));
    body.scrollTop = wasBottom ? body.scrollHeight : keepScroll;
  }

  function siblingNav(c, m) {
    const sibs = children(c, m.parentId);
    if (sibs.length < 2) return null;
    const idx = sibs.indexOf(m);
    const go = d => { const t = sibs[idx + d]; if (!t || S.busy) return; c.current[m.parentId] = t.id; DB.put(c); renderBody(); };
    return h("div", { className: "lc-siblings" },
      h("button", { type: "button", className: "lc-sib", "aria-label": "Previous sibling message", disabled: idx === 0 || !!S.busy, onclick: () => go(-1) }, icon("left", 14)),
      h("span", { textContent: `${idx + 1} / ${sibs.length}` }),
      h("button", { type: "button", className: "lc-sib", "aria-label": "Next sibling message", disabled: idx === sibs.length - 1 || !!S.busy, onclick: () => go(1) }, icon("right", 14)));
  }

  function messageEl(c, m, ctx, isLast) {
    const user = m.role === "user";
    const name = user ? "You" : (m.modelLabel || (endpoint(m.endpoint) || {}).name || "AI");
    const streaming = S.busy && S.busy.id === m.id;
    let content;
    if (S.editingId === m.id) content = editor(c, m);
    else {
      content = h("div", { className: "lc-content" + (streaming ? " lc-streaming" : "") });
      paintContent(content, m, ctx, streaming);
    }
    const copyB = iconBtn("copy", "Copy to clipboard", e => copyText(m.text, e.currentTarget));
    const actions = S.editingId !== m.id && !streaming && h("div", { className: "lc-actions" },
      siblingNav(c, m),
      m.text && copyB,
      iconBtn("edit", "Edit", () => { if (S.busy) return; S.editingId = m.id; renderBody(); }),
      !user && isLast && iconBtn("regen", "Regenerate", () => regenerate(c, m)));
    return h("div", { className: "lc-msg " + (user ? "lc-user" : "lc-bot"), "data-mid": m.id },
      avatar(m.endpoint || c.endpoint, user),
      h("div", { className: "lc-msg-main" },
        h("div", { className: "lc-name" }, h("b", { textContent: name }), !user && m.model && m.endpoint !== "unitex" && h("small", { textContent: m.model })),
        content, actions));
  }

  function paintContent(node, m, ctx = resultCtx(), streaming = false) {
    const kids = [];
    if (m.role === "user") kids.push(h("div", { className: "lc-user-text", textContent: m.text }));
    else if (m.text) kids.push(markdown(m.text, ctx));
    else if (streaming) kids.push(h("p", { className: "lc-status", textContent: m.status || "Thinking…" }));
    if (streaming && m.progress) kids.push(h("progress", { className: "lc-progress", max: 1, value: m.progress }));
    if (m.unfinished && !streaming) kids.push(h("p", { className: "lc-note", textContent: "Stopped." }));
    if (m.error) {
      kids.push(h("div", { className: "lc-error", role: "alert" },
        h("span", { textContent: m.error }),
        m.needsHelper && h("a", { className: "lc-error-act", href: "install.html", textContent: "Install Unitex Helper" }),
        m.needsKey && h("button", { type: "button", className: "lc-error-act", textContent: "Set API key", onclick: () => keyDialog(m.endpoint) })));
    }
    node.replaceChildren(...kids);
  }

  // Updates only the streaming message, so the rest of the page stays still.
  let paintQueued = false;
  function paintStreaming(m) {
    if (paintQueued) return;
    paintQueued = true;
    requestAnimationFrame(() => {
      paintQueued = false;
      const node = S.root && S.root.querySelector(`[data-mid="${m.id}"] .lc-content`);
      if (!node) return;
      paintContent(node, m, resultCtx(), true);
      const body = q(".lc-body");
      if (S.atBottom) body.scrollTop = body.scrollHeight;
    });
  }

  function editor(c, m) {
    const ta = h("textarea", { className: "lc-edit", value: m.text, "aria-label": "Edit message", rows: 3 });
    const grow = () => { ta.style.height = "auto"; ta.style.height = Math.min(ta.scrollHeight, 400) + "px"; };
    ta.oninput = grow;
    setTimeout(() => { grow(); ta.focus(); });
    const cancel = () => { S.editingId = null; renderBody(); };
    ta.onkeydown = e => { if (e.key === "Escape") cancel(); };
    return h("div", { className: "lc-editor" }, ta, h("div", { className: "lc-edit-btns" },
      m.role === "user" && h("button", { type: "button", className: "lc-btn lc-btn-primary", textContent: "Save & Submit", onclick() {
        const t = ta.value.trim(); if (!t) return;
        S.editingId = null;
        // LibreChat: an edited question becomes a new branch beside the old one.
        const nu = { id: uid(), parentId: m.parentId, role: "user", text: t, createdAt: Date.now() };
        c.messages.push(nu); c.current[m.parentId] = nu.id;
        reply(c, nu);
      } }),
      h("button", { type: "button", className: "lc-btn", textContent: "Save", onclick() { const t = ta.value.trim(); if (!t) return; m.text = t; S.editingId = null; c.updatedAt = Date.now(); DB.put(c); renderBody(); } }),
      h("button", { type: "button", className: "lc-btn lc-btn-ghost", textContent: "Cancel", onclick: cancel })));
  }

  function renderComposer() {
    const form = q(".lc-composer");
    if (form.dataset.ready) { syncSend(); return; }
    form.dataset.ready = "1";
    const ta = h("textarea", { className: "lc-input", rows: 1, placeholder: "Message Unitex AI", "aria-label": "Message" });
    const send = h("button", { type: "submit", className: "lc-send", "aria-label": "Send message", title: "Send message" }, icon("send", 18));
    const grow = () => { ta.style.height = "auto"; ta.style.height = Math.min(ta.scrollHeight, 220) + "px"; syncSend(); };
    ta.oninput = grow;
    ta.onkeydown = e => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); form.requestSubmit(); } };
    form.onsubmit = e => {
      e.preventDefault();
      if (S.busy) { stop(); return; }
      const t = ta.value.trim();
      if (!t) return;
      ta.value = ""; grow();
      submit(t);
    };
    form.replaceChildren(h("div", { className: "lc-input-box" }, ta, send),
      h("p", { className: "lc-foot", textContent: "AI can make mistakes. Check important info." }));
    syncSend();
  }
  function syncSend() {
    const send = q(".lc-send"), ta = q(".lc-input");
    if (!send) return;
    const ep = endpoint(S.cur.endpoint);
    ta.placeholder = `Message ${ep ? (ep.kind === "unitex" ? "Unitex AI" : modelName(S.cur.endpoint, S.cur.model)) : "AI"}`;
    send.replaceChildren(icon(S.busy ? "stop" : "send", 18));
    send.title = send.ariaLabel = S.busy ? "Stop generating" : "Send message";
    send.setAttribute("aria-label", send.title);
    send.classList.toggle("lc-stop", !!S.busy);
    send.disabled = !S.busy && !ta.value.trim();
  }

  // Right panel: the conversation's instructions, temperature, search results as context, save as preset.
  function renderPanel() {
    const panel = q(".lc-panel");
    if (!S.panel) { panel.replaceChildren(); return; }
    const c = S.cur, ep = endpoint(c.endpoint) || {};
    const ins = h("textarea", { className: "lc-field", rows: 6, value: c.instructions, placeholder: "Set custom instructions to include in the system message. Default: none" });
    ins.oninput = () => { c.instructions = ins.value; save(c); };
    const def = c.temperature === null || c.temperature === undefined;
    const max = ep.kind === "anthropic" ? 1 : 2;
    const range = h("input", { type: "range", min: 0, max, step: 0.05, value: def ? (ep.kind === "anthropic" ? 1 : 0.7) : c.temperature, disabled: def, "aria-label": "Temperature" });
    const out = h("span", { className: "lc-temp-val", textContent: def ? "default" : String(c.temperature) });
    range.oninput = () => { c.temperature = Math.min(max, +range.value); out.textContent = String(c.temperature); save(c); };
    const defBox = h("input", { type: "checkbox", checked: def });
    defBox.onchange = () => { c.temperature = defBox.checked ? null : +range.value; renderPanel(); save(c); };
    const ctxBox = h("input", { type: "checkbox", checked: c.useResults !== false });
    ctxBox.onchange = () => { c.useResults = ctxBox.checked; save(c); };
    const n = resultCtx().length;
    panel.replaceChildren(
      h("div", { className: "lc-panel-head" }, h("b", { textContent: "Conversation settings" }), iconBtn("x", "Close", () => { S.panel = false; render(); })),
      h("label", { className: "lc-label" }, "Instructions", ins),
      ep.kind === "unitex" && h("p", { className: "lc-hint", textContent: "Google, Bing and Brave answer the question itself; instructions are used by the AIs on this computer." }),
      h("div", { className: "lc-label" }, h("span", {}, "Temperature ", out), range,
        h("label", { className: "lc-check" }, defBox, "Use the model's default")),
      ep.kind === "anthropic" && NEW_CLAUDE.test(c.model) && h("p", { className: "lc-hint", textContent: "Claude's newest models choose their own temperature, so this one isn't sent." }),
      ep.kind === "unitex" && h("p", { className: "lc-hint", textContent: "Unitex AI doesn't use temperature." }),
      h("label", { className: "lc-check" }, ctxBox, `Use the web results for this search as context${n ? ` (${n})` : " (none right now)"}`),
      h("button", { type: "button", className: "lc-btn", onclick: () => savePresetDialog() }, icon("preset", 16), " Save as preset"));
  }

  // ---------- menus & dialogs ----------
  function closeMenu() { if (S.menu) { S.menu.remove(); S.menu = null; } }
  function placeMenu(menu, anchor) {
    const r = anchor.getBoundingClientRect(), box = S.root.getBoundingClientRect();
    const w = Math.min(320, box.width - 16);
    menu.style.width = w + "px";
    let left = r.left - box.left;
    if (left + w > box.width - 8) left = Math.max(8, box.width - 8 - w);
    menu.style.left = left + "px";
    menu.style.top = (r.bottom - box.top + 4) + "px";
    menu.style.maxHeight = Math.max(200, box.height - (r.bottom - box.top) - 16) + "px";
  }
  function openMenu(anchor, items) {
    closeMenu();
    const menu = h("div", { className: "lc-menu", role: "menu" }, items.filter(Boolean).map(it => it.sep ? h("div", { className: "lc-menu-sep" }) :
      h("button", { type: "button", role: "menuitem", className: "lc-menu-item" + (it.danger ? " danger" : "") + (it.active ? " active" : ""), onclick(e) { e.stopPropagation(); closeMenu(); it.run(); } },
        it.icon && icon(it.icon, 16), h("span", { className: "lc-menu-text" }, h("span", { textContent: it.label }), it.note && h("small", { textContent: it.note })), it.right)));
    S.root.append(menu); S.menu = menu;
    placeMenu(menu, anchor);
    menu.querySelector("button")?.focus();
  }

  // LibreChat's model selector: endpoints, each with its models; key endpoints show "Set API key".
  function modelMenu(anchor) {
    closeMenu();
    const c = S.cur;
    let filter = "", open = c.endpoint;
    const menu = h("div", { className: "lc-menu lc-model-menu", role: "menu" });
    const draw = () => {
      const f = filter.toLowerCase();
      const parts = [];
      for (const id of endpointIds()) {
        const ep = endpoint(id), models = modelsOf(id).filter(m => !f || m.name.toLowerCase().includes(f) || m.id.toLowerCase().includes(f) || ep.name.toLowerCase().includes(f));
        if (f && !models.length) continue;
        const expanded = f || open === id;
        const needsKey = !ep.keyless && ep.kind !== "custom" && !keyFor(id);
        parts.push(h("div", { className: "lc-ep" + (expanded ? " open" : "") },
          h("div", { className: "lc-ep-row" },
            h("button", { type: "button", className: "lc-ep-btn", onclick(e) { e.stopPropagation(); open = open === id ? "" : id; draw(); } },
              avatar(id), h("span", { className: "lc-menu-text" }, h("span", { textContent: ep.name }), h("small", { textContent: ep.keyless ? "No key needed" : keyFor(id) ? "Your key" : ep.kind === "custom" ? ep.keyHost : "Needs your API key" })), icon(expanded ? "down" : "right", 14)),
            !ep.keyless && iconBtn("key", ep.kind === "custom" ? "Edit endpoint" : "Set API key", e => { e.stopPropagation(); closeMenu(); keyDialog(id); })),
          expanded && h("div", { className: "lc-ep-models" }, models.map(m => h("button", { type: "button", role: "menuitemradio", "aria-checked": String(c.endpoint === id && c.model === m.id),
            className: "lc-menu-item" + (c.endpoint === id && c.model === m.id ? " active" : ""),
            onclick(e) { e.stopPropagation(); closeMenu(); if (needsKey) { keyDialog(id, () => pickModel(id, m.id)); return; } pickModel(id, m.id); } },
            h("span", { className: "lc-menu-text" }, h("span", { textContent: m.name }), m.note && h("small", { textContent: m.note })),
            c.endpoint === id && c.model === m.id && icon("check", 16))),
            !ep.keyless && !f && h("button", { type: "button", className: "lc-menu-item lc-muted", onclick(e) { e.stopPropagation(); customModelDialog(id); } }, icon("plus", 14), h("span", { textContent: "Another model…" })))));
      }
      parts.push(h("div", { className: "lc-menu-sep" }), h("button", { type: "button", className: "lc-menu-item", onclick(e) { e.stopPropagation(); closeMenu(); keyDialog("new-custom"); } }, icon("plus", 16), h("span", { textContent: "Add a custom endpoint (OpenAI-compatible)" })));
      menu.querySelector(".lc-model-list").replaceChildren(...parts);
    };
    const search = h("input", { type: "search", className: "lc-model-search", placeholder: "Search models", "aria-label": "Search models" });
    search.oninput = () => { filter = search.value.trim(); draw(); };
    search.onclick = e => e.stopPropagation();
    menu.append(h("div", { className: "lc-model-search-box" }, icon("search", 14), search), h("div", { className: "lc-model-list" }));
    S.root.append(menu); S.menu = menu;
    draw();
    placeMenu(menu, anchor);
    search.focus();
  }
  function pickModel(epId, model) {
    const c = S.cur;
    c.endpoint = epId; c.model = model;
    ls.set("last", { endpoint: epId, model });
    save(c);
    render();
    q(".lc-input")?.focus();
  }

  function presets() { return ls.get("presets", []); }
  function presetMenu(anchor) {
    const list = presets();
    openMenu(anchor, [
      ...list.map(p => ({ icon: "preset", label: p.title, note: `${(endpoint(p.endpoint) || {}).name || p.endpoint} · ${modelName(p.endpoint, p.model)}`, run: () => applyPreset(p),
        right: h("span", { className: "lc-menu-x", role: "button", title: "Delete preset", "aria-label": "Delete preset", onclick(e) { e.stopPropagation(); ls.set("presets", presets().filter(x => x.id !== p.id)); closeMenu(); presetMenu(anchor); } }, icon("trash", 14)) })),
      !list.length && { label: "No presets yet", note: "Save a model, instructions and temperature to reuse them", run() {} },
      { sep: true },
      { icon: "plus", label: "Save current settings as a preset", run: () => savePresetDialog() },
    ]);
  }
  function applyPreset(p) {
    const opts = { endpoint: p.endpoint, model: p.model, instructions: p.instructions || "", temperature: p.temperature ?? null, useResults: p.useResults ?? true };
    if (S.cur.messages.length) { S.cur = newConv(opts); }
    else Object.assign(S.cur, opts);
    if (!endpoint(S.cur.endpoint)) S.cur.endpoint = "unitex";
    render();
  }

  function dialog(title, body, buttons) {
    closeMenu();
    const back = h("div", { className: "lc-modal-back", onclick(e) { if (e.target === back) back.remove(); } });
    const box = h("div", { className: "lc-modal", role: "dialog", "aria-modal": "true", "aria-label": title },
      h("div", { className: "lc-modal-head" }, h("b", { textContent: title }), iconBtn("x", "Close", () => back.remove())),
      h("div", { className: "lc-modal-body" }, body),
      h("div", { className: "lc-modal-btns" }, buttons.map(b => h("button", { type: "button", className: "lc-btn " + (b.primary ? "lc-btn-primary" : b.danger ? "lc-btn-danger" : ""), textContent: b.label, onclick() { if (b.run() !== false) back.remove(); } }))));
    back.append(box);
    back.onkeydown = e => { if (e.key === "Escape") back.remove(); };
    S.root.append(back);
    (box.querySelector("input, textarea, select") || box.querySelector(".lc-modal-btns button"))?.focus();
    return back;
  }

  function savePresetDialog() {
    const c = S.cur;
    const name = h("input", { className: "lc-field", value: `${modelName(c.endpoint, c.model)}${c.instructions ? " · " + clip(c.instructions, 24) : ""}`, "aria-label": "Preset name" });
    dialog("Save as preset", [h("label", { className: "lc-label" }, "Preset name", name),
      h("p", { className: "lc-hint", textContent: `${(endpoint(c.endpoint) || {}).name} · ${modelName(c.endpoint, c.model)} · temperature ${c.temperature ?? "default"}${c.instructions ? " · with instructions" : ""}` })],
      [{ label: "Cancel", run() {} }, { label: "Save", primary: true, run() {
        if (!name.value.trim()) return false;
        ls.set("presets", [...presets(), { id: uid(), title: name.value.trim(), endpoint: c.endpoint, model: c.model, instructions: c.instructions, temperature: c.temperature, useResults: c.useResults }]);
      } }]);
  }

  function customModelDialog(epId) {
    closeMenu();
    const name = h("input", { className: "lc-field", placeholder: "Model ID", "aria-label": "Model ID" });
    const status = h("p", { className: "lc-hint" });
    const list = h("div", { className: "lc-chips" });
    const load = async () => {
      status.textContent = "Loading the models your key can use…";
      try {
        const ids = await fetchModels(epId);
        status.textContent = ids.length ? `${ids.length} models. Pick one or type its ID.` : "No models came back.";
        list.replaceChildren(...ids.slice(0, 120).map(id => h("button", { type: "button", className: "lc-chip", textContent: id, onclick() { name.value = id; } })));
      } catch (e) { status.textContent = e.message; }
    };
    dialog(`${endpoint(epId).name}: another model`, [h("label", { className: "lc-label" }, "Model ID", name),
      h("button", { type: "button", className: "lc-btn", textContent: "Load model list", onclick: load }), status, list],
      [{ label: "Cancel", run() {} }, { label: "Use model", primary: true, run() {
        const id = name.value.trim(); if (!id) return false;
        const saved = ls.get("models." + epId, []);
        if (!saved.includes(id)) ls.set("models." + epId, [...saved, id]);
        if (!keyFor(epId) && endpoint(epId).kind !== "custom") { keyDialog(epId, () => pickModel(epId, id)); return; }
        pickModel(epId, id);
      } }]);
  }

  // LibreChat's "Set API key" dialog; for custom endpoints also name, base URL and models.
  function keyDialog(epId, then) {
    if (!epId) {
      // The list of key endpoints.
      dialog("API keys", h("div", { className: "lc-key-list" },
        h("p", { className: "lc-hint", textContent: "Unitex AI needs no key. To use your own account, add a key: it stays in this browser and is sent only to that company's API." }),
        endpointIds().filter(id => id !== "unitex").map(id => { const ep = endpoint(id); return h("button", { type: "button", className: "lc-key-row", onclick() { this.closest(".lc-modal-back").remove(); keyDialog(id); } },
          avatar(id), h("span", { className: "lc-menu-text" }, h("span", { textContent: ep.name }), h("small", { textContent: keyFor(id) ? "Key saved" : ep.kind === "custom" ? ep.keyHost : "No key" })), icon("right", 14)); }),
        h("button", { type: "button", className: "lc-key-row", onclick() { this.closest(".lc-modal-back").remove(); keyDialog("new-custom"); } }, icon("plus", 16), h("span", { textContent: "Add a custom endpoint (OpenAI-compatible)" }))),
        [{ label: "Done", primary: true, run() {} }]);
      return;
    }
    const isNew = epId === "new-custom";
    const ep = isNew ? { kind: "custom", name: "", base: "", models: [] } : endpoint(epId);
    const custom = ep.kind === "custom";
    const key = h("input", { className: "lc-field", type: "password", autocomplete: "off", placeholder: ep.keyHint || (custom ? "Optional" : "API key"), value: isNew ? "" : keyFor(epId), "aria-label": "API key" });
    const name = custom && h("input", { className: "lc-field", value: ep.name, placeholder: "e.g. OpenRouter, Groq, Ollama", "aria-label": "Name" });
    const base = custom && h("input", { className: "lc-field", value: ep.base || "", placeholder: "https://openrouter.ai/api/v1", "aria-label": "Base URL" });
    const models = custom && h("input", { className: "lc-field", value: (ep.models || []).join(", "), placeholder: "Model IDs, separated by commas", "aria-label": "Models" });
    const body = [
      custom && h("label", { className: "lc-label" }, "Name", name),
      custom && h("label", { className: "lc-label" }, "Base URL (OpenAI-compatible, ends in /v1)", base),
      custom && h("label", { className: "lc-label" }, "Models", models),
      h("label", { className: "lc-label" }, `${custom ? "" : ep.name + " "}API key`, key),
      h("p", { className: "lc-hint", textContent: `Your key is kept only in this browser (localStorage) and sent only to ${custom ? "that address" : ep.keyHost}. Requests are billed to your account.` }),
      ep.kind === "anthropic" && h("p", { className: "lc-hint", textContent: "Create a key in the Claude Console (console.anthropic.com) → API keys." }),
      ep.kind === "openAI" && h("p", { className: "lc-hint", textContent: "Create a key on platform.openai.com → API keys." }),
      ep.kind === "google" && h("p", { className: "lc-hint", textContent: "Create a key in Google AI Studio (aistudio.google.com) → Get API key." }),
    ];
    const buttons = [
      !isNew && (keyFor(epId) || custom) && { label: custom ? "Remove endpoint" : "Revoke key", danger: true, run() {
        setKey(epId, "");
        if (custom) { ls.set("custom", customs().filter(x => "c:" + x.id !== epId)); if (S.cur.endpoint === epId) pickModel("unitex", "auto"); }
        render();
      } },
      { label: "Cancel", run() {} },
      { label: "Save", primary: true, run() {
        let id = epId;
        if (custom) {
          const b = base.value.trim();
          if (!name.value.trim() || !/^https?:\/\/\S+$/i.test(b)) { base.focus(); return false; }
          const entry = { id: isNew ? uid().slice(0, 8) : epId.slice(2), name: name.value.trim(), baseURL: b, models: models.value.split(",").map(x => x.trim()).filter(Boolean) };
          ls.set("custom", [...customs().filter(x => x.id !== entry.id), entry]);
          id = "c:" + entry.id;
        }
        setKey(id, key.value.trim());
        if (then) then();
        else if (isNew) pickModel(id, defaultModel(id));
        else render();
      } },
    ].filter(Boolean);
    dialog(isNew ? "Add a custom endpoint" : custom ? `Edit ${ep.name}` : `Set API key · ${ep.name}`, body, buttons);
  }

  function confirmDelete(c) {
    dialog("Delete chat?", h("p", {}, "This will delete ", h("b", { textContent: c.title }), "."), [{ label: "Cancel", run() {} }, { label: "Delete", danger: true, run() {
      S.convos = S.convos.filter(x => x !== c);
      DB.del(c.id);
      if (S.cur === c) S.cur = newConv(c);
      render();
    } }]);
  }

  // ---------- export (LibreChat's Export conversation dialog) ----------
  function exportDialog(c) {
    const fname = h("input", { className: "lc-field", value: c.title.replace(/[\\/:*?"<>|]+/g, " ").trim() || "conversation", "aria-label": "Filename" });
    const type = h("select", { className: "lc-field", "aria-label": "Type" }, ["markdown", "json", "text"].map(t => h("option", { value: t, textContent: t === "json" ? "JSON" : t[0].toUpperCase() + t.slice(1) })));
    const branches = h("input", { type: "checkbox" });
    const opts = h("input", { type: "checkbox", checked: true });
    dialog("Export conversation", [
      h("label", { className: "lc-label" }, "Filename", fname),
      h("label", { className: "lc-label" }, "Type", type),
      h("label", { className: "lc-check" }, opts, "Include endpoint options"),
      h("label", { className: "lc-check" }, branches, "Export all message branches (JSON)"),
    ], [{ label: "Cancel", run() {} }, { label: "Export", primary: true, run() {
      const path = activePath(c), file = fname.value.trim() || "conversation";
      const meta = opts.checked ? { endpoint: (endpoint(c.endpoint) || {}).name || c.endpoint, model: c.model, instructions: c.instructions || null, temperature: c.temperature } : null;
      let text, mime, ext;
      if (type.value === "json") {
        const tree = pid => children(c, pid).map(m => ({ messageId: m.id, parentMessageId: m.parentId, sender: m.role === "user" ? "User" : (m.modelLabel || m.model || "AI"), isCreatedByUser: m.role === "user", text: m.text, createdAt: new Date(m.createdAt).toISOString(), ...(branches.checked ? { children: tree(m.id) } : {}) }));
        const msgs = branches.checked ? tree(ROOT) : path.map(m => ({ messageId: m.id, parentMessageId: m.parentId, sender: m.role === "user" ? "User" : (m.modelLabel || m.model || "AI"), isCreatedByUser: m.role === "user", text: m.text, createdAt: new Date(m.createdAt).toISOString() }));
        text = JSON.stringify({ conversationId: c.id, title: c.title, ...(meta ? { options: meta } : {}), recursive: branches.checked, messages: msgs }, null, 2);
        mime = "application/json"; ext = "json";
      } else if (type.value === "markdown") {
        text = `# Conversation\n- conversationId: ${c.id}\n- title: ${c.title}\n` + (meta ? `- endpoint: ${meta.endpoint}\n- model: ${meta.model}\n` + (meta.instructions ? `- instructions: ${meta.instructions}\n` : "") + (meta.temperature !== null ? `- temperature: ${meta.temperature}\n` : "") : "") +
          `\n## History\n` + path.map(m => `**${m.role === "user" ? "User" : (m.modelLabel || "AI")}**\n${m.text}\n`).join("\n");
        mime = "text/markdown"; ext = "md";
      } else {
        text = path.map(m => `${m.role === "user" ? "User" : (m.modelLabel || "AI")}:\n${m.text}`).join("\n\n");
        mime = "text/plain"; ext = "txt";
      }
      const url = URL.createObjectURL(new Blob([text], { type: mime + ";charset=utf-8" }));
      const a = h("a", { href: url, download: `${file}.${ext}` });
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    } }]);
  }

  // ---------- actions ----------
  function setNav(open) { S.navOpen = open; if (!isPhone()) ls.set("navOpen", open); render(); }
  function newChat(from) {
    if (S.busy) stop();
    S.cur = newConv(from || S.cur || {});
    S.editingId = null;
    if (isPhone()) S.navOpen = false;
    render();
    q(".lc-input")?.focus();
  }
  function openConv(c) {
    S.cur = c; S.editingId = null; S.atBottom = true;
    if (isPhone()) S.navOpen = false;
    render();
  }
  function stop() { if (S.busy) S.busy.ctrl.abort(); }

  async function submit(text) {
    if (S.busy) return;
    const c = S.cur;
    const path = activePath(c);
    const parentId = path.length ? path[path.length - 1].id : ROOT;
    const m = { id: uid(), parentId, role: "user", text, createdAt: Date.now() };
    c.messages.push(m);
    c.current[parentId] = m.id;
    if (c.title === "New chat") c.title = clip(text.replace(/\s+/g, " "), 60);
    S.atBottom = true;
    await reply(c, m);
  }

  function regenerate(c, m) {
    if (S.busy) return;
    const parent = c.messages.find(x => x.id === m.parentId);
    if (parent) reply(c, parent);
  }

  async function reply(c, userMsg) {
    const ep = endpoint(c.endpoint) || {};
    const label = ep.kind === "unitex" ? modelName(c.endpoint, c.model) === "Auto" ? "Unitex AI" : modelName(c.endpoint, c.model) : (ep.name || "AI");
    const a = { id: uid(), parentId: userMsg.id, role: "assistant", text: "", endpoint: c.endpoint, model: c.model, modelLabel: label, createdAt: Date.now() };
    c.messages.push(a);
    c.current[userMsg.id] = a.id;
    c.updatedAt = Date.now();
    const ctrl = new AbortController();
    S.busy = { ctrl, id: a.id, conv: c };
    ls.set("last", { endpoint: c.endpoint, model: c.model });
    await save(c);
    render();
    try {
      const text = await generate(c, pathTo(c, userMsg.id), ctrl.signal,
        t => { a.text = t; paintStreaming(a); },
        st => { if (st.model) a.modelLabel = ep.kind === "unitex" ? st.model : a.modelLabel; if ("text" in st) a.status = st.text; if ("progress" in st) a.progress = st.progress; paintStreaming(a); });
      if (!ctrl.signal.aborted) { a.text = text || a.text; if (!a.text.trim()) a.error = "The model sent back an empty answer."; }
    } catch (e) {
      if (!ctrl.signal.aborted && e.name !== "AbortError") {
        a.error = e.message || String(e);
        if (e.needsKey) a.needsKey = true;
        if (e.needsHelper) a.needsHelper = true;
      }
    } finally {
      if (ctrl.signal.aborted) a.unfinished = true;
      delete a.status; delete a.progress;
      if (S.busy && S.busy.id === a.id) S.busy = null;
      c.updatedAt = Date.now();
      await save(c);
      render();
    }
  }

  // ---------- mount ----------
  function mount(host) {
    const root = h("div", { className: "lc-root" },
      h("aside", { className: "lc-nav", "aria-label": "Chat history" }),
      h("div", { className: "lc-backdrop", onclick: () => setNav(false) }),
      h("section", { className: "lc-main" },
        h("header", { className: "lc-header" }),
        h("div", { className: "lc-body" }),
        h("form", { className: "lc-composer" })),
      h("aside", { className: "lc-panel", "aria-label": "Conversation settings" }));
    root.addEventListener("click", e => { if (S.menu && !S.menu.contains(e.target)) closeMenu(); });
    root.addEventListener("keydown", e => { if (e.key === "Escape" && S.menu) { closeMenu(); } });
    const body = root.querySelector(".lc-body");
    body.addEventListener("scroll", () => {
      S.atBottom = body.scrollHeight - body.scrollTop - body.clientHeight < 60;
      const b = body.querySelector(".lc-to-bottom");
      if (b) b.hidden = S.atBottom;
    });
    host.replaceChildren(root);
    S.root = root;
  }

  async function renderLibreChat(query, host, results) {
    if (!host) return;
    S.results = Array.isArray(results) ? results : [];
    const qy = String(query || "").trim();
    if (isPhone()) S.navOpen = false;
    if (!S.cur) S.cur = newConv();
    mount(host);
    if (!S.loaded) {
      host.querySelector(".lc-body").append(h("p", { className: "lc-status", textContent: "Loading your chats…" }));
      try { const all = await DB.all(); S.convos = all.filter(c => c && c.id && Array.isArray(c.messages)); } catch { S.convos = []; }
      S.loaded = true;
    }
    if (S.root !== host.firstChild) return; // a newer call took over
    // A search opens its own chat: the one already made for it, or a new one that asks it.
    let ask = "";
    if (qy && qy !== S.query) {
      const existing = S.convos.find(c => c.query === qy && !c.archived);
      if (existing) S.cur = existing;
      else if (!S.busy) { S.cur = newConv(S.cur); S.cur.query = qy; ask = qy; }
    }
    S.query = qy;
    render();
    if (ask) submit(ask);
  }

  window.renderLibreChat = renderLibreChat;
})();
