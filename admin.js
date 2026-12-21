// The admin page editor: turned on in this browser at admin/ (password), off with "Exit admin". Pick any element on
// the page, change its text or its font (family, size, weight, style, colour, background), and write a note on it.
// Changes and notes are kept in this browser (and shown again on the next visit); Export gives a file listing each
// one with the page and the element (a CSS selector, its tag and text) so they can be made in the site itself.
// Pages shown inside a frame (the shop, videos, apps, games) are on the same site, so their elements can be picked
// too: they're listed with the frame's own page and an "iframe.frontend >>" selector.
(() => {
  if (localStorage.getItem("unitex.admin") !== "1") return;
  const KEY = "unitex.admin.log";
  const page = location.pathname.replace(/^.*\/Unitex\//, "/").replace(/index\.html$/, "") || "/";
  const load = () => { try { return { changes: [], notes: [], ...JSON.parse(localStorage.getItem(KEY) || "{}") }; } catch { return { changes: [], notes: [] }; } };
  const save = log => localStorage.setItem(KEY, JSON.stringify(log));
  const FONTS = ["", "Inter", "system-ui", "Arial", "Helvetica", "Verdana", "Tahoma", "Trebuchet MS", "Georgia", "Times New Roman", "Garamond", "Courier New", "Comic Sans MS", "Impact"];

  // A selector that finds the element again: its id, or the path of tags (with up to 2 classes and its place among
  // same-tag siblings) from the nearest parent with an id, or from <body>.
  function selectorOf(el) {
    const parts = [];
    const doc = el.ownerDocument;
    for (let n = el; n && n.nodeType === 1 && n !== doc.body && n !== doc.documentElement; n = n.parentElement) {
      if (n.id) { parts.unshift("#" + CSS.escape(n.id)); return parts.join(" > "); }
      let s = n.tagName.toLowerCase();
      const cls = [...n.classList].filter(c => !/^ux-/.test(c)).slice(0, 2);
      if (cls.length) s += "." + cls.map(c => CSS.escape(c)).join(".");
      const same = n.parentElement ? [...n.parentElement.children].filter(x => x.tagName === n.tagName) : [];
      if (same.length > 1) s += `:nth-of-type(${same.indexOf(n) + 1})`;
      parts.unshift(s);
    }
    return ["body", ...parts].join(" > ");
  }
  const snippet = el => (el.innerText || el.getAttribute?.("aria-label") || el.getAttribute?.("alt") || "").replace(/\s+/g, " ").trim().slice(0, 120);
  const inFrame = el => el.ownerDocument !== document;
  const framePage = el => { try { return el.ownerDocument.defaultView.location.pathname.replace(/^.*\/Unitex\//, "/"); } catch { return "(frame)"; } };
  const describe = el => ({ page: inFrame(el) ? `${page} › frame ${framePage(el)}` : page, selector: (inFrame(el) ? "iframe.frontend >> " : "") + selectorOf(el), tag: el.tagName.toLowerCase(), text: snippet(el) });

  // Changes saved earlier come back on this page (again a little later too: much of Unitex is drawn after loading).
  function reapply() {
    for (const c of load().changes) {
      // A change inside a frame (the shop, apps…) is kept with "page › frame /path" and an "iframe.frontend >>" selector.
      const [, framePath] = c.page.split(" › frame ");
      if (c.page.split(" › frame ")[0] !== page) continue;
      let el; try {
        if (framePath) { for (const f of document.querySelectorAll("iframe")) { try { const d = f.contentDocument; if (d && framePage(d.body) === framePath) el = d.querySelector(c.selector.replace(/^iframe\.frontend >> /, "")); } catch {} } }
        else el = document.querySelector(c.selector);
      } catch {}
      if (!el || el.closest("#ux-admin")) continue;
      if (c.kind === "text" && el.innerHTML !== c.html) el.innerHTML = c.html;
      if (c.kind === "style") el.style.setProperty(c.prop, c.after);
    }
  }

  const css = `
#ux-admin { position: fixed; right: 16px; bottom: 16px; z-index: 2147483000; width: 300px; max-height: 80vh; overflow: auto; padding: 12px; border-radius: 14px;
  background: #1b1b25; color: #f2f2f7; font: 13px/1.4 Inter, system-ui, sans-serif; box-shadow: 0 10px 40px rgb(0 0 0 / .35); }
#ux-admin * { box-sizing: border-box; font: inherit; }
#ux-admin h4 { margin: 0 0 8px; font-size: 14px; font-weight: 700; display: flex; justify-content: space-between; align-items: center; }
#ux-admin .ux-row { display: flex; gap: 6px; flex-wrap: wrap; margin: 6px 0; align-items: center; }
#ux-admin button, #ux-admin select, #ux-admin input, #ux-admin textarea { border: 1px solid #3a3a4a; border-radius: 8px; background: #2a2a38; color: inherit; padding: 6px 8px; }
#ux-admin button { cursor: pointer; } #ux-admin button:hover { background: #3a3a4e; } #ux-admin button.on { background: #5b5bd6; border-color: #5b5bd6; }
#ux-admin textarea { width: 100%; min-height: 60px; resize: vertical; }
#ux-admin .ux-sel { padding: 6px 8px; border-radius: 8px; background: #2a2a38; word-break: break-all; font-family: ui-monospace, monospace; font-size: 11px; color: #c7c7ff; }
#ux-admin .ux-muted { color: #9a9ab0; font-size: 12px; }
#ux-admin input[type=color] { width: 34px; height: 30px; padding: 2px; }
#ux-admin input[type=number] { width: 64px; }
#ux-admin.min > :not(h4) { display: none; }
.ux-hover { outline: 2px dashed #5b5bd6 !important; outline-offset: 2px !important; cursor: crosshair !important; }
.ux-picked { outline: 3px solid #f59e0b !important; outline-offset: 2px !important; }`;
  const start = () => {
    document.head.appendChild(Object.assign(document.createElement("style"), { textContent: css }));
    const box = document.createElement("div");
    box.id = "ux-admin";
    box.innerHTML = `
      <h4><span>✎ Admin editor</span><span><button type="button" data-a="min" title="Minimise">–</button></span></h4>
      <div class="ux-row"><button type="button" data-a="pick">Select element</button><button type="button" data-a="edit" disabled>Edit text</button></div>
      <div class="ux-sel" data-v="sel">Nothing selected. Press “Select element”, then click anything on the page (Esc stops).</div>
      <div class="ux-row"><select data-s="font-family" title="Font">${FONTS.map(f => `<option value="${f}">${f || "Font…"}</option>`).join("")}</select>
        <input type="number" data-s="font-size" min="6" max="200" placeholder="px" title="Size (px)"></div>
      <div class="ux-row"><select data-s="font-weight" title="Weight"><option value="">Weight…</option>${[300, 400, 500, 600, 700, 800, 900].map(w => `<option>${w}</option>`).join("")}</select>
        <button type="button" data-a="italic" title="Italic"><i>I</i></button><button type="button" data-a="underline" title="Underline"><u>U</u></button>
        <label title="Text colour">A <input type="color" data-s="color"></label><label title="Background">▣ <input type="color" data-s="background-color"></label></div>
      <textarea data-v="note" placeholder="Note about this element (what should change)…"></textarea>
      <div class="ux-row"><button type="button" data-a="note">Add note</button><span class="ux-muted" data-v="count"></span></div>
      <div class="ux-row"><button type="button" data-a="export">Export notes &amp; changes</button><button type="button" data-a="undo">Undo this page's changes</button></div>
      <div class="ux-row"><button type="button" data-a="clear">Clear all</button><button type="button" data-a="exit">Exit admin</button></div>`;
    document.body.appendChild(box);
    const $ = q => box.querySelector(q);
    let picking = false, hover = null, picked = null, editing = null, beforeHtml = "";

    const count = () => { const l = load(); $('[data-v="count"]').textContent = `${l.notes.length} note${l.notes.length === 1 ? "" : "s"}, ${l.changes.length} change${l.changes.length === 1 ? "" : "s"} saved`; };
    const record = change => { const l = load(); const i = l.changes.findIndex(c => c.page === change.page && c.selector === change.selector && c.kind === change.kind && c.prop === change.prop);
      if (i >= 0) change.before = l.changes[i].before, l.changes[i] = change; else l.changes.push(change); save(l); count(); };
    const select = el => {
      picked?.classList.remove("ux-picked");
      picked = el; el.classList.add("ux-picked");
      const d = describe(el);
      $('[data-v="sel"]').textContent = `${d.selector}\n<${d.tag}> ${d.text ? "“" + d.text.slice(0, 60) + "”" : ""}`;
      $('[data-a="edit"]').disabled = false;
      const cs = el.ownerDocument.defaultView.getComputedStyle(el);
      $('[data-s="font-size"]').value = parseFloat(cs.fontSize) || "";
      $('[data-s="font-family"]').value = ""; $('[data-s="font-weight"]').value = "";
      const hex = c => { const m = c.match(/\d+(\.\d+)?/g); return m ? "#" + m.slice(0, 3).map(n => (+n).toString(16).padStart(2, "0")).join("") : "#000000"; };
      $('[data-s="color"]').value = hex(cs.color); $('[data-s="background-color"]').value = hex(cs.backgroundColor);
    };
    const style = (prop, value) => {
      if (!picked) return;
      const before = picked.style.getPropertyValue(prop) || getComputedStyle(picked).getPropertyValue(prop);
      if (value) picked.style.setProperty(prop, value); else picked.style.removeProperty(prop);
      record({ ...describe(picked), kind: "style", prop, before, after: value, at: new Date().toISOString() });
    };
    const stopEdit = () => {
      if (!editing) return;
      const el = editing; editing = null;
      el.contentEditable = "false"; el.removeAttribute("contenteditable");
      $('[data-a="edit"]').classList.remove("on"); $('[data-a="edit"]').textContent = "Edit text";
      if (el.innerHTML !== beforeHtml) {
        const tmp = document.createElement("div"); tmp.innerHTML = beforeHtml;
        const full = n => (n.innerText || n.textContent || "").replace(/\s+/g, " ").trim().slice(0, 4000);
        record({ ...describe(el), kind: "text", before: full(tmp), after: full(el), html: el.innerHTML, at: new Date().toISOString() });
      }
    };

    // Picking: the element under the pointer is outlined; a click picks it instead of doing what it does.
    const over = e => { if (!picking || box.contains(e.target)) return; hover?.classList.remove("ux-hover"); hover = e.target; hover.classList.add("ux-hover"); };
    const click = e => {
      if (!picking || box.contains(e.target)) return;
      e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
      hover?.classList.remove("ux-hover"); picking = false; $('[data-a="pick"]').classList.remove("on");
      select(e.target);
    };
    // The page itself and every same-site frame in it (the shop, videos, apps, games), as they appear.
    const hook = doc => {
      if (doc.__uxAdmin) return; doc.__uxAdmin = true;
      if (doc !== document) doc.head?.appendChild(Object.assign(doc.createElement("style"), { textContent: ".ux-hover { outline: 2px dashed #5b5bd6 !important; outline-offset: 2px !important; cursor: crosshair !important; } .ux-picked { outline: 3px solid #f59e0b !important; outline-offset: 2px !important; }" }));
      doc.addEventListener("mouseover", over, true);
      doc.addEventListener("click", click, true);
      for (const t of ["mousedown", "mouseup", "pointerdown", "pointerup", "submit"]) doc.addEventListener(t, e => { if (picking && !box.contains(e.target)) { e.preventDefault(); e.stopPropagation(); } }, true);
      if (doc !== document) doc.addEventListener("keydown", e => { if (e.key === "Escape") document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); }, true);
    };
    hook(document);
    setInterval(() => { for (const f of document.querySelectorAll("iframe")) { try { const d = f.contentDocument; if (d?.body && !d.__uxAdmin) { hook(d); reapply(); } } catch {} } }, 1000);
    document.addEventListener("keydown", e => { if (e.key === "Escape") { if (picking) { picking = false; hover?.classList.remove("ux-hover"); $('[data-a="pick"]').classList.remove("on"); } stopEdit(); } }, true);

    box.addEventListener("click", e => {
      const a = e.target.closest("[data-a]")?.dataset.a;
      if (!a) return;
      if (a === "min") box.classList.toggle("min");
      if (a === "pick") { stopEdit(); picking = !picking; $('[data-a="pick"]').classList.toggle("on", picking); }
      if (a === "edit" && picked) {
        if (editing) return stopEdit();
        editing = picked; beforeHtml = picked.innerHTML;
        picked.contentEditable = "true"; picked.focus();
        $('[data-a="edit"]').classList.add("on"); $('[data-a="edit"]').textContent = "Done editing";
      }
      if (a === "italic" && picked) style("font-style", getComputedStyle(picked).fontStyle === "italic" ? "normal" : "italic");
      if (a === "underline" && picked) style("text-decoration", /underline/.test(getComputedStyle(picked).textDecorationLine) ? "none" : "underline");
      if (a === "note") {
        const text = $('[data-v="note"]').value.trim();
        if (!picked || !text) { $('[data-v="sel"]').textContent = picked ? "Write the note first." : "Select an element first."; return; }
        const l = load(); l.notes.push({ ...describe(picked), note: text, at: new Date().toISOString() }); save(l);
        $('[data-v="note"]').value = ""; count();
      }
      if (a === "export") exportAll();
      if (a === "undo") { const l = load(); l.changes = l.changes.filter(c => c.page.split(" › frame ")[0] !== page); save(l); location.reload(); }
      if (a === "clear" && confirm("Delete every saved note and change, on every page?")) { localStorage.removeItem(KEY); location.reload(); }
      if (a === "exit") { localStorage.removeItem("unitex.admin"); location.reload(); }
    });
    box.addEventListener("change", e => {
      const p = e.target.dataset.s;
      if (!p) return;
      style(p, p === "font-size" ? (e.target.value ? e.target.value + "px" : "") : e.target.value);
    });
    count();
  };

  // One file listing every note and change: page, element (selector, tag, its text), and what to do.
  function exportAll() {
    const l = load(), when = new Date().toISOString().slice(0, 16).replace("T", " ");
    const el = x => `- Page: \`${x.page}\`\n- Element: \`${x.selector}\` (<${x.tag}>)${x.text ? `\n- Its text: "${x.text}"` : ""}`;
    const md = [`# Unitex admin notes (${when})`, "", `${l.notes.length} notes, ${l.changes.length} changes.`, "",
      "## Notes", "", ...(l.notes.length ? l.notes.map((n, i) => `### Note ${i + 1}\n${el(n)}\n- Note: ${n.note}\n`) : ["(none)", ""]),
      "## Changes made in the editor", "", ...(l.changes.length ? l.changes.map((c, i) => `### Change ${i + 1}\n${el(c)}\n` +
        (c.kind === "text" ? `- Text changed from: "${c.before}"\n- To: "${c.after}"\n` : `- Style \`${c.prop}\`: ${c.before || "(default)"} → ${c.after || "(removed)"}\n`)) : ["(none)", ""]),
      "", "<details><summary>Raw data (JSON)</summary>", "", "```json", JSON.stringify(l, null, 2), "```", "</details>", ""].join("\n");
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(new Blob([md], { type: "text/markdown" })), download: `unitex-admin-notes-${new Date().toISOString().slice(0, 10)}.md` });
    document.body.appendChild(a); a.click(); a.remove();
    navigator.clipboard?.writeText(md).catch(() => {});
  }

  const go = () => { start(); reapply(); setTimeout(reapply, 2500); };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", go); else go();
})();
