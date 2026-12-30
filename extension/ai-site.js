// Asks ChatGPT, Gemini or Copilot a question on its own website, the way you would: types it in the page's box, sends it
// and reads the answer. Runs only in the tab Unitex Helper opened for a question you asked in Unitex (background.js; in the
// Unitex app, main.js). It doesn't answer sign-ins or security checks: then Unitex shows you the tab.
// step() is called again and again, does whatever is next, and says how far it is.
globalThis.unitexAiSite ??= (() => {
  const host = location.hostname, KEY = "unitex.ask";
  const SITES = {
    "chatgpt.com": { box: "#prompt-textarea", send: "[data-testid=send-button], #composer-submit-button", stop: "[data-testid=stop-button]", answer: "[data-message-author-role=assistant]", text: ".markdown" },
    "gemini.google.com": { box: "rich-textarea [contenteditable=true], .ql-editor[contenteditable=true]", send: "button.send-button, button[aria-label='Send message']", stop: "button.send-button.stop, button[aria-label='Stop response']", answer: "model-response", text: "message-content .markdown, message-content" },
    "copilot": { box: "#userInput, textarea[data-testid=composer-input]", send: "[data-testid=submit-button]", stop: "[data-testid=stop-button]", answer: "[data-content=ai-message], [data-testid=ai-message]", text: null },
  };
  const site = SITES[host] || (/(^|\.)copilot\.(microsoft\.)?com$/.test(host) ? SITES.copilot : null);
  const seen = e => { const r = e.getBoundingClientRect(); return r.width > 20 && r.height > 8 && getComputedStyle(e).visibility !== "hidden"; };
  const all = q => [...document.querySelectorAll(q)];
  // The site's own names first; if it changed them, the page's only text box and the button in its form.
  const box = () => all(site.box).find(seen) || all("textarea, [contenteditable=true]").filter(e => seen(e) && !e.readOnly).at(-1);
  const stopBtn = () => all(site.stop).find(seen);
  const sendBtn = () => all(site.send).find(b => seen(b) && !b.matches(site.stop)) || box()?.closest("form")?.querySelector("button[type=submit]");
  const answers = () => { const a = all(site.answer); return a.length ? a : all(".markdown, .prose"); };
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
      if (!site) return { state: "check" }; // a sign-in page
      const s = load();
      if (s.turn !== turn) { Object.assign(s, { turn, phase: "fill", before: answers().length }); last = ""; still = 0; sawStop = false; tries = 0; }
      if (s.phase === "fill") {
        const b = box();
        if (!b) return { state: "waiting" };
        s.before = answers().length; fill(b, q); s.phase = "send"; save(s);
        return { state: "asking" };
      }
      if (s.phase === "send") {
        const b = box(), left = b ? boxText(b) : "";
        if (stopBtn() || answers().length > s.before || (tries && b && !left)) { s.phase = "read"; save(s); return { state: "writing", text: "" }; }
        if (b && !left) { s.phase = "fill"; save(s); return { state: "waiting" }; } // the page cleared it while it was starting
        const btn = sendBtn(); tries++;
        if (btn && !btn.disabled && btn.getAttribute("aria-disabled") !== "true") btn.click();
        else if (tries > 4) b?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true, cancelable: true }));
        return { state: tries > 12 ? "check" : "asking" };
      }
      const list = answers(), a = list.length > s.before ? list.at(-1) : null;
      if (!a) return { state: "writing", text: "" };
      const text = md((site.text && a.querySelector(site.text)) || a), busy = !!stopBtn();
      sawStop ||= busy;
      if (text !== last || busy || !text) { last = text; still = Date.now(); }
      // Finished: its Stop button is gone and nothing changed for a moment (longer if it never showed one).
      return { state: text && Date.now() - still > (sawStop ? 1500 : 6000) ? "done" : "writing", text };
    },
    stop() { stopBtn()?.click(); return { state: "stopped" }; },
  };
})();
