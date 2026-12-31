// Unitex AI: the overview on the All tab, and the AIs behind the AI tab's page.
//  - You pick the AI in the overview or in Settings. By default it is Google's own AI answer (the AI Overview, or Google's AI Mode when there is no overview),
//    read from Google's results page: no account, no sign-in, nothing to pick.
//  - In the AI tab also ChatGPT, Gemini and Copilot, asked on their own websites, which the helper opens out of sight (extension/ai-site.js).
//  - Without the helper, an AI that already runs on this computer (Gemini Nano in Chrome, or a model downloaded before)
//    writes the answer from Unitex's own search results and cites them as [1], [2]…

const textBlock = el => el?.textContent.replace(/\s+/g, " ").trim() || "";

// ---------- cleaning what Google's page gives us ----------
// The block around an AI answer also holds scripts, styles, buttons ("Show more"), feedback links, a list of sources and
// page furniture. Only the words of the answer are kept, one line per paragraph or list item.

const ANSWER_NOISE = /^(show (more|less|all)|ai responses may include mistakes\.?|generative ai is experimental\.?|learn more|dive deeper.*|ask a follow[- ]?up.*|thanks?( you)?\.?|your feedback.*|(not )?helpful|report (a )?problem|feedback|sources?|links?|opens? in (a )?new (tab|window)|ai (overview|mode|response)|search labs|about this result|people also ask|(\d+|\+\d+) sites?|\+\d+|copy|share|listen|more|undo|clear|got it|close)$/i;
const looksLikeCode = line => /(function\s*\(|=>\s*[{(]|\b(var|let|const)\s+[\w$]+\s*=|\bwindow\.|\bdocument\.|\{\s*"[\w-]+"\s*:|\)\s*;|@media|<\/?[a-z][\w-]*[\s>]|\bnull\b.*\bnull\b|[\w-]+\s*:\s*[\w#.()-]+\s*;)/.test(line)
  || (line.match(/[{}<>\\=;]/g) || []).length > Math.max(5, line.length * 0.06);
const looksLikeLink = line => /^(https?:\/\/|www\.)\S+$/i.test(line) || /^[\w.-]+\.[a-z]{2,}(\s*[›>\/].*)?$/i.test(line);

// A block of HTML as plain lines: "## heading", "- list item", paragraphs; nothing else.
function answerText(box) {
  if (!box) return "";
  const root = box.cloneNode(true);
  root.querySelectorAll("script, style, noscript, svg, template, button, [role=button], [aria-hidden=true], img, video, audio, input, select, textarea, iframe, canvas, g-popup, g-dropdown-menu").forEach(n => n.remove());
  const lines = [];
  let cur = "";
  const flush = (prefix = "") => { const t = cur.replace(/\s+/g, " ").trim(); if (t) lines.push(prefix + t); cur = ""; };
  const walkNode = (n, inItem) => {
    if (n.nodeType === 3) { cur += n.nodeValue; return; }
    if (n.nodeType !== 1) return;
    const tag = n.tagName;
    if (tag === "BR") { flush(inItem ? "- " : ""); return; }
    const block = /^(P|DIV|SECTION|ARTICLE|UL|OL|TABLE|TR|H[1-6]|BLOCKQUOTE|LI|DD|DT)$/.test(tag);
    if (block) flush();
    const item = tag === "LI";
    for (const c of n.childNodes) walkNode(c, item || inItem);
    if (item) flush("- ");
    else if (/^H[1-6]$/.test(tag)) flush("## ");
    else if (block) flush();
  };
  walkNode(root, false);
  flush();
  const seen = new Set(), out = [];
  for (const raw of lines) {
    const line = raw.replace(/(AI responses may include mistakes\.?|Generative AI is experimental\.?)(\s*Learn more)?/gi, "").replace(/\s*\bLearn more\s*$/i, "").trim(), bare = line.replace(/^(- |## )/, "").trim();
    if (!bare || ANSWER_NOISE.test(bare) || looksLikeCode(bare) || looksLikeLink(bare)) continue;
    if (/^(sources?|links?|references)$/i.test(bare)) break; // what follows is the list of pages the answer used
    if (seen.has(bare.toLowerCase())) continue;
    seen.add(bare.toLowerCase());
    out.push(line);
  }
  return out.join("\n").trim();
}

// Finds the block that follows a heading such as "AI Overview" and returns its cleaned answer.
// Only a real heading counts (not a tab or menu label), and the block must read like an answer.
function blockAfterHeading(doc, re) {
  const heads = [...doc.querySelectorAll("h1, h2, h3, [role=heading]")].filter(e => re.test(e.textContent.trim()) && e.textContent.trim().length < 40);
  for (const head of heads) {
    let box = head;
    for (let i = 0; i < 6 && box.parentElement; i++) {
      box = box.parentElement;
      const raw = textBlock(box);
      if (raw.length > 6000 || (raw.match(/https?:\/\/|www\./g) || []).length > 6) break; // grew into the results or the menus
      const t = answerText(box).replace(/^(## )?(AI Overview|AI Mode|AI response)s?\s*/i, "").trim();
      if (t.length > 120) return t;
    }
  }
  return "";
}

// Google's AI answer for a question: the AI Overview on its results page, or its AI Mode page, which answers every question.
async function googleAnswer(q) {
  if (!helperVersion()) throw new Error("needs Unitex Helper");
  const res = await helperFetch(HELPER_ENGINES.find(e => e.id === "google").url(q));
  let text = blockAfterHeading(adFreeDoc(res.html), /^AI Overview/i);
  if (!text) {
    const mode = await helperFetch(`https://www.google.com/search?q=${encodeURIComponent(q)}&udm=50&hl=en`).catch(() => null);
    if (mode) text = blockAfterHeading(adFreeDoc(mode.html), /^(AI Mode|AI Overview|AI response)/i);
  }
  if (!text) throw new Error(/enable javascript|turn on javascript/i.test(res.html) ? "Google needs JavaScript, so its AI answer can't be read" : "Google didn't show an AI answer for this search");
  return text;
}

// Bing's Copilot answer, from Bing's results page (it runs on OpenAI's models).
async function bingAnswer(q) {
  if (!helperVersion()) throw new Error("needs Unitex Helper");
  const res = await helperFetch(HELPER_ENGINES.find(e => e.id === "bing").url(q));
  const doc = adFreeDoc(res.html);
  const box = doc.querySelector("#b_genserp_container, .b_genserp, [data-tag='copilot-answer'], .b_ans .rwrl, .b_ans .b_paractl, .b_ans .b_focusTextLarge, .b_ans .b_focusTextMedium");
  const text = answerText(box) || blockAfterHeading(doc, /^(Copilot|Copilot Answer|AI-generated)/i);
  if (!text || text.length < 60) throw new Error("Bing didn't show a Copilot answer for this search");
  return text;
}
// Brave's AI summary: Brave's page names a summary, which is then asked for.
async function braveAnswer(q) {
  if (!helperVersion()) throw new Error("needs Unitex Helper");
  const res = await helperFetch(HELPER_ENGINES.find(e => e.id === "brave").url(q));
  const key = res.html.match(/summarizer["']?\s*:\s*\{[^}]*?["']?key["']?\s*:\s*["']([^"']+)["']/i)?.[1];
  if (!key) throw new Error("Brave didn't offer an AI summary for this search");
  const r = await helperFetch(`https://search.brave.com/api/summarizer?key=${encodeURIComponent(key)}&source=web`);
  let text = "";
  try {
    const d = JSON.parse(r.html), parts = [];
    walk(d, o => { if (typeof o.data === "string" && /token|text/i.test(o.type || "token")) parts.push(o.data); });
    text = (parts.join("") || strip(JSON.stringify(d.summary || d.title || ""))).replace(/<[^>]+>/g, "");
  } catch { text = strip(r.html); }
  text = text.trim();
  if (!text) throw new Error("Brave's AI summary came back empty");
  return text;
}

// ---------- the models ----------

const WEBLLM_URL = "https://cdn.jsdelivr.net/npm/@mlc-ai/web-llm@0.2.85/+esm";
const AI_MODELS = [
  { id: "nano", name: "Gemini Nano", note: "built into Chrome", kind: "chrome" },
  { id: "llama1", name: "Llama 3.2 1B", note: "about 0.9 GB, fastest", kind: "web", base: "Llama-3.2-1B-Instruct" },
  { id: "qwen", name: "Qwen3 1.7B", note: "about 1.5 GB", kind: "web", base: "Qwen3-1.7B" },
  { id: "gemma", name: "Gemma 2 2B", note: "about 1.6 GB", kind: "web", base: "gemma-2-2b-it" },
  { id: "llama3", name: "Llama 3.2 3B", note: "about 2 GB, best answers", kind: "web", base: "Llama-3.2-3B-Instruct" },
];
const aiModel = id => AI_MODELS.find(m => m.id === id);
let webllm, webEngine_, webEngineModel, f16;

async function webModelId(m) {
  if (f16 === undefined) {
    const adapter = await navigator.gpu?.requestAdapter().catch(() => null);
    f16 = !!adapter?.features.has("shader-f16");
  }
  return `${m.base}-${f16 ? "q4f16_1" : "q4f32_1"}-MLC`;
}

// What each model can do in this browser: "ready", "download" (needs a one-time download), or "no" (with a reason).
async function aiAvailability(m) {
  try {
    if (m.kind === "chrome") {
      const opts = { expectedInputs: [{ type: "text", languages: ["en"] }], expectedOutputs: [{ type: "text", languages: ["en"] }] };
      if (globalThis.LanguageModel) {
        const a = await LanguageModel.availability(opts);
        if (a !== "unavailable") return { state: a === "available" ? "ready" : "download", api: "prompt" };
      }
      if (globalThis.Summarizer) {
        const a = await Summarizer.availability({ outputLanguage: "en" });
        if (a !== "unavailable") return { state: a === "available" ? "ready" : "download", api: "summarize" };
      }
      return { state: "no", why: "needs Chrome 138 or newer on a computer that supports built-in AI" };
    }
    if (!navigator.gpu) return { state: "no", why: "this browser doesn't have WebGPU (use a recent Chrome or Edge on a computer)" };
    // Checking WebLLM's cache would mean downloading WebLLM (several MB) on every page, so Unitex
    // remembers which models it has already downloaded instead.
    return { state: store.get("unitex.ai.downloaded", {})[m.id] ? "ready" : "download" };
  } catch (e) { return { state: "no", why: e.message }; }
}

// Models to try, best first: the one chosen before, then ones already on this computer, then ones that download
// by themselves (Chrome's own model can only download after a click, so it goes last).
async function pickModel() {
  const avail = Object.fromEntries(await Promise.all(AI_MODELS.map(async m => [m.id, await aiAvailability(m)])));
  const saved = store.get("unitex.ai.model", "");
  const usable = AI_MODELS.filter(m => avail[m.id].state !== "no");
  const order = [...usable.filter(m => m.id === saved), ...usable.filter(m => avail[m.id].state === "ready"),
    ...usable.filter(m => m.kind === "web"), ...usable];
  const tries = [...new Set(order.map(m => m.id))];
  return { id: tries[0] || "", tries, avail };
}

const stripThink = t => t.replace(/<think>[\s\S]*?(<\/think>|$)/g, "").trimStart();

// Loads a model that runs in the page: one at a time, and only the first time it has to download.
const loadWebModel = (() => {
  let turn = Promise.resolve();
  return (m, onProgress) => (turn = turn.catch(() => {}).then(async () => {
    const id = await webModelId(m);
    if (webEngine_ && webEngineModel === id) return;
    if (!webllm) webllm = await import(WEBLLM_URL);
    const progress = r => onProgress?.(r.progress, /fetch|load/i.test(r.text) ? `Downloading ${m.name} (only the first time)` : `Starting ${m.name}`);
    webEngineModel = "";
    if (!webEngine_) webEngine_ = await webllm.CreateMLCEngine(id, { initProgressCallback: progress });
    else { webEngine_.setInitProgressCallback?.(progress); await webEngine_.reload(id); }
    webEngineModel = id;
    onProgress?.(1, "");
    store.set("unitex.ai.downloaded", { ...store.get("unitex.ai.downloaded", {}), [m.id]: true });
  }));
})();

// Streams an answer. messages: [{ role: "system"|"user"|"assistant", content }]. onText gets the text so far.
async function aiGenerate(m, messages, onText, onProgress, maxTokens = 500) {
  if (m.kind === "chrome") {
    const { api } = await aiAvailability(m);
    const monitor = mon => mon.addEventListener("downloadprogress", e => onProgress?.(e.loaded, "Downloading Gemini Nano"));
    let stream;
    if (api === "prompt") {
      const session = await LanguageModel.create({ initialPrompts: messages.slice(0, -1), monitor,
        expectedInputs: [{ type: "text", languages: ["en"] }], expectedOutputs: [{ type: "text", languages: ["en"] }] });
      stream = session.promptStreaming(messages.at(-1).content);
    } else {
      const summarizer = await Summarizer.create({ type: "tldr", format: "plain-text", length: "medium", outputLanguage: "en", monitor,
        sharedContext: "Search results. Summarise what they say that answers the question." });
      stream = summarizer.summarizeStreaming(messages[0].content, { context: messages.at(-1).content });
    }
    let out = "";
    for await (const chunk of stream) { out = out && chunk.startsWith(out) ? chunk : out + chunk; onText(out); }
    return out;
  }
  await loadWebModel(m, onProgress);
  const msgs = m.base.startsWith("Qwen3") ? messages.map((x, i) => i === messages.length - 1 ? { ...x, content: x.content + " /no_think" } : x) : messages;
  const chunks = await webEngine_.chat.completions.create({ messages: msgs, stream: true, temperature: 0.3, max_tokens: maxTokens });
  let out = "";
  for await (const c of chunks) { out += c.choices[0]?.delta?.content || ""; onText(stripThink(out)); }
  return stripThink(out);
}

// ---------- grounding in the search results ----------

function aiContext(results, n = 8) {
  return results.filter(r => r.title).slice(0, n).map((r, i) => ({ n: i + 1, title: cleanText(r.title), url: r.url, site: host(r.url), text: short(cleanText(r.snippet || ""), 320) }));
}
const cleanText = s => String(s || "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
const sourcesText = ctx => ctx.map(c => `[${c.n}] ${c.title} (${c.site}): ${c.text}`).join("\n");
const systemPrompt = (q, ctx) => ({ role: "system", content:
  `You are Unitex, a search assistant. Answer using these search results for "${q}". ` +
  `Cite the results you use like [1] or [2]. If the results don't answer it, say so briefly and give what general knowledge you're sure of. Be clear and concise.\n\n${sourcesText(ctx)}` });

// Turns an answer into headings, paragraphs and bullet lists, with **bold**, `code` and [n] links to the results.
function aiRich(text, ctx = []) {
  const inline = line => {
    const out = [];
    for (const part of String(line).split(/(\*\*[^*]+\*\*|`[^`]+`|\[\d+(?:,\s*\d+)*\])/)) {
      if (!part) continue;
      if (/^\*\*[^*]+\*\*$/.test(part)) { out.push(el("strong", { textContent: part.slice(2, -2) })); continue; }
      if (/^`[^`]+`$/.test(part)) { out.push(el("code", { textContent: part.slice(1, -1) })); continue; }
      const m = part.match(/^\[(\d+(?:,\s*\d+)*)\]$/);
      if (!m) { out.push(part.replace(/\*\*/g, "")); continue; }
      for (const n of m[1].split(/,\s*/)) {
        const c = ctx.find(x => x.n === +n);
        out.push(c ? el("a", { className: "cite", href: c.url, rel: "noopener", title: `${c.title} (${c.site})`, textContent: n }) : `[${n}]`);
      }
    }
    return out;
  };
  const blocks = [];
  let list = null;
  for (const raw of String(text).split("\n")) {
    const line = raw.trim();
    if (!line) { list = null; continue; }
    const head = line.match(/^#{1,6}\s+(.*)/);
    if (head) { list = null; blocks.push(el("h4", { className: "ai-h" }, ...inline(head[1]))); continue; }
    const bullet = line.match(/^(?:[-*•]|\d+[.)])\s+(.*)/);
    if (bullet) { if (!list) blocks.push(list = el("ul")); list.append(el("li", {}, ...inline(bullet[1]))); }
    else { list = null; blocks.push(el("p", {}, ...inline(line))); }
  }
  return el("div", { className: "ai-rich" }, ...blocks);
}

const progressBar = () => {
  const bar = el("progress", { max: 1, value: 0 }), label = el("span", { className: "hint" });
  return { box: el("div", { className: "ai-progress", hidden: true }, label, bar), set(v, text) { bar.value = v || 0; label.textContent = text ? `${text}… ${v ? Math.round(v * 100) + "%" : ""}` : ""; this.box.hidden = !text; } };
};

// ---------- choosing the AI ----------
// Google's AI answer (through Unitex Helper, no sign-in) or an AI that runs on this computer. The choice is kept in Settings and
// shown on every answer, which also says which one wrote it (and why, when it isn't the one chosen).

const ONLINE_AIS = [
  { id: "google", name: "Google AI Overview", note: "Google's own answer", run: q => googleAnswer(q) },
  { id: "bing", name: "Bing Copilot", note: "OpenAI's models, through Bing", run: q => bingAnswer(q) },
  { id: "brave", name: "Brave AI summary", note: "Brave's own answer", run: q => braveAnswer(q) },
];
// In the AI tab, instead of what Bing's results page shows: the AIs themselves, on their own websites (askSite, below).
const SITE_AIS = [
  { id: "chatgpt", name: "ChatGPT", note: "chatgpt.com" },
  { id: "gemini", name: "Gemini", note: "gemini.google.com" },
  { id: "copilot", name: "Microsoft Copilot", note: "copilot.microsoft.com" },
];
const aiEngine = id => ONLINE_AIS.find(e => e.id === id);
const aiName = id => aiEngine(id)?.name || aiModel(id)?.name || "AI";
const chosenAi = () => (aiEngine(settings.overview) || aiModel(settings.overview)) ? settings.overview : "google";

// The AI picker: Google's answer, then the AIs on this computer, each with what it needs.
function aiSelect(value, onchange, avail = {}) {
  const local = AI_MODELS.map(m => {
    const a = avail[m.id], off = a?.state === "no";
    return el("option", { value: m.id, selected: m.id === value, disabled: off, title: a?.why || "",
      textContent: `${m.name} · ${off ? "not available here" : a?.state === "ready" ? "ready" : m.note + (m.kind === "web" ? ", downloads once" : "")}` });
  });
  const s = el("select", { className: "f-input", ariaLabel: "AI" },
    el("optgroup", { label: "Online, no sign-in (through Unitex Helper)" }, ...ONLINE_AIS.map(e => el("option", { value: e.id, selected: value === e.id, textContent: `${e.name} · ${e.note}${helperVersion() ? "" : " (needs the helper)"}` }))),
    el("optgroup", { label: "On this computer (private)" }, ...local));
  s.onchange = () => onchange(s.value);
  return s;
}

// The order to try: the chosen AI first, then back-ups of the same kind (online ones, or ones on this computer).
async function aiChain(first = chosenAi()) {
  if (!aiEnabled()) return { chain: [], avail: {} };
  const { tries, avail } = await pickModel();
  const ready = tries.filter(m => avail[m]?.state === "ready");
  const engines = helperVersion() ? ONLINE_AIS.map(e => e.id) : [];
  // The chosen AI first. A model chosen by name is used even when it still has to download (with a progress bar).
  // Back-ups stay the same kind as the choice: an online AI is never swapped for one on this computer (or the
  // other way round) without you choosing it.
  const lead = aiEngine(first) ? (helperVersion() ? [first] : []) : (avail[first] && avail[first].state !== "no" ? [first] : []);
  return { chain: [...new Set([...lead, ...(aiEngine(first) ? engines : ready)])], avail };
}

// Runs one way of answering. Returns the text.
async function runAi(id, q, messages, onText, onProgress) {
  if (aiEngine(id)) { const text = await aiEngine(id).run(q); onText(text); return text; }
  const m = aiModel(id);
  if (!m) throw new Error("unknown AI");
  return aiGenerate(m, messages, onText, onProgress);
}

// "By Llama 3.2 1B, on this computer, from the results below" / "By Google AI Overview…". When the chosen AI didn't answer, it says so.
// ChatGPT opens in its own tab with the question filled in (it answers without signing in).
const askChatGpt = q => el("a", { className: "btn-ghost ai-chatgpt", href: `https://chatgpt.com/?q=${encodeURIComponent(q)}`, target: "_blank", rel: "noopener", textContent: "Ask ChatGPT ↗", title: "Opens chatgpt.com with this question" });
function aiByline(used, chosen, why) {
  const where = aiEngine(used) ? `from ${aiName(used).split(" ")[0]}'s results page through Unitex Helper` : "running on this computer, from the results below";
  return `By ${aiName(used)}, ${where}${used !== chosen ? ` · ${aiName(chosen)} ${why || "had no answer"}, so this is the back-up` : ""} · check important facts · `;
}

// ---------- AI overview on the All tab ----------

// Shown as soon as a search starts, so it's clear the overview is coming.
function aiOverviewStart() {
  if (cur().kind !== "web" || !aiEnabled()) return;
  fill($("ai-overview"), el("div", { className: "ai-head" }, el("span", { className: "ai-badge", textContent: "AI" }), el("h2", { textContent: "AI overview" }), el("span", { className: "hint", textContent: `Generating with ${aiName(chosenAi())}…` })),
    el("div", { className: "ai-body" }, el("p", { className: "hint ai-gen", textContent: "Generating…" })));
  $("ai-overview").hidden = false;
}

async function renderAiOverview(q, results) {
  const box = $("ai-overview");
  const id = runId;
  if (!q || cur().kind !== "web" || !aiEnabled()) { box.hidden = true; return; }
  const ctx = aiContext(results);
  const chosen = chosenAi();
  const body = el("div", { className: "ai-body" }, el("p", { className: "hint ai-gen", textContent: `Generating with ${aiName(chosen)}…` }));
  const bar = progressBar();
  const note = el("p", { className: "hint ai-note" });
  const { chain, avail } = await aiChain(chosen);
  if (id !== runId) return;
  const pick = aiSelect(chosen, v => { settings.overview = v; saveSettings(); renderAiOverview(q, results); }, avail);
  // Folded to a few lines with "Show more", like the engines' AI overviews.
  const expand = el("button", { type: "button", className: "ai-expand", textContent: "Show more ▾", onclick() { box.classList.toggle("open"); this.textContent = box.classList.contains("open") ? "Show less ▴" : "Show more ▾"; } });
  expand.hidden = true; // only once there is a long answer
  box.classList.remove("open");
  fill(box, el("div", { className: "ai-head" }, el("span", { className: "ai-badge", textContent: "AI" }), el("h2", { textContent: "AI overview" }), el("label", { className: "ai-model" }, "by ", pick)), bar.box, body, expand, note);
  box.hidden = false;

  let why = "";
  for (const pid of chain) {
    fill(body, el("p", { className: "hint ai-gen", textContent: `Generating with ${aiName(pid)}…` }));
    try {
      const text = await runAi(pid, q, [systemPrompt(q, ctx), { role: "user", content: q }], t => { if (id === runId) { fill(body, aiRich(t, ctx)); expand.hidden = t.length < 350; } }, (v, t) => bar.set(v, t));
      if (id !== runId) return;
      if (!text.trim()) throw new Error("wrote nothing");
      bar.set(0, "");
      pick.value = pid;
      fill(note, aiByline(pid, chosen, why), askChatGpt(q), " ", el("button", { type: "button", className: "btn-ghost", textContent: "Ask follow-up questions →", onclick: () => { tab = "ai"; sub = ""; go(); } }));
      return;
    } catch (e) {
      if (id !== runId) return;
      bar.set(0, "");
      if (pid === chosen) why = /needs Unitex Helper/.test(e.message) ? "needs Unitex Helper" : "couldn't answer";
      console.info("AI overview:", `${aiName(pid)}: ${e.message}`);
    }
  }
  // Like the engines: when there's no overview, there's no overview box.
  box.hidden = true;
}

// ---------- the AI tab ----------
// The page is llama.cpp's own web UI (projects/llama-ui, built into ai/). bridge.js answers what it asks its server with
// this: the AIs above are its models, and a chat's messages go to the one picked in it.

const lastText = m => typeof m?.content === "string" ? m.content : (m?.content || []).map(p => p.text || "").filter(Boolean).join("\n\n");
// Google's, Bing's and Brave's answers come as plain lines: a blank line between paragraphs, none inside a list.
const asMarkdown = t => t.split("\n").reduce((out, l) => out + (out ? /^- /.test(l) && /(^|\n)- [^\n]*$/.test(out) ? "\n" : "\n\n" : "") + l, "");
// [1] becomes a link to that result. A "[1" still being written waits for its end.
const linkCites = (t, ctx, done) => (done ? t : t.replace(/\[[\d,\s]*$/, "")).replace(/\[(\d+(?:,\s*\d+)*)\](?!\()/g, (all, ns) =>
  ns.split(/,\s*/).map(n => { const c = ctx.find(x => x.n === +n); return c ? `[\\[${n}\\]](${c.url})` : `[${n}]`; }).join(""));
// The pages an AI on this computer can lean on: Unitex's own search (search.js; Settings has none).
async function chatContext(q) {
  if (typeof settle !== "function") return [];
  try { return aiContext(mergeMain(await withTimeout(settle(MAIN_SOURCES, q), 12000)).main); } catch { return []; }
}

// The Android app can't open a site next to Unitex yet.
const androidApp = () => /android/i.test(navigator.userAgent) && (location.origin === "http://localhost:8766" || !!document.documentElement.dataset.unitexApp);
const siteAsk = async msg => {
  if (location.origin === "http://localhost:8766") return (await fetch("/app/helper", { method: "POST", body: JSON.stringify({ ai: msg }) })).json(); // in the app
  return new Promise((ok, no) => {
    const id = "ai" + Math.random().toString(36).slice(2), end = r => { clearTimeout(t); removeEventListener("message", on); r.error ? no(new Error(r.error)) : ok(r); };
    const on = e => { if (e.source === window && e.data?.type === "unitex-helper-result" && e.data.id === id) end(e.data); };
    const t = setTimeout(() => end({ error: "Unitex Helper didn't answer" }), 20000);
    addEventListener("message", on);
    postMessage({ type: "unitex-helper-fetch", id, ai: msg }, location.origin);
  });
};
const siteTabs = {}; // the tab each one is open in, and what was asked there: a follow-up goes on in the same chat
async function askSite(ai, messages, onText, onNote, signal) {
  const talk = messages.filter(m => /^(user|assistant)$/.test(m.role)), users = talk.filter(m => m.role === "user").map(lastText), q = users.at(-1);
  const before = JSON.stringify(users.slice(0, -1)), sleep = ms => new Promise(r => setTimeout(r, ms));
  let at = siteTabs[ai.id], state;
  const mine = at && users.length > 1 && at.asked === before && (await siteAsk({ op: "step", tab: at.tab, q: at.q, turn: at.turn }).catch(() => ({ state: "closed" }))).state === "done";
  if (!mine) {
    if (at) siteAsk({ op: "close", tab: at.tab }).catch(() => {});
    onNote(`Opening ${ai.name}`);
    at = siteTabs[ai.id] = { ...(await siteAsk({ op: "open", site: ai.id })), turn: Date.now() };
    // A chat that went on with another AI, or before its window was closed: what was said so far goes along.
    at.q = talk.length > 1 ? `Our conversation so far:\n\n${talk.slice(0, -1).map(m => `${m.role === "user" ? "Me" : "You"}: ${lastText(m)}`).join("\n\n")}\n\nMy next message: ${q}` : q;
  } else { at.q = q; at.turn++; }
  clearTimeout(at.idle);
  at.asked = null;
  let shown = false, told = false, shows = 0, since = Date.now(), sent = "", text = "", info = "";
  const show = async () => { shown = true; shows++; onNote(state === "writing" ? `${ai.name} only goes on writing while you can see its page, so it stays in front until it's done` : `${ai.name} needs you: answer what its page asks (a security check, cookies or a sign-in) and Unitex goes on by itself`); await siteAsk({ op: "show", tab: at.tab }); };
  for (;;) {
    if (signal?.aborted) { siteAsk({ op: "stop", tab: at.tab }).catch(() => {}); throw new Error("stopped"); }
    const r = await siteAsk({ op: "step", tab: at.tab, q: at.q, turn: at.turn });
    if (r.state === "closed") { delete siteTabs[ai.id]; throw new Error("its window was closed"); }
    info = r.info || info;
    if (r.state !== state || (r.text || "") !== text) { state = r.state; if (r.state !== "check" && r.state !== "waiting") since = Date.now(); }
    if (state === "writing" && !told) { told = true; onNote(`${ai.name} is writing`); }
    text = r.text || "";
    if (shown && text && (shows < 2 || state === "done")) { shown = false; siteAsk({ op: "back", tab: at.tab }).catch(() => {}); }
    if (state === "done") { if (shown) siteAsk({ op: "back", tab: at.tab }).catch(() => {}); break; }
    // Whole paragraphs only, since the last one is still being written.
    const whole = text.slice(0, Math.max(0, text.lastIndexOf("\n\n")));
    if (whole.length > sent.length && whole.startsWith(sent) && (whole.match(/^```/gm) || []).length % 2 === 0) { sent = whole; onText(whole, ai.name); }
    if (!shown && state !== "done" && Date.now() - since > (state === "check" ? 4000 : 30000)) await show();
    if (Date.now() - since > (shown ? 300000 : 180000)) throw new Error(`no answer came. Please send this line to get it fixed: ${info}`);
    await sleep(state === "waiting" ? 500 : 800);
  }
  at.asked = JSON.stringify(users);
  at.idle = setTimeout(() => { delete siteTabs[ai.id]; siteAsk({ op: "close", tab: at.tab }).catch(() => {}); }, 15 * 60000);
  return text;
}

let nanoKept = null; // Gemini Nano, kept ready between questions
// The online ones in the AI tab are the AIs' own websites, never what a search engine shows above its results: those
// (ONLINE_AIS) are for the overview on the All tab. (The Android app can't open the websites yet, so it has only those.)
const tabAis = () => androidApp() ? ONLINE_AIS.filter(e => e.id !== "bing") : SITE_AIS;
window.unitexAi = {
  // `start` is the one a new chat begins with. An AI that can't run in this browser isn't listed.
  async models() {
    const { avail } = await pickModel(), first = chosenAi();
    const all = [...tabAis(), ...AI_MODELS.filter(m => avail[m.id].state !== "no")];
    // The last one asked in the AI tab, else the one in Settings if it's in this list, else ChatGPT.
    const last = store.get("unitex.ai.tab", ""), start = all.find(m => m.id === last) || all.find(m => m.id === first) || all[0];
    const running = m => m.kind === "chrome" ? !!nanoKept : !!webEngineModel && webEngineModel.startsWith(m.base + "-");
    return all.map(m => ({ start: m === start, ...(!aiModel(m.id) ? { id: m.name, cloud: true, loaded: true }
      : { id: m.name, loaded: running(m), download: avail[m.id].state === "ready" ? "" : (m.note.match(/about [\d.]+ GB/) || ["once"])[0] }) }));
  },
  // Gets one of this computer's AIs ready to answer, or lets go of its memory again.
  async load(name, onProgress) {
    const m = AI_MODELS.find(x => x.name === name); if (!m) return;
    if (m.kind === "web") return loadWebModel(m, onProgress);
    if (nanoKept || !globalThis.LanguageModel) { nanoKept ||= {}; return; }
    nanoKept = await LanguageModel.create({ monitor: mon => mon.addEventListener("downloadprogress", e => onProgress?.(e.loaded, "")),
      expectedInputs: [{ type: "text", languages: ["en"] }], expectedOutputs: [{ type: "text", languages: ["en"] }] });
  },
  async unload(name) {
    const m = AI_MODELS.find(x => x.name === name); if (!m) return;
    if (m.kind === "chrome") { nanoKept?.destroy?.(); nanoKept = null; }
    else if (webEngineModel?.startsWith(m.base + "-")) { webEngineModel = ""; await webEngine_?.unload?.(); }
  },
  // onText gets the whole answer so far, onNote what it's waiting for (a download). Returns { text, model }.
  async answer({ model, messages, maxTokens, onText, onNote, signal }) {
    const chosen = [...tabAis(), ...AI_MODELS].find(m => m.name === model)?.id || tabAis()[0].id; // (an older chat can name one that's gone)
    store.set("unitex.ai.tab", chosen);
    const asked = messages.filter(m => m.role === "user").map(lastText), q = (asked.at(-1) || "").trim();
    if (!q) throw new Error("There's no question to answer.");
    const site = SITE_AIS.find(s => s.id === chosen);
    if (site) {
      if (!helperVersion()) throw new Error(`${site.name} is asked on its own website, which Unitex Helper opens out of sight. Install Unitex Helper, or pick an AI on this computer.`);
      if (versionLess(helperVersion(), "1.26.2")) throw new Error(`${site.name} needs Unitex Helper 1.26.2 (you have ${helperVersion()}). Update it, or pick another AI.`);
      try { return { text: await askSite(site, messages, onText, onNote, signal), model: site.name }; }
      catch (e) { throw new Error(`${site.name} couldn't answer: ${e.message}.`); }
    }
    if (aiEngine(chosen) && !helperVersion()) throw new Error(`${aiName(chosen)} is read through Unitex Helper, which isn't installed. Install it, or pick an AI on this computer.`);
    if (aiEngine(chosen) && q.length > 1500) throw new Error(`${aiName(chosen)} only takes a short question. Pick an AI on this computer for long texts and files.`);
    // A short follow-up keeps the topic of the chat, since a results page only sees this one question.
    const topic = asked[0].trim(), alone = asked.length < 2 || q.split(/\s+/).length >= 4 || q.toLowerCase().includes(topic.toLowerCase());
    const { chain } = await aiChain(chosen);
    let ctx = null, last;
    for (const id of chain) {
      if (signal?.aborted) break;
      const note = id === chosen ? "" : `*${aiName(chosen)} had no answer, so this is from ${aiName(id)}.*\n\n`;
      try {
        if (aiEngine(id)) {
          const text = await aiEngine(id).run(alone ? q : `${topic} ${q}`);
          return { text: note + asMarkdown(text), model: aiName(id) };
        }
        if (!ctx) { onNote("Reading the search results"); ctx = await chatContext((alone ? q : `${topic} ${q}`).slice(0, 200)); }
        const own = messages.filter(m => m.role === "system").map(lastText).join("\n"), sys = systemPrompt(q.slice(0, 200), ctx);
        const talk = messages.filter(m => /^(user|assistant)$/.test(m.role)).map(m => ({ role: m.role, content: lastText(m) }));
        const stop = () => webEngine_?.interruptGenerate?.();
        signal?.addEventListener("abort", stop);
        let text;
        try { text = await aiGenerate(aiModel(id), [{ ...sys, content: own ? `${own}\n\n${sys.content}` : sys.content }, ...talk], t => onText(note + linkCites(t, ctx), aiName(id)), (v, t) => t && onNote(`${t}: ${Math.round((v || 0) * 100)}%`), maxTokens > 0 ? maxTokens : 1500); }
        finally { signal?.removeEventListener("abort", stop); }
        if (!text.trim()) throw new Error("wrote nothing");
        return { text: note + linkCites(text, ctx, true), model: aiName(id) };
      } catch (e) { last = e; }
    }
    throw new Error(`${aiName(chosen)} couldn't answer${last ? ` (${last.message})` : ""}. Ask it another way, or pick another AI.`);
  },
};
