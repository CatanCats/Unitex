// Asks ChatGPT, Gemini or Copilot a question on its own website, the way you would: types it in the page's box, sends it
// and reads the answer. Runs only in the tab Unitex Helper opened for a question you asked in Unitex (background.js; in the
// Unitex app, main.js). It doesn't answer sign-ins or security checks: then Unitex shows you the tab.
// step() is called again and again, does whatever is next, and says how far it is.
globalThis.unitexAiSite ??= (() => {
  const host = location.hostname, KEY = "unitex.ask";
  // The names each site gives its parts, newest first. They change: what isn't found by name is found by what it does (below).
  const SITES = {
    "chatgpt.com": { box: "form[data-chatgpt-composer] [contenteditable=true], .ProseMirror[role=textbox], #prompt-textarea", send: "button[data-composer-submit], [data-testid=send-button], #composer-submit-button, button[aria-label='Send prompt']", stop: "[data-testid=stop-button]", answer: ["[data-message-author-role=assistant]", "[data-turn=assistant]", "[class*='MarkdownRoot-']"], text: ".markdown, [class*='MarkdownRoot-']" },
    "gemini.google.com": { box: "rich-textarea [contenteditable=true], .ql-editor[contenteditable=true]", send: "button.send-button, button[aria-label='Send message']", stop: "button.send-button.stop", answer: ["model-response"], text: "message-content .markdown, message-content" },
    "copilot": { box: "#userInput, textarea[data-testid=composer-input]", send: "[data-testid=submit-button]", stop: "[data-testid=stop-button]", answer: ["[data-content=ai-message]", "[data-testid=ai-message]"], text: null },
  };
  const site = SITES[host] || (/(^|\.)copilot\.(microsoft\.)?com$/.test(host) ? SITES.copilot : null);
  const seen = e => { const r = e.getBoundingClientRect(); return r.width > 20 && r.height > 8 && getComputedStyle(e).visibility !== "hidden"; };
  const all = q => [...document.querySelectorAll(q)];
  const SIDE = "nav, aside, header, [role=navigation], [role=dialog]";
  const label = b => `${b.getAttribute("aria-label") || b.title || b.innerText || ""}`.trim();
  const box = () => all(site.box).find(seen) || all("textarea, [contenteditable=true], [role=textbox]").filter(e => seen(e) && !e.readOnly && !e.closest(SIDE)).at(-1);
  const stopBtn = () => all(site.stop).find(seen) || all("button").find(b => /^stop\b/i.test(label(b)) && seen(b) && !b.closest(SIDE));
  const sendBtn = () => {
    const ok = b => seen(b) && !/^stop\b/i.test(label(b)) && !b.matches(site.stop), named = all(site.send).find(ok); if (named) return named;
    for (let e = box()?.parentElement, i = 0; e && i < 8; e = e.parentElement, i++) { const b = [...e.querySelectorAll("button")].filter(ok), f = b.find(x => /^(send|submit)\b/i.test(label(x))) || b.find(x => x.getAttribute("type") === "submit"); if (f) return f; }
  };
  const bare = t => (t || "").replace(/\s+/g, "");
  // Your question as the page shows it, in the conversation (not in the box or the list of chats).
  const asked = q => { const want = bare(q), key = want.slice(0, 80), b = box(); return all("div, p, span, article, section, h1, h2, h3, h4, h5, h6, user-query").filter(e => { const t = bare(e.textContent); return t.length <= want.length + 60 && t.includes(key) && !b?.contains(e) && !e.contains(b) && !e.closest(SIDE) && seen(e); }); };
  const counts = q => ({ names: site.answer.map(n => all(n).length), asked: asked(q).length });
  const WAIT = /^\W*(thinking|thought|reasoning|searching|looking|analy[sz]ing|working|generating|just a (sec|moment)|one moment)\b.{0,60}$/i;
  // What came since the question was sent: the answers by name, else whatever follows the question on the page.
  function answer(q, before) {
    const clean = t => WAIT.test(t) ? "" : t;
    for (const [i, n] of site.answer.entries()) {
      const now = all(n).slice(before.names[i] || 0).filter((e, _, l) => !l.some(o => o !== e && o.contains(e)));
      const text = clean(now.map(e => { const t = site.text ? [...e.querySelectorAll(site.text)].filter((x, _, l) => !l.some(o => o !== x && o.contains(x))) : []; return t.map(md).join("\n\n") || md(e); }).filter(Boolean).join("\n\n"));
      if (text) return { text, how: n };
    }
    const mine = asked(q), b = box(); if (mine.length <= before.asked) return { text: "", how: "question not shown" };
    // The first new one: an answer often repeats the question.
    let i = before.asked; while (mine[i + 1] && mine[i].contains(mine[i + 1])) i++;
    for (let e = mine[i]; e && e !== document.body && !e.contains(b); e = e.parentElement) {
      const parts = []; for (let n = e.nextElementSibling; n && !n.contains(b) && !n.matches("form, footer"); n = n.nextElementSibling) if (seen(n)) parts.push(md(n));
      const text = clean(parts.filter(Boolean).join("\n\n")); if (text) return { text, how: "after the question", loose: true };
    }
    return { text: "", how: "nothing after the question" };
  }
  // Where it is, for a report when no answer comes: names of the page's parts, none of its text.
  const look = (q, s, how) => {
    const chain = []; for (let e = asked(q).at(-1); e && e !== document.body && chain.length < 7; e = e.parentElement) chain.push(e.tagName.toLowerCase() + [...e.attributes].filter(a => /^(data-|role$)/.test(a.name)).slice(0, 3).map(a => `[${a.name}]`).join(""));
    return `${host}; ${s.phase}; box ${box() ? "yes" : "no"}; send ${sendBtn() ? "yes" : "no"}; stop ${stopBtn() ? "yes" : "no"}; ${how || "-"}; tab ${document.visibilityState}; ${chain.join(" < ")}`;
  };
  // The page is a security check, a sign-in or a cookie question instead of the chat.
  const gate = () => /just a moment|attention required|verify you are/i.test(document.title) || /^\/(auth|login|signin|consent)\b/.test(location.pathname) || !!document.querySelector("iframe[src*='challenges.cloudflare.com'], #challenge-form, #challenge-running");
  const boxText = b => (b.value ?? b.innerText ?? "").trim();
  const load = () => { try { return JSON.parse(sessionStorage.getItem(KEY) || "{}"); } catch { return {}; } };
  const save = s => { try { sessionStorage.setItem(KEY, JSON.stringify(s)); } catch {} };

  function fill(b, q) {
    b.focus();
    if ("value" in b) {
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(b), "value").set.call(b, q);
      b.dispatchEvent(new InputEvent("input", { bubbles: true, data: q, inputType: "insertText" }));
      return;
    }
    getSelection().selectAllChildren(b);
    if (!document.execCommand("insertText", false, q) || !boxText(b)) {
      b.replaceChildren(...q.split("\n").map(l => Object.assign(document.createElement("p"), { textContent: l })));
      b.dispatchEvent(new InputEvent("input", { bubbles: true, data: q, inputType: "insertText" }));
    }
  }

  // An answer's page as Markdown, without its buttons.
  const SKIP = "button, svg, style, script, noscript, textarea, input, [aria-hidden=true], .sr-only, .cdk-visually-hidden, sup button";
  function md(root) {
    const kids = (n, c) => [...n.childNodes].map(x => walk(x, c)).join("");
    const walk = (n, c) => {
      if (n.nodeType === 3) return n.nodeValue.replace(/\s+/g, " ");
      if (n.nodeType !== 1) return "";
      const tex = n.matches(".katex, math") && n.querySelector("annotation"); if (tex) { const t = tex.textContent.trim(); return n.closest(".katex-display") ? `\n\n$$${t}$$\n\n` : `$${t}$`; }
      if (n.matches(SKIP)) return "";
      const t = n.tagName;
      if (t === "PRE") { const code = n.querySelector("code") || n, lang = (code.className.match(/language-([\w+-]+)/) || [])[1] || ""; return `\n\n\`\`\`${lang}\n${code.textContent.replace(/\n$/, "")}\n\`\`\`\n\n`; }
      if (t === "CODE") return "`" + n.textContent + "`";
      if (t === "BR") return "\n";
      if (t === "HR") return "\n\n---\n\n";
      if (/^(B|STRONG)$/.test(t)) { const s = kids(n, c).trim(); return s && `**${s}**`; }
      if (/^(I|EM)$/.test(t)) { const s = kids(n, c).trim(); return s && `*${s}*`; }
      if (t === "A") { const s = kids(n, c).trim(); return s && /^https?:/.test(n.href) ? `[${s.replace(/[[\]]/g, "")}](${n.href})` : s; }
      if (/^H[1-6]$/.test(t)) return `\n\n${"#".repeat(Math.max(2, +t[1]))} ${kids(n, c).trim()}\n\n`;
      if (/^(UL|OL)$/.test(t)) {
        const items = [...n.children].filter(x => x.tagName === "LI").map((li, i) => `${t === "OL" ? `${(+n.start || 1) + i}.` : "-"} ${kids(li, c).trim().replace(/\n{2,}/g, "\n").replace(/\n/g, "\n   ")}`);
        return `\n\n${items.join("\n")}\n\n`;
      }
      if (t === "TABLE") {
        const rows = [...n.rows].map(r => `| ${[...r.cells].map(x => kids(x, c).trim().replace(/\s*\n\s*/g, " ").replace(/\|/g, "\\|")).join(" | ")} |`);
        rows.splice(1, 0, `|${" --- |".repeat(n.rows[0]?.cells.length || 1)}`);
        return `\n\n${rows.join("\n")}\n\n`;
      }
      if (t === "BLOCKQUOTE") return `\n\n${kids(n, c).trim().replace(/^/gm, "> ")}\n\n`;
      if (/^(P|DIV|SECTION|ARTICLE)$/.test(t)) return `\n\n${kids(n, c).trim()}\n\n`;
      return kids(n, c);
    };
    return walk(root, {}).replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  }

  let last = "", still = 0, sawStop = false, tries = 0;
  return {
    step(q, turn) {
      if (!site) return { state: "check", info: host }; // a sign-in page
      const s = load(), say = (state, how, more) => ({ state, info: look(q, s, how), ...more });
      if (s.turn !== turn) { Object.assign(s, { turn, phase: "fill" }); last = ""; still = 0; sawStop = false; tries = 0; }
      if (s.phase === "fill") {
        const b = box();
        if (!b) return say(gate() ? "check" : "waiting");
        s.before = counts(q); fill(b, q); s.phase = "send"; save(s);
        return say("asking");
      }
      if (s.phase === "send") {
        const b = box(), left = b ? boxText(b) : "";
        if (stopBtn() || answer(q, s.before).text || (tries && b && !left)) { s.phase = "read"; save(s); return say("writing", "", { text: "" }); }
        if (b && !left) { s.phase = "fill"; save(s); return say("waiting"); } // the page cleared it while it was starting
        const btn = sendBtn(), ready = btn && !btn.disabled && btn.getAttribute("aria-disabled") !== "true"; tries++;
        if (ready && tries < 5) btn.click();
        else if (!btn || tries > 4) b?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true, cancelable: true }));
        return say(tries > 12 ? "check" : "asking");
      }
      const { text, how, loose } = answer(q, s.before), busy = !!stopBtn();
      sawStop ||= busy;
      if (text !== last || busy || !text) { last = text; still = Date.now(); }
      // Finished: its Stop button is gone and nothing changed for a moment (longer if it never showed one).
      return say(text && Date.now() - still > (sawStop ? 1500 : loose ? 10000 : 6000) ? "done" : "writing", how, { text });
    },
    stop() { stopBtn()?.click(); return { state: "stopped" }; },
  };
})();
