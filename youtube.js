// Port of Materialious (github.com/Materialious/Materialious, AGPL-3.0) to Unitex.
// YouTube inside Unitex through Invidious's API, the way Materialious reads it: search, a watch page
// (player that the Invidious server streams with local=true, chapters, comments, related videos,
// SponsorBlock skipping), channel pages and a home page with Trending / Popular / Subscriptions.
// Exports only window.YT_SOURCE, window.openYtWatch, window.openYtChannel and window.renderYtHome.
(() => {
  "use strict";

  // ---------- Invidious servers ----------
  // Public Invidious servers that let other websites read their API (Materialious's own default is
  // invidious.materialio.us). api.invidious.io's list is added when it can be read; the server that
  // answered last is remembered and asked first next time.
  const DEFAULT_INSTANCES = ["inv.nadeko.net", "invidious.nerdvpn.de", "yewtu.be", "iv.melmac.space", "invidious.privacyredirect.com", "invidious.materialio.us", "invidious.f5.si", "inv.perditum.com"];
  const K_INST = "yt.instance", K_LIST = "yt.instances", K_SUBS = "yt.subs", K_SB = "yt.sponsorblock", K_Q = "yt.quality", K_TAB = "yt.hometab";
  const enc = encodeURIComponent;
  const uniq = a => [...new Set(a.filter(Boolean))];

  // Unitex's getJson (search.js) when the page has it; a plain fetch otherwise (home page).
  async function jget(url, ms = 9000) {
    if (typeof getJson === "function") return getJson(url, ms);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), ms);
    let r;
    try { r = await fetch(url, { signal: ctrl.signal }); }
    catch (e) { throw new Error(e.name === "AbortError" ? "didn't answer in time" : "blocked or offline"); }
    finally { clearTimeout(timer); }
    if (!r.ok) throw new Error(`answered with an error (HTTP ${r.status})`);
    try { return await r.json(); } catch { throw new Error("answered with something that isn't JSON"); }
  }

  let pool = null, listing = null;
  function instances() {
    if (pool) return pool;
    const saved = store.get(K_LIST, null);
    pool = uniq([...DEFAULT_INSTANCES, ...(saved?.list || [])]);
    if (!saved || Date.now() - saved.at > 864e5) {
      // [["host", { type, api, cors, ... }], ...]
      listing = jget("https://api.invidious.io/instances.json?sort_by=type,users", 8000).then(d => {
        const list = (Array.isArray(d) ? d : []).filter(([, i]) => i && i.type === "https" && i.api !== false && i.cors !== false).map(([h]) => h).slice(0, 16);
        if (list.length) { store.set(K_LIST, { at: Date.now(), list }); pool = uniq([...pool, ...list]); }
      }).catch(() => {});
    }
    return pool;
  }

  // GET /api/v1/<path>: the remembered server first, then every other server at once; the first good
  // answer wins and its server is remembered. Resolves to { h: host, d: data }.
  async function api(path, ms = 9000, ok = d => d && !d.error) {
    const get = async h => {
      const d = await jget(`https://${h}/api/v1/${path}`, ms);
      if (!ok(d)) throw new Error(d?.error || "empty answer");
      return { h, d };
    };
    const best = store.get(K_INST, "");
    let firstErr;
    if (best) { try { return await get(best); } catch (e) { firstErr = e; } }
    const race = async hosts => { const r = await Promise.any(hosts.map(get)); store.set(K_INST, r.h); return r; };
    const tried = instances().filter(h => h !== best);
    try { return await race(tried); } catch (e) {
      // While api.invidious.io's list is still arriving, try the servers it adds.
      if (listing) {
        await listing; listing = null;
        const fresh = instances().filter(h => h !== best && !tried.includes(h));
        if (fresh.length) { try { return await race(fresh); } catch (e2) { e = e2; } }
      }
      const msgs = (e.errors || [firstErr]).map(x => x?.message || "").filter(Boolean);
      const apiErr = msgs.find(m => !/HTTP|answer|blocked|offline|time|JSON|empty/i.test(m));
      throw new Error(apiErr || "None of the YouTube servers (Invidious) answered. Try again in a minute.");
    }
  }

  // ---------- small helpers ----------
  const abs = (u, h) => !u ? "" : u.startsWith("//") ? "https:" + u : u.startsWith("/") ? `https://${h}${u}` : u;
  const thumb = (id, q = "mqdefault") => `https://i.ytimg.com/vi/${id}/${q}.jpg`;
  const watchUrl = id => `https://www.youtube.com/watch?v=${id}`;
  const embedUrl = (id, t) => `https://www.youtube-nocookie.com/embed/${id}?autoplay=1${t ? "&start=" + Math.floor(t) : ""}`;
  const pickImg = (list, w) => (list || []).filter(i => i && i.url).sort((a, b) => Math.abs((a.width || 0) - w) - Math.abs((b.width || 0) - w))[0]?.url || "";
  const num = n => typeof n === "number" && isFinite(n) ? new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 }).format(n) : "";
  const dur = s => {
    s = Math.max(0, Math.floor(+s || 0));
    const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = String(s % 60).padStart(2, "0");
    return h ? `${h}:${String(m).padStart(2, "0")}:${x}` : `${m}:${x}`;
  };
  const views = v => typeof v.viewCount === "number" && v.viewCount >= 0 ? `${num(v.viewCount)} views` : (v.viewCountText || "");
  const parseT = t => {
    if (!t) return 0;
    if (/^\d+$/.test(t)) return +t;
    const m = String(t).match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/);
    return m ? (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0) : 0;
  };
  // A YouTube video id from a link (absolute or Invidious's relative /watch?v=…).
  function idOf(u) {
    const ytHost = /(^|\.)(youtube(-nocookie)?\.com|youtu\.be)$/.test(u.hostname);
    if (!ytHost) return null;
    if (u.hostname === "youtu.be") return u.pathname.slice(1, 12).match(/^[\w-]{11}$/)?.[0] || null;
    return (u.pathname === "/watch" ? u.searchParams.get("v") : u.pathname.match(/^\/(?:shorts|embed|live)\/([\w-]{11})/)?.[1])?.match(/^[\w-]{11}$/)?.[0] || null;
  }
  const avatar = (src, size = 40) => el("img", { className: "yt-ava", src: src || "", alt: "", width: size, height: size, loading: "lazy", referrerPolicy: "no-referrer", onerror() { this.style.visibility = "hidden"; } });
  const note = (text, kind = "") => el("p", { className: "yt-note " + kind, textContent: text });
  const loading = text => el("p", { className: "yt-note yt-loading", textContent: text });

  function toast(root, text, action) {
    root.querySelector(".yt-toast")?.remove();
    const t = el("div", { className: "yt-toast", role: "status" }, el("span", { textContent: text }),
      action && el("button", { type: "button", textContent: action.text, onclick: () => { action.run(); t.remove(); } }));
    root.append(t);
    setTimeout(() => t.remove(), 5000);
  }

  // ---------- subscriptions (kept on this device) ----------
  const subs = () => store.get(K_SUBS, []);
  const isSub = ucid => subs().some(s => s.authorId === ucid);
  function toggleSub(ucid, author, thumbUrl) {
    const list = subs();
    store.set(K_SUBS, isSub(ucid) ? list.filter(s => s.authorId !== ucid) : [...list, { authorId: ucid, author, thumb: thumbUrl }]);
  }
  function subButton(ucid, author, thumbUrl) {
    const b = el("button", { type: "button", className: "yt-sub" });
    const paint = () => { const on = isSub(ucid); b.textContent = on ? "Subscribed" : "Subscribe"; b.classList.toggle("on", on); b.ariaPressed = String(on); };
    b.onclick = () => { toggleSub(ucid, author, thumbUrl); paint(); };
    paint();
    return b;
  }

  // ---------- views inside a host element (with Back) ----------
  function ownDialog() {
    let d = document.getElementById("yt-dialog");
    if (!d) {
      d = el("dialog", { id: "yt-dialog", className: "yt-dialog", ariaLabel: "YouTube" });
      d.addEventListener("click", e => { if (e.target === d) d.close(); });
      d.addEventListener("close", () => { d.replaceChildren(); d._yt = null; });
      document.body.append(d);
    }
    return d;
  }
  function stopMedia(host) { host.querySelectorAll("video").forEach(v => { try { v.pause(); v.removeAttribute("src"); v.load(); } catch {} }); }

  // mode: "reset" (opened from outside), "push" (opened from inside: Back returns), "back".
  function show(host, render, mode) {
    host = host || ownDialog();
    const st = host._yt || (host._yt = { stack: [], cur: null });
    if (mode === "reset") st.stack = [];
    else if (mode === "push" && st.cur) st.stack.push(st.cur);
    st.cur = render;
    stopMedia(host);
    const isDialog = host.tagName === "DIALOG";
    const body = el("div", { className: "yt-body" });
    const go = {
      watch: (id, t) => show(host, b => watchView(b, go, id, t), "push"),
      channel: ucid => show(host, b => channelView(b, go, ucid), "push"),
      home: () => show(host, b => homeView(b, go), "push"),
    };
    const bar = el("div", { className: "yt-bar" },
      st.stack.length > 0 && el("button", { type: "button", className: "yt-back", textContent: "‹ Back", onclick: () => show(host, st.stack.pop(), "back") }),
      el("button", { type: "button", className: "yt-brand", onclick: go.home }, el("span", { className: "yt-logo", ariaHidden: "true", textContent: "▶" }), "YouTube"),
      isDialog && el("button", { type: "button", className: "icon-btn yt-close", ariaLabel: "Close", textContent: "✕", onclick: () => host.close() }));
    const root = el("div", { className: "yt" }, bar, body);
    fill(host, root);
    if (isDialog && !host.open) host.showModal();
    if (isDialog) host.scrollTop = 0; else if (mode !== "reset" && root.getBoundingClientRect().top < 0) root.scrollIntoView({ block: "start" });
    Promise.resolve(render(body, go)).catch(e => { if (body.isConnected) fill(body, note(e.message || String(e), "err")); });
    return host;
  }

  // ---------- rich text (descriptions, comments) ----------
  // Invidious's HTML rebuilt from safe pieces: text, line breaks, bold/italic, small emoji images,
  // timestamps that seek the player, YouTube links that open here, and other links in a new tab.
  function rich(html, ctx) {
    const doc = new DOMParser().parseFromString(`<div>${html || ""}</div>`, "text/html");
    const walk = n => {
      if (n.nodeType === 3) return document.createTextNode(n.nodeValue);
      if (n.nodeType !== 1) return null;
      const kids = () => [...n.childNodes].map(walk).filter(Boolean);
      const t = n.tagName;
      if (t === "SCRIPT" || t === "STYLE") return null;
      if (t === "BR") return el("br");
      if (t === "A") return link(n);
      if (t === "B" || t === "STRONG") return el("b", {}, ...kids());
      if (t === "I" || t === "EM") return el("i", {}, ...kids());
      if (t === "S") return el("s", {}, ...kids());
      if (t === "IMG") { const src = abs(n.getAttribute("src") || "", ctx.h); return /^https:/.test(src) ? el("img", { className: "yt-emoji", src, alt: n.getAttribute("alt") || "", referrerPolicy: "no-referrer" }) : null; }
      const f = document.createDocumentFragment(); f.append(...kids()); return f;
    };
    const link = a => {
      const text = a.textContent;
      const jump = a.getAttribute("data-jump-time");
      if (jump !== null && ctx.seek) return el("button", { type: "button", className: "yt-ts", textContent: text, onclick: () => ctx.seek(+jump || 0) });
      let u;
      try { u = new URL(a.getAttribute("href") || "", "https://www.youtube.com"); } catch { return document.createTextNode(text); }
      if (/(^|\.)youtube\.com$/.test(u.hostname) && u.pathname === "/redirect" && u.searchParams.get("q")) { try { u = new URL(u.searchParams.get("q")); } catch { return document.createTextNode(text); } }
      const vid = idOf(u);
      if (vid) {
        const t = parseT(u.searchParams.get("t") || u.searchParams.get("time"));
        if (vid === ctx.id && ctx.seek) return el("button", { type: "button", className: "yt-ts", textContent: text, onclick: () => ctx.seek(t) });
        return el("button", { type: "button", className: "yt-link", textContent: text, onclick: () => ctx.go.watch(vid, t) });
      }
      const ch = u.pathname.match(/^\/channel\/(UC[\w-]{22})/)?.[1];
      if (ch && /(^|\.)youtube\.com$/.test(u.hostname)) return el("button", { type: "button", className: "yt-link", textContent: text, onclick: () => ctx.go.channel(ch) });
      if (/(^|\.)youtube\.com$/.test(u.hostname) || !/^https?:$/.test(u.protocol)) return el("span", { className: "yt-tag", textContent: text });
      return el("a", { href: u.href, target: "_blank", rel: "noopener noreferrer nofollow", referrerPolicy: "no-referrer", textContent: text });
    };
    const f = document.createDocumentFragment();
    f.append(...[...doc.body.firstChild.childNodes].map(walk).filter(Boolean));
    return f;
  }

  // Chapters from the description lines that start with a jump_to_time link (Materialious's
  // parseDescription); those lines are taken out of the description when there are two or more.
  function parseDescription(html) {
    const lines = String(html || "").split("\n"), keep = [];
    let chapters = [];
    for (const line of lines) {
      const doc = new DOMParser().parseFromString(line, "text/html");
      const a = doc.querySelector("a[data-onclick=jump_to_time]");
      if (a) {
        const time = +a.getAttribute("data-jump-time") || 0, pretty = a.textContent.trim();
        a.remove();
        chapters.push({ time, pretty, title: doc.body.textContent.replace(/^[\s\-•|:/\\*#>~]+/, "").trim(), line });
      } else keep.push(line);
    }
    if (chapters.length < 2) return { html, chapters: [] };
    return { html: keep.join("\n"), chapters };
  }

  // ---------- cards ----------
  function gridCard(v, go) {
    const id = v.videoId;
    return el("article", { className: "yt-card" },
      el("button", { type: "button", className: "yt-thumb", ariaLabel: `Play ${v.title}`, onclick: () => go.watch(id) },
        el("img", { src: thumb(id), alt: "", loading: "lazy", referrerPolicy: "no-referrer", onerror() { this.remove(); } }),
        v.liveNow ? el("span", { className: "yt-dur live", textContent: "LIVE" }) : v.lengthSeconds > 0 && el("span", { className: "yt-dur", textContent: dur(v.lengthSeconds) })),
      el("div", { className: "yt-card-body" },
        el("button", { type: "button", className: "yt-title", textContent: v.title, onclick: () => go.watch(id) }),
        v.authorId ? el("button", { type: "button", className: "yt-author", textContent: v.author || "", onclick: () => go.channel(v.authorId) }) : el("span", { className: "yt-author", textContent: v.author || "" }),
        el("small", { className: "yt-meta", textContent: [views(v), v.publishedText].filter(Boolean).join(" · ") })));
  }
  function relatedCard(v, go) {
    const id = v.videoId;
    return el("button", { type: "button", className: "yt-rel", onclick: () => go.watch(id) },
      el("span", { className: "yt-thumb" },
        el("img", { src: thumb(id), alt: "", loading: "lazy", referrerPolicy: "no-referrer", onerror() { this.remove(); } }),
        v.lengthSeconds > 0 && el("span", { className: "yt-dur", textContent: dur(v.lengthSeconds) })),
      el("span", { className: "yt-rel-text" },
        el("strong", { textContent: v.title }),
        el("small", { textContent: v.author || "" }),
        el("small", { textContent: views(v) })));
  }
  const grid = () => el("div", { className: "yt-grid" });

  // ---------- 1. search source ----------
  window.YT_SOURCE = {
    name: "YouTube", paged: true,
    async run(q, { page: P = 0 } = {}) {
      const { d } = await api(`search?q=${enc(q)}&type=video&page=${P + 1}`, 7000, d => Array.isArray(d) && (P > 0 || d.length > 0));
      return d.filter(v => v.videoId && (!v.type || v.type === "video")).map(v => ({
        title: v.title, url: watchUrl(v.videoId), thumb: thumb(v.videoId), via: "YouTube",
        secs: v.lengthSeconds > 0 ? v.lengthSeconds : undefined, ts: v.published > 0 ? v.published : undefined,
        by: v.author, meta: [views(v), v.publishedText].filter(Boolean).join(" · "),
        embed: `https://www.youtube-nocookie.com/embed/${v.videoId}`, ytId: v.videoId, channelId: v.authorId, live: !!v.liveNow,
      }));
    },
  };

  // ---------- 2. watch page ----------
  const SB_CATS = { sponsor: "sponsor", selfpromo: "self-promotion", interaction: "subscribe reminder" };

  // The player: the Invidious server's own streams (formatStreams, audio and video together; with
  // local=true the server sends the video itself), a quality picker, and YouTube's privacy-mode player
  // as the last choice and the fallback when a stream fails.
  function makePlayer(v, h, start, onToast) {
    const streams = (v.formatStreams || []).filter(f => f.url)
      .map(f => ({ label: f.qualityLabel || f.quality || f.resolution || "Video", url: abs(f.url, h) }))
      .sort((a, b) => (parseInt(b.label) || 0) - (parseInt(a.label) || 0));
    const probe = document.createElement("video");
    if (v.hlsUrl && probe.canPlayType("application/vnd.apple.mpegurl")) streams.unshift({ label: "Live", url: abs(v.hlsUrl, h) });
    const choices = [...streams, { label: "YouTube player", embed: true }];
    const box = el("div", { className: "yt-player" });
    const sel = el("select", { className: "yt-select", ariaLabel: "Quality" }, ...choices.map((c, i) => el("option", { value: String(i), textContent: c.label })));
    const pref = store.get(K_Q, "");
    let cur = Math.max(0, choices.findIndex(c => c.label === pref));
    if (!streams.length) cur = choices.length - 1;
    const p = { box, sel, video: null, listeners: [] };
    function use(i, t) {
      cur = i; sel.value = String(i);
      const c = choices[i];
      if (c.embed) {
        p.video = null;
        fill(box, el("iframe", { src: embedUrl(v.videoId, t), allow: "autoplay; fullscreen; picture-in-picture; encrypted-media", allowFullscreen: true, referrerPolicy: "strict-origin-when-cross-origin", title: v.title }));
        return;
      }
      const vid = el("video", { controls: true, autoplay: true, playsInline: true, preload: "metadata", poster: thumb(v.videoId, "hqdefault") });
      vid.addEventListener("loadedmetadata", () => { if (t) vid.currentTime = t; }, { once: true });
      vid.addEventListener("error", () => {
        if (!vid.isConnected || p.video !== vid) return;
        const next = choices.findIndex((x, j) => j > i);
        onToast(choices[next]?.embed ? "This server couldn't stream the video, so YouTube's player is used." : `${c.label} didn't load; trying ${choices[next].label}.`);
        use(next, vid.currentTime || t);
      });
      p.listeners.forEach(fn => vid.addEventListener("timeupdate", fn));
      vid.src = c.url;
      p.video = vid;
      fill(box, vid);
    }
    sel.onchange = () => { const i = +sel.value; store.set(K_Q, choices[i].label); use(i, p.video ? p.video.currentTime : 0); };
    p.seek = t => {
      if (p.video) { p.video.currentTime = t; p.video.play().catch(() => {}); }
      else use(cur, t);
      box.scrollIntoView({ block: "nearest", behavior: "smooth" });
    };
    p.onTime = fn => { p.listeners.push(fn); p.video?.addEventListener("timeupdate", fn); };
    p.now = () => p.video ? p.video.currentTime : 0;
    use(cur, start);
    return p;
  }

  // SponsorBlock (sponsor.ajay.app), as Materialious's Player.svelte does it: fetch the segments for
  // the video and jump to each segment's end when playback enters it. Only works with the
  // server's own streams (YouTube's player can't be controlled from here).
  async function sponsorBlock(p, id, root, line) {
    const paint = (txt) => fill(line,
      el("label", { className: "yt-check" }, el("input", { type: "checkbox", checked: store.get(K_SB, true), onchange() { store.set(K_SB, this.checked); paint(this.checked ? "SponsorBlock on" : "SponsorBlock off"); } }), " Skip sponsors (SponsorBlock)"),
      txt && el("small", { className: "yt-meta", textContent: txt }));
    paint("");
    let segs = [];
    try {
      const d = await jget(`https://sponsor.ajay.app/api/skipSegments?videoID=${id}&categories=${enc(JSON.stringify(Object.keys(SB_CATS)))}`, 6000);
      segs = (Array.isArray(d) ? d : []).filter(s => Array.isArray(s.segment) && (!s.actionType || s.actionType === "skip")).map(s => ({ start: +s.segment[0], end: +s.segment[1], cat: s.category, done: false }));
    } catch { /* 404 = no segments for this video */ }
    if (!line.isConnected) return;
    paint(segs.length ? `${segs.length} segment${segs.length > 1 ? "s" : ""}: ${uniq(segs.map(s => SB_CATS[s.cat] || s.cat)).join(", ")}` : "No sponsor segments for this video");
    if (!segs.length) return;
    p.onTime(function () {
      if (!store.get(K_SB, true)) return;
      const t = this.currentTime;
      for (const s of segs) {
        if (!s.done && t >= s.start && t < s.end - 0.5 && s.end <= (this.duration || Infinity)) {
          s.done = true; // skipped once; seeking back into it lets people watch it
          const from = t;
          this.currentTime = s.end;
          toast(root, `Skipped ${SB_CATS[s.cat] || s.cat}`, { text: "Undo", run: () => { this.currentTime = from; } });
        }
      }
    });
  }

  function comment(c, ctx, h) {
    const box = el("div", { className: "yt-comment" + (c.isPinned ? " pinned" : "") },
      avatar(abs(pickImg(c.authorThumbnails, 48), h), 36),
      el("div", { className: "yt-comment-main" },
        el("div", { className: "yt-comment-head" },
          c.authorId ? el("button", { type: "button", className: "yt-author" + (c.authorIsChannelOwner ? " owner" : ""), textContent: c.author, onclick: () => ctx.go.channel(c.authorId) }) : el("b", { textContent: c.author }),
          el("small", { className: "yt-meta", textContent: [c.publishedText, c.isEdited && "(edited)", c.isPinned && "Pinned"].filter(Boolean).join(" · ") })),
        el("div", { className: "yt-comment-text" }, rich(c.contentHtml || (c.content || "").replace(/[&<>]/g, x => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[x])), { ...ctx, h })),
        el("div", { className: "yt-comment-foot" },
          c.likeCount > 0 && el("small", { className: "yt-meta", textContent: `${num(c.likeCount)} likes` }),
          c.creatorHeart && el("small", { className: "yt-heart", textContent: "♥ by creator" }))));
    if (c.replies?.continuation && c.replies.replyCount > 0) {
      const holder = el("div", { className: "yt-replies" });
      const b = el("button", { type: "button", className: "yt-more small", textContent: `${num(c.replies.replyCount)} ${c.replies.replyCount > 1 ? "replies" : "reply"}` });
      b.onclick = async () => {
        b.disabled = true; b.textContent = "Loading replies…";
        try {
          const { d, h: hh } = await api(`comments/${ctx.id}?continuation=${enc(c.replies.continuation)}`, 9000, d => d && Array.isArray(d.comments));
          b.remove();
          holder.append(...d.comments.map(x => comment(x, ctx, hh)));
        } catch (e) { b.disabled = false; b.textContent = "Replies couldn't be loaded — try again"; }
      };
      holder.append(b);
      box.querySelector(".yt-comment-main").append(holder);
    }
    return box;
  }

  function comments(section, ctx) {
    const list = el("div", { className: "yt-comments" });
    const head = el("h3", { textContent: "Comments" });
    const more = el("button", { type: "button", className: "yt-more", textContent: "Load more comments", hidden: true });
    fill(section, head, list, loading("Loading comments…"), more);
    let cont = "";
    async function page() {
      more.disabled = true;
      try {
        const { d, h } = await api(`comments/${ctx.id}${cont ? "?continuation=" + enc(cont) : ""}`, 10000, d => d && (Array.isArray(d.comments) || d.error));
        if (!Array.isArray(d.comments)) throw new Error(d.error || "no comments");
        section.querySelector(".yt-loading")?.remove();
        if (d.commentCount > 0) head.textContent = `${num(d.commentCount)} comments`;
        if (!cont && !d.comments.length) list.append(note("No comments yet."));
        list.append(...d.comments.map(c => comment(c, ctx, h)));
        cont = d.continuation || "";
        more.hidden = !cont; more.disabled = false;
      } catch (e) {
        section.querySelector(".yt-loading")?.remove();
        if (!cont) list.append(note(/disabled|not found/i.test(e.message) ? "Comments are turned off for this video." : `Comments couldn't be loaded: ${e.message}`, "err"));
        else { more.disabled = false; more.textContent = "Couldn't load more — try again"; }
      }
    }
    more.onclick = page;
    page();
  }

  async function watchView(body, go, id, start = 0) {
    fill(body, loading("Loading video…"));
    let res;
    try { res = await api(`videos/${id}?local=true`, 12000, d => d && d.videoId); }
    catch (e) {
      // No Invidious server: still play it, with YouTube's privacy-mode player.
      fill(body, el("div", { className: "yt-watch" }, el("div", { className: "yt-main" },
        el("div", { className: "yt-player" }, el("iframe", { src: embedUrl(id, start), allow: "autoplay; fullscreen; picture-in-picture; encrypted-media", allowFullscreen: true, referrerPolicy: "strict-origin-when-cross-origin", title: "YouTube video" })),
        note(`${e.message} Playing with YouTube's own player; details, comments and related videos aren't available right now.`, "err"))));
      return;
    }
    if (!body.isConnected) return;
    const v = res.d, h = res.h;
    const root = body.closest(".yt");
    const p = makePlayer(v, h, start, msg => toast(root, msg));
    const ctx = { id, go, seek: t => p.seek(t), h };
    const { html, chapters } = parseDescription(v.descriptionHtml || "");
    const ava = abs(pickImg(v.authorThumbnails, 88), h);

    const sbLine = el("div", { className: "yt-sb" });
    const chapterList = chapters.length > 0 && el("div", { className: "yt-chapters" }, el("h3", { textContent: "Chapters" }),
      el("div", { className: "yt-chapter-row" }, ...chapters.map(c => el("button", { type: "button", className: "yt-chapter", onclick: () => p.seek(c.time) },
        el("span", { className: "yt-ts", textContent: c.pretty }), el("span", { textContent: c.title || "Chapter" })))));
    if (chapterList) p.onTime(() => {
      const t = p.now();
      let on = -1; chapters.forEach((c, i) => { if (t >= c.time) on = i; });
      chapterList.querySelectorAll(".yt-chapter").forEach((b, i) => b.classList.toggle("on", i === on));
    });

    const stats = [views(v), v.publishedText, v.likeCount > 0 && `${num(v.likeCount)} likes`].filter(Boolean).join(" · ");
    const desc = el("details", { className: "yt-desc" },
      el("summary", {}, el("b", { textContent: stats }), el("span", { className: "yt-meta", textContent: " Show description" })),
      el("div", { className: "yt-desc-text" }, rich(html, ctx)),
      v.genre && el("p", { className: "yt-meta", textContent: `Category: ${v.genre}` }));
    desc.addEventListener("toggle", () => { desc.querySelector("summary .yt-meta").textContent = desc.open ? " Hide description" : " Show description"; });

    const commentBox = el("section", { className: "yt-comment-box" });
    const related = (v.recommendedVideos || []).filter(r => r.videoId);

    fill(body, el("div", { className: "yt-watch" },
      el("div", { className: "yt-main" },
        p.box,
        el("div", { className: "yt-tools" }, el("label", { className: "yt-meta" }, "Quality ", p.sel), sbLine),
        el("h1", { className: "yt-h1", textContent: v.title }),
        el("div", { className: "yt-channel-row" },
          el("button", { type: "button", className: "yt-chan", onclick: () => go.channel(v.authorId) }, avatar(ava, 44),
            el("span", {}, el("b", { textContent: v.author }), v.subCountText && el("small", { className: "yt-meta", textContent: `${v.subCountText} subscribers` }))),
          subButton(v.authorId, v.author, ava)),
        v.isUpcoming && note("This video hasn't premiered yet."),
        desc,
        chapterList,
        commentBox),
      related.length > 0 && el("aside", { className: "yt-side" }, el("h3", { textContent: "Up next" }), ...related.slice(0, 20).map(r => relatedCard(r, go)))));
    sponsorBlock(p, id, root, sbLine);
    comments(commentBox, ctx);
  }

  // ---------- 3. channel page ----------
  async function channelView(body, go, ucid) {
    fill(body, loading("Loading channel…"));
    const { d: c, h } = await api(`channels/${ucid}`, 10000, d => d && d.authorId);
    if (!body.isConnected) return;
    const banner = abs(pickImg(c.authorBanners, 1280), h);
    const ava = abs(pickImg(c.authorThumbnails, 176), h);
    const videos = grid();
    const more = el("button", { type: "button", className: "yt-more", textContent: "Load more videos", hidden: true });
    const status = el("div");
    fill(body, el("div", { className: "yt-channel" },
      banner && el("div", { className: "yt-banner" }, el("img", { src: banner, alt: "", referrerPolicy: "no-referrer", onerror() { this.parentNode.remove(); } })),
      el("div", { className: "yt-channel-head" }, avatar(ava, 80),
        el("div", { className: "yt-channel-name" }, el("h1", { className: "yt-h1", textContent: c.author }),
          el("small", { className: "yt-meta", textContent: [c.subCount > 0 && `${num(c.subCount)} subscribers`, c.totalViews > 0 && `${num(c.totalViews)} views`].filter(Boolean).join(" · ") })),
        subButton(c.authorId, c.author, ava)),
      c.description && el("p", { className: "yt-channel-desc", textContent: c.description.length > 300 ? c.description.slice(0, 300).replace(/\s+\S*$/, "") + "…" : c.description }),
      el("h3", { textContent: "Videos" }), videos, status, more));
    let cont = "", first = true;
    async function page() {
      more.disabled = true; fill(status, loading("Loading videos…"));
      try {
        const { d } = await api(`channels/${ucid}/videos${cont ? "?continuation=" + enc(cont) : ""}`, 10000, d => d && Array.isArray(d.videos));
        fill(status);
        videos.append(...d.videos.filter(x => x.videoId).map(x => gridCard({ ...x, author: x.author || c.author, authorId: x.authorId || ucid }, go)));
        cont = d.continuation || "";
      } catch (e) {
        if (first && c.latestVideos?.length) { videos.append(...c.latestVideos.map(x => gridCard(x, go))); fill(status); }
        else fill(status, note(`Videos couldn't be loaded: ${e.message}`, "err"));
        cont = "";
      }
      if (first && !videos.children.length && !status.children.length) fill(status, note("This channel has no videos."));
      first = false;
      more.hidden = !cont; more.disabled = false;
    }
    more.onclick = page;
    page();
  }

  // ---------- 4. home: Trending, Popular, Subscriptions ----------
  const regionCode = () => { try { const r = typeof regionId === "string" ? regionId : ""; return r === "UK" ? "GB" : /^[A-Z]{2}$/.test(r) ? r : ""; } catch { return ""; } };

  async function subscriptionFeed(out, go) {
    const list = subs();
    if (!list.length) { fill(out, note("Subscribe to channels (the Subscribe button on a video or channel) and their newest videos show up here. Subscriptions are kept on this device.")); return; }
    fill(out,
      el("div", { className: "yt-subs" }, ...list.map(s => el("span", { className: "yt-subchip" },
        el("button", { type: "button", className: "yt-subchip-open", onclick: () => go.channel(s.authorId) }, avatar(s.thumb, 24), s.author),
        el("button", { type: "button", className: "yt-subchip-x", ariaLabel: `Unsubscribe from ${s.author}`, textContent: "✕", onclick() { toggleSub(s.authorId); subscriptionFeed(out, go); } })))),
      loading(`Getting the newest videos from ${list.length} channel${list.length > 1 ? "s" : ""}…`));
    const all = [];
    let failed = 0, i = 0;
    const worker = async () => {
      while (i < list.length) {
        const s = list[i++];
        try { const { d } = await api(`channels/${s.authorId}/videos`, 10000, d => d && Array.isArray(d.videos)); all.push(...d.videos.slice(0, 10).map(x => ({ ...x, author: x.author || s.author, authorId: x.authorId || s.authorId }))); }
        catch { failed++; }
      }
    };
    await Promise.all(Array.from({ length: Math.min(4, list.length) }, worker));
    if (!out.isConnected) return;
    out.querySelector(".yt-loading")?.remove();
    const seen = new Set();
    const feed = all.filter(v => v.videoId && !seen.has(v.videoId) && seen.add(v.videoId)).sort((a, b) => (b.published || 0) - (a.published || 0)).slice(0, 60);
    if (failed) out.append(note(`${failed} channel${failed > 1 ? "s" : ""} couldn't be updated right now.`, "err"));
    out.append(feed.length ? el("div", { className: "yt-grid" }, ...feed.map(v => gridCard(v, go))) : note("No videos from your channels yet."));
  }

  async function homeView(body, go) {
    const tabs = [["trending", "Trending"], ["popular", "Popular"], ["subscriptions", "Subscriptions"]];
    let tab = store.get(K_TAB, "trending");
    if (!tabs.some(t => t[0] === tab)) tab = "trending";
    const out = el("div", { className: "yt-home-out" });
    const nav = el("div", { className: "yt-tabs", role: "tablist" });
    async function draw() {
      store.set(K_TAB, tab);
      fill(nav, ...tabs.map(([k, name]) => el("button", { type: "button", role: "tab", className: "yt-tab" + (k === tab ? " on" : ""), ariaSelected: String(k === tab), textContent: name, onclick: () => { tab = k; draw(); } })));
      if (tab === "subscriptions") return subscriptionFeed(out, go);
      fill(out, loading(tab === "trending" ? "Loading what's trending…" : "Loading popular videos…"));
      const want = tab;
      try {
        const r = regionCode();
        const { d } = await api(tab === "trending" ? `trending${r ? "?region=" + r : ""}` : "popular", 10000, d => Array.isArray(d) && d.length > 0);
        if (want !== tab || !out.isConnected) return;
        fill(out, el("div", { className: "yt-grid" }, ...d.filter(v => v.videoId).slice(0, 48).map(v => gridCard(v, go))));
      } catch (e) {
        if (want === tab && out.isConnected) fill(out, note(`${tab === "trending" ? "Trending" : "Popular"} videos couldn't be loaded: ${e.message}`, "err"));
      }
    }
    fill(body, el("div", { className: "yt-home" }, nav, out));
    draw();
  }

  // ---------- exports ----------
  window.openYtWatch = (id, host, opts = {}) => show(host, (b, go) => watchView(b, go, id, +opts.t || 0), "reset");
  window.openYtChannel = (ucid, host) => show(host, (b, go) => channelView(b, go, ucid), "reset");
  window.renderYtHome = host => show(host, (b, go) => homeView(b, go), "reset");
})();
