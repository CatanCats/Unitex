// Port of Beatbump (github.com/giwty/Beatbump, AGPL-3.0) to Unitex.
// The Music area: YouTube Music home/explore/charts, search with filter chips, artist/album/playlist pages,
// and a player bar that stays at the bottom of the page. Every YouTube Music (innertube) request is a JSON POST
// made through Unitex Helper, the same requests Beatbump's Go backend makes (backend/_youtube/api/api.go).
(() => {
  "use strict";

  // Unitex Helper version that can POST JSON to music.youtube.com/youtubei/v1/ (set by the coordinator).
  const MU_HELPER = "1.18.0";
  const API = "https://music.youtube.com/youtubei/v1/";

  // Beatbump's clients (backend/_youtube/api/types.go): WEB_REMIX for browse/search/next/suggestions,
  // IOS_MUSIC for the player (its stream addresses are plain, no signature to decipher).
  const WEB_REMIX = { clientName: "WEB_REMIX", clientVersion: "1.20250310.01.00", osName: "Windows", osVersion: "10.0", platform: "DESKTOP" };
  const IOS_MUSIC = { clientName: "IOS_MUSIC", clientVersion: "6.33", deviceMake: "Apple", deviceModel: "iPhone16,2" };

  // Search filters (backend/api/search.go searchFilters), labels as in Beatbump's Search/options.ts.
  const FILTERS = [
    { id: "all", label: "All", params: "" },
    { id: "songs", label: "Songs", params: "EgWKAQIIAWoQEAoQBBAJEAUQAxAVEBAQEQ%3D%3D" },
    { id: "videos", label: "Videos", params: "EgWKAQIQAWoQEAoQBBAJEAUQAxAVEBAQEQ%3D%3D" },
    { id: "albums", label: "Albums", params: "EgWKAQIYAWoQEAoQBBAJEAUQAxAVEBAQEQ%3D%3D" },
    { id: "artists", label: "Artists", params: "EgWKAQIgAWoQEAoQBBAJEAUQAxAVEBAQEQ%3D%3D" },
    { id: "all_playlists", label: "All Playlists", params: "EgWKAQIoAWoKEAMQBBAKEAUQCQ%3D%3D" },
    { id: "featured_playlists", label: "Featured Playlists", params: "EgeKAQQoADgBagwQDhAKEAMQBBAJEAU%3D" },
    { id: "community_playlists", label: "Community Playlists", params: "EgeKAQQoAEABahAQChAEEAkQBRADEBUQEBAR" },
  ].map(f => ({ ...f, params: f.params ? decodeURIComponent(f.params) : "" }));

  // ---------- small helpers ----------
  const hasHelperApi = typeof helperFetchNow === "function";
  const vLess = (a, b) => (typeof versionLess === "function" ? versionLess(a, b) : false);
  const hv = () => (typeof helperVersion === "function" ? helperVersion() : "");
  const E = (tag, props, ...kids) => el(tag, props || {}, ...kids);
  const text = t => (t ? (t.simpleText != null ? t.simpleText : (t.runs || []).map(r => r.text).join("")) : "");
  const dig = (o, ...path) => { for (const k of path) { if (o == null) return undefined; o = o[k]; } return o; };
  const thumbsOf = o => dig(o, "musicThumbnailRenderer", "thumbnail", "thumbnails") || dig(o, "croppedSquareThumbnailRenderer", "thumbnail", "thumbnails") || dig(o, "thumbnails") || [];
  // A bigger picture from Google's image servers (Beatbump does the same for its cards).
  function bestThumb(list, size = 226) {
    if (!list || !list.length) return "";
    const t = list[list.length - 1].url || "";
    if (/googleusercontent\.com|ggpht\.com/.test(t)) return t.replace(/=w\d+-h\d+[^&?]*$/, `=w${size}-h${size}-l90-rj`);
    return t.startsWith("//") ? "https:" + t : t;
  }
  const fmtTime = s => { if (!isFinite(s) || s < 0) s = 0; s = Math.floor(s); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = String(s % 60).padStart(2, "0"); return h ? `${h}:${String(m).padStart(2, "0")}:${x}` : `${m}:${x}`; };
  const parseLen = l => { if (!l) return 0; return l.split(":").reduce((a, n) => a * 60 + (+n || 0), 0); };
  const region = () => { try { const r = typeof guessRegion === "function" ? guessRegion() : ""; return r === "UK" ? "GB" : /^[A-Z]{2}$/.test(r) ? r : "US"; } catch { return "US"; } };
  const ICONS = {
    play: "M8 5v14l11-7z", pause: "M6 5h4v14H6zM14 5h4v14h-4z", next: "M6 18l8.5-6L6 6v12zM16 6h2v12h-2z", prev: "M6 6h2v12H6zm3.5 6l8.5 6V6z",
    shuffle: "M10.6 9.2L5.4 4 4 5.4l5.2 5.2 1.4-1.4zM14.5 4l2 2L4 18.6 5.4 20 18 7.5l2 2V4h-5.5zm.3 9.4l-1.4 1.4 3.1 3.1-2 2H20v-5.5l-2 2-3.2-3z",
    repeat: "M7 7h10v3l4-4-4-4v3H5v6h2V7zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2v4z", queue: "M3 6h12v2H3zm0 4h12v2H3zm0 4h8v2H3zm14-4v8l5-4z",
    volume: "M3 9v6h4l5 5V4L7 9H3zm13.5 3A4.5 4.5 0 0014 8v8a4.5 4.5 0 002.5-4z", mute: "M16.5 12A4.5 4.5 0 0014 8v2.2l2.5 2.5V12zM19 12c0 .9-.2 1.8-.5 2.6l1.5 1.5A8.8 8.8 0 0021 12c0-4.3-3-7.9-7-8.8v2.1c2.9.9 5 3.5 5 6.7zM4.3 3L3 4.3 7.7 9H3v6h4l5 5v-6.7l4.3 4.3c-.7.5-1.4.9-2.3 1.2v2.1a9 9 0 003.7-1.8l2 2L21 19.7 4.3 3zM12 4L9.9 6.1 12 8.2V4z",
    back: "M20 11H7.8l5.6-5.6L12 4l-8 8 8 8 1.4-1.4L7.8 13H20z", close: "M19 6.4L17.6 5 12 10.6 6.4 5 5 6.4 10.6 12 5 17.6 6.4 19 12 13.4 17.6 19 19 17.6 13.4 12z",
    video: "M17 10.5V7a1 1 0 00-1-1H4a1 1 0 00-1 1v10a1 1 0 001 1h12a1 1 0 001-1v-3.5l4 4v-11l-4 4z",
  };
  const svg = (name, size = 22) => {
    const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("width", size); s.setAttribute("height", size); s.setAttribute("aria-hidden", "true");
    const p = document.createElementNS("http://www.w3.org/2000/svg", "path"); p.setAttribute("d", ICONS[name]); p.setAttribute("fill", "currentColor");
    s.append(p); return s;
  };
  const iconBtn = (name, label, onclick, size) => E("button", { type: "button", className: "mu-ibtn", title: label, ariaLabel: label, onclick }, svg(name, size));

  // ---------- innertube (through Unitex Helper) ----------
  function context(client) {
    return { client: { hl: "en", gl: region(), ...client }, user: {} };
  }
  async function innertube(endpoint, body, { client = WEB_REMIX, query = "", ms = 12000 } = {}) {
    if (!hasHelperApi || !hv()) throw Object.assign(new Error("no helper"), { muCode: "nohelper" });
    const url = API + endpoint + "?prettyPrint=false" + query;
    let res;
    try { res = await helperFetchNow(url, ms, JSON.stringify({ context: context(client), ...body })); }
    catch (e) { if (/not allowed/i.test(e.message || "")) e.muCode = "old"; throw e; }
    let data;
    try { data = JSON.parse(res.html); } catch { throw new Error("YouTube Music sent something that isn't JSON"); }
    if (data && data.error) throw new Error(data.error.message || "YouTube Music refused the request");
    return data;
  }
  // backend/_youtube/api/api.go handleContinuation: the old-style continuation goes in the address.
  const contQuery = (ctoken, itct) => `&ctoken=${encodeURIComponent(ctoken)}&continuation=${encodeURIComponent(ctoken)}&type=next${itct ? `&itct=${encodeURIComponent(itct)}` : ""}`;
  const browse = (browseId, params, extra = {}) => innertube("browse", { ...(browseId ? { browseId } : {}), ...(params ? { params } : {}), ...extra });

  // ---------- parsers (ports of backend/api/utils.go, related.go, home.go, artist.go, album.go, playlist.go, next.go) ----------
  const runInfo = r => ({
    text: r.text,
    browseId: dig(r, "navigationEndpoint", "browseEndpoint", "browseId") || "",
    pageType: dig(r, "navigationEndpoint", "browseEndpoint", "browseEndpointContextSupportedConfigs", "browseEndpointContextMusicConfig", "pageType") || "",
  });
  const endpointOf = nav => {
    const b = nav && nav.browseEndpoint;
    if (!b || !(b.browseId || dig(b, "browseEndpointContextSupportedConfigs", "browseEndpointContextMusicConfig", "pageType"))) return null;
    return { browseId: b.browseId || "", params: b.params || "", pageType: dig(b, "browseEndpointContextSupportedConfigs", "browseEndpointContextMusicConfig", "pageType") || "" };
  };
  const isExplicit = r => (r.badges || r.subtitleBadges || []).some(b => /explicit/i.test(dig(b, "musicInlineBadgeRenderer", "icon", "iconType") || "") || /explicit/i.test(dig(b, "musicInlineBadgeRenderer", "accessibilityData", "accessibilityData", "label") || ""));

  function parseResponsiveItem(r) {
    if (!r) return null;
    const flex = (r.flexColumns || []).map(c => dig(c, "musicResponsiveListItemFlexColumnRenderer", "text", "runs") || []);
    const col0 = flex[0] || [];
    const sub = [].concat(...flex.slice(1)).map(runInfo);
    const we = dig(col0[0], "navigationEndpoint", "watchEndpoint") || {};
    const play = dig(r, "overlay", "musicItemThumbnailOverlayRenderer", "content", "musicPlayButtonRenderer", "playNavigationEndpoint") || {};
    const menu0 = dig(r, "menu", "menuRenderer", "items", 0, "menuNavigationItemRenderer", "navigationEndpoint") || {};
    const item = {
      title: col0.map(x => x.text).join("") || "",
      subtitle: sub,
      thumbnails: thumbsOf(r.thumbnail),
      videoId: we.videoId || dig(r, "playlistItemData", "videoId") || dig(play, "watchEndpoint", "videoId") || "",
      playlistId: we.playlistId || dig(menu0, "watchPlaylistEndpoint", "playlistId") || dig(menu0, "watchEndpoint", "playlistId") || dig(r, "navigationEndpoint", "watchEndpoint", "playlistId") || dig(play, "watchPlaylistEndpoint", "playlistId") || "",
      playerParams: we.playerParams || we.params || "",
      musicVideoType: dig(we, "watchEndpointMusicSupportedConfigs", "watchEndpointMusicConfig", "musicVideoType") || "",
      playlistSetVideoId: dig(play, "watchEndpoint", "playlistSetVideoId") || dig(r, "playlistItemData", "playlistSetVideoId") || "",
      length: text(dig(r, "fixedColumns", 0, "musicResponsiveListItemFixedColumnRenderer", "text")),
      endpoint: endpointOf(r.navigationEndpoint),
      explicit: isExplicit(r),
      aspect: r.flexColumnDisplayStyle || "",
      row: true,
    };
    item.album = sub.find(s => /ALBUM/.test(s.pageType)) || null;
    // "Artist"/"Album" label runs take the row's own page (utils.go).
    if (item.endpoint) for (const s of sub) if ((s.text === "Artist" || s.text === "Album") && !s.browseId) Object.assign(s, { browseId: item.endpoint.browseId, pageType: item.endpoint.pageType });
    // Length is the last "m:ss" run when YouTube Music puts it in the subtitle (search "All").
    const li = sub.length - 1;
    if (li >= 0 && /^\d+(:\d\d)+$/.test(sub[li].text)) {
      if (!item.length) item.length = sub[li].text;
      sub.splice(li > 0 && /^\s*•\s*$/.test(sub[li - 1].text) ? li - 1 : li);
    }
    return item;
  }
  function parseTwoRowItem(r) {
    if (!r) return null;
    const nav = r.navigationEndpoint || {};
    return {
      title: text(r.title),
      subtitle: (dig(r, "subtitle", "runs") || []).map(runInfo),
      thumbnails: thumbsOf(r.thumbnailRenderer),
      aspect: r.aspectRatio || "",
      videoId: dig(nav, "watchEndpoint", "videoId") || "",
      playlistId: dig(nav, "watchEndpoint", "playlistId") || dig(r, "thumbnailOverlay", "musicItemThumbnailOverlayRenderer", "content", "musicPlayButtonRenderer", "playNavigationEndpoint", "watchPlaylistEndpoint", "playlistId") || "",
      playerParams: dig(nav, "watchEndpoint", "params") || "",
      musicVideoType: dig(nav, "watchEndpoint", "watchEndpointMusicSupportedConfigs", "watchEndpointMusicConfig", "musicVideoType") || "",
      endpoint: endpointOf(nav),
      explicit: isExplicit(r),
    };
  }
  function parseMultiRowItem(r) {
    if (!r) return null;
    const we = dig(r, "menu", "menuRenderer", "items", 0, "menuNavigationItemRenderer", "navigationEndpoint", "watchEndpoint") || {};
    return { title: text(r.title), subtitle: (dig(r, "subtitle", "runs") || []).map(x => ({ text: x.text })), thumbnails: thumbsOf(r.thumbnail), videoId: we.videoId || "", playlistId: we.playlistId || "", playerParams: we.params || "", endpoint: endpointOf(r.onTap || r.navigationEndpoint) };
  }
  function parseCarouselItem(c) {
    if (c.musicResponsiveListItemRenderer) return parseResponsiveItem(c.musicResponsiveListItemRenderer);
    if (c.musicTwoRowItemRenderer) return parseTwoRowItem(c.musicTwoRowItemRenderer);
    if (c.musicMultiRowListItemRenderer) return parseMultiRowItem(c.musicMultiRowListItemRenderer);
    return null;
  }
  const colorOf = n => "#" + ((Number(n) || 0) & 0xffffff).toString(16).padStart(6, "0");

  // A section list (home, explore, charts, moods, artist, releases) → shelves (home.go ParseHome / artist.go parseArtist).
  function parseSections(sections) {
    const out = [];
    for (const s of sections || []) {
      if (s.musicCarouselShelfRenderer) {
        const sh = s.musicCarouselShelfRenderer, h = dig(sh, "header", "musicCarouselShelfBasicHeaderRenderer") || {};
        const more = dig(h, "moreContentButton", "buttonRenderer", "navigationEndpoint", "browseEndpoint") || {};
        const title = text(h.title);
        if (/episodes/i.test(title)) continue;
        const items = [], categories = [];
        for (const c of sh.contents || []) {
          if (c.musicNavigationButtonRenderer) {
            const b = c.musicNavigationButtonRenderer;
            categories.push({ text: text(b.buttonText), color: colorOf(dig(b, "solid", "leftStripeColor")), browseId: dig(b, "clickCommand", "browseEndpoint", "browseId") || "", params: dig(b, "clickCommand", "browseEndpoint", "params") || "" });
          } else { const it = parseCarouselItem(c); if (it && it.title) items.push(it); }
        }
        const base = { title, subheading: text(h.strapline), browseId: more.browseId || "", params: more.params || "" };
        if (items.length) out.push({ ...base, kind: items.every(i => i.row) ? "list" : "carousel", items });
        if (categories.length) out.push({ ...base, kind: "categories", categories });
      } else if (s.gridRenderer) {
        const items = (s.gridRenderer.items || []).map(parseCarouselItem).filter(Boolean);
        if (items.length) out.push({ title: text(dig(s.gridRenderer, "header", "gridHeaderRenderer", "title")), kind: "grid", items });
      } else if (s.musicShelfRenderer) {
        const sh = s.musicShelfRenderer, be = dig(sh, "bottomEndpoint", "browseEndpoint") || {};
        const items = (sh.contents || []).map(c => parseResponsiveItem(c.musicResponsiveListItemRenderer)).filter(Boolean);
        if (items.length) out.push({ title: text(sh.title), kind: "list", browseId: be.browseId || "", params: be.params || "", items });
      } else if (s.musicDescriptionShelfRenderer) {
        const d = s.musicDescriptionShelfRenderer;
        out.push({ title: text(d.header), kind: "text", text: text(d.description) });
      }
    }
    return out;
  }
  const sectionListOf = d => dig(d, "contents", "singleColumnBrowseResultsRenderer", "tabs", 0, "tabRenderer", "content", "sectionListRenderer")
    || dig(d, "contents", "twoColumnBrowseResultsRenderer", "tabs", 0, "tabRenderer", "content", "sectionListRenderer") || {};
  function parseBrowsePage(d) {
    const sl = sectionListOf(d);
    const cont = d.continuationContents && d.continuationContents.sectionListContinuation;
    const shelves = parseSections(cont ? cont.contents : sl.contents);
    const nc = dig(cont || sl, "continuations", 0, "nextContinuationData");
    const chips = (dig(sl, "header", "chipCloudRenderer", "chips") || []).map(c => ({ text: text(dig(c, "chipCloudChipRenderer", "text")), browseId: dig(c, "chipCloudChipRenderer", "navigationEndpoint", "browseEndpoint", "browseId") || "", params: dig(c, "chipCloudChipRenderer", "navigationEndpoint", "browseEndpoint", "params") || "", selected: !!dig(c, "chipCloudChipRenderer", "isSelected") })).filter(c => c.text);
    const header = text(dig(d, "header", "musicHeaderRenderer", "title")) || text(dig(sl, "contents", 0, "musicResponsiveHeaderRenderer", "title"));
    return { header, shelves, chips, continuation: nc ? { ctoken: nc.continuation, itct: nc.clickTrackingParams } : null, visitorData: dig(d, "responseContext", "visitorData") || "" };
  }
  function parseArtist(d) {
    const page = parseBrowsePage(d);
    const h = dig(d, "header", "musicImmersiveHeaderRenderer") || dig(d, "header", "musicVisualHeaderRenderer") || dig(d, "header", "musicHeaderRenderer") || {};
    const btn = b => { const w = dig(b, "buttonRenderer", "navigationEndpoint", "watchEndpoint") || dig(b, "buttonRenderer", "navigationEndpoint", "watchPlaylistEndpoint") || {}; return w.playlistId || w.videoId ? { playlistId: w.playlistId || "", videoId: w.videoId || "", params: w.params || "" } : null; };
    return {
      ...page,
      name: text(h.title) || page.header,
      thumbnails: thumbsOf(h.thumbnail) .length ? thumbsOf(h.thumbnail) : thumbsOf(h.foregroundThumbnail),
      description: text(h.description),
      subscribers: text(dig(h, "subscriptionButton", "subscribeButtonRenderer", "subscriberCountText")) || text(h.monthlyListenerCount),
      buttons: { shuffle: btn(h.playButton), radio: btn(h.startRadioButton) },
    };
  }
  // Albums and playlists (album.go parseAlbum, playlist.go parsePlaylist), old and new layouts.
  function parseCollection(d) {
    const two = dig(d, "contents", "twoColumnBrowseResultsRenderer");
    const sl = two ? dig(two, "secondaryContents", "sectionListRenderer") || {} : sectionListOf(d);
    let shelf = null, cont = null;
    for (const s of sl.contents || []) { shelf = s.musicPlaylistShelfRenderer || s.musicShelfRenderer; if (shelf) break; }
    const tracks = [];
    const take = list => { for (const c of list || []) {
      if (c.continuationItemRenderer) { cont = { token: dig(c, "continuationItemRenderer", "continuationEndpoint", "continuationCommand", "token") }; continue; }
      const it = parseResponsiveItem(c.musicResponsiveListItemRenderer); if (it && it.title) tracks.push(it);
    } };
    if (shelf) { take(shelf.contents); const nc = dig(shelf, "continuations", 0, "nextContinuationData"); if (nc && !cont) cont = { ctoken: nc.continuation, itct: nc.clickTrackingParams }; }
    const app = dig(d, "onResponseReceivedActions", 0, "appendContinuationItemsAction");
    if (app) take(app.continuationItems);
    const mpc = dig(d, "continuationContents", "musicPlaylistShelfContinuation") || dig(d, "continuationContents", "musicShelfContinuation");
    if (mpc) { take(mpc.contents); const nc = dig(mpc, "continuations", 0, "nextContinuationData"); if (nc && !cont) cont = { ctoken: nc.continuation, itct: nc.clickTrackingParams }; }
    const tabs0 = dig(two, "tabs", 0, "tabRenderer", "content", "sectionListRenderer", "contents", 0) || {};
    const h = tabs0.musicResponsiveHeaderRenderer || dig(tabs0, "musicEditablePlaylistDetailHeaderRenderer", "header", "musicResponsiveHeaderRenderer")
      || dig(d, "header", "musicDetailHeaderRenderer") || dig(d, "header", "musicEditablePlaylistDetailHeaderRenderer", "header", "musicDetailHeaderRenderer") || dig(d, "header", "musicHeaderRenderer") || {};
    const artists = (dig(h, "straplineTextOne", "runs") || []).map(runInfo);
    const playBtn = (dig(h, "buttons") || []).map(b => dig(b, "musicPlayButtonRenderer", "playNavigationEndpoint")).find(Boolean) || {};
    const firstPlay = tracks.find(t => t.playlistId);
    return {
      title: text(h.title),
      subtitle: text(h.subtitle),
      secondSubtitle: text(h.secondSubtitle),
      description: text(dig(h, "description", "musicDescriptionShelfRenderer", "description")) || text(h.description),
      thumbnails: thumbsOf(h.thumbnail),
      artists,
      playlistId: dig(playBtn, "watchPlaylistEndpoint", "playlistId") || dig(playBtn, "watchEndpoint", "playlistId") || shelf && shelf.playlistId || (firstPlay && firstPlay.playlistId) || "",
      tracks,
      more: parseSections((sl.contents || []).filter(s => s.musicCarouselShelfRenderer)),
      continuation: cont && (cont.token || cont.ctoken) ? cont : null,
    };
  }
  function parsePanelVideo(p) {
    if (!p) return null;
    const by = (dig(p, "longBylineText", "runs") || []).map(runInfo);
    const we = dig(p, "navigationEndpoint", "watchEndpoint") || {};
    return {
      title: text(p.title), subtitle: by, thumbnails: dig(p, "thumbnail", "thumbnails") || [],
      videoId: p.videoId || we.videoId || "", playlistId: we.playlistId || "", playlistSetVideoId: we.playlistSetVideoId || p.playlistSetVideoId || "",
      playerParams: we.playerParams || "", length: text(p.lengthText), album: by.find(s => /ALBUM/.test(s.pageType)) || null,
    };
  }
  function parseNext(d) {
    const panel = dig(d, "contents", "singleColumnMusicWatchNextResultsRenderer", "tabbedRenderer", "watchNextTabbedResultsRenderer", "tabs", 0, "tabRenderer", "content", "musicQueueRenderer", "content", "playlistPanelRenderer")
      || dig(d, "continuationContents", "playlistPanelContinuation") || {};
    const results = (panel.contents || []).map(c => parsePanelVideo(c.playlistPanelVideoRenderer || dig(c, "playlistPanelVideoWrapperRenderer", "primaryRenderer", "playlistPanelVideoRenderer"))).filter(x => x && x.title && x.videoId);
    const cont = dig(panel, "continuations", 0, "nextRadioContinuationData", "continuation") || dig(panel, "continuations", 0, "nextContinuationData", "continuation") || "";
    return { results, continuation: cont, mixId: dig(d, "currentVideoEndpoint", "watchEndpoint", "playlistId") || panel.playlistId || "" };
  }
  // backend/api/search.go parseResponse, plus the "Top result" card YouTube Music shows first.
  function parseSearch(d) {
    const cont = dig(d, "continuationContents", "musicShelfContinuation");
    if (cont) {
      const nc = dig(cont, "continuations", 0, "nextContinuationData");
      return { shelves: [{ title: "", items: (cont.contents || []).map(c => parseResponsiveItem(c.musicResponsiveListItemRenderer)).filter(Boolean) }], continuation: nc ? { ctoken: nc.continuation, itct: nc.clickTrackingParams } : null };
    }
    const app = dig(d, "onResponseReceivedCommands", 0, "appendContinuationItemsAction") || dig(d, "onResponseReceivedActions", 0, "appendContinuationItemsAction");
    if (app) {
      let token = null; const items = [];
      for (const c of app.continuationItems || []) { if (c.continuationItemRenderer) token = dig(c, "continuationItemRenderer", "continuationEndpoint", "continuationCommand", "token"); else { const it = parseResponsiveItem(c.musicResponsiveListItemRenderer); if (it) items.push(it); } }
      return { shelves: [{ title: "", items }], continuation: token ? { token } : null };
    }
    const tabs = dig(d, "contents", "tabbedSearchResultsRenderer", "tabs") || [];
    const sl = dig(tabs.find(t => dig(t, "tabRenderer", "selected")) || tabs[0], "tabRenderer", "content", "sectionListRenderer", "contents") || [];
    const shelves = []; let flat = null, continuation = null, top = null;
    for (const s of sl) {
      if (s.musicCardShelfRenderer) {
        const c = s.musicCardShelfRenderer, nav = c.title && dig(c.title, "runs", 0, "navigationEndpoint") || c.onTap || {};
        top = { title: text(c.title), subtitle: (dig(c, "subtitle", "runs") || []).map(runInfo), thumbnails: thumbsOf(c.thumbnail), videoId: dig(nav, "watchEndpoint", "videoId") || "", playlistId: dig(nav, "watchEndpoint", "playlistId") || "", endpoint: endpointOf(nav),
          extra: (c.contents || []).map(x => parseResponsiveItem(x.musicResponsiveListItemRenderer)).filter(Boolean) };
      } else if (s.musicShelfRenderer) {
        const sh = s.musicShelfRenderer, title = text(sh.title);
        const items = [];
        for (const c of sh.contents || []) {
          if (c.continuationItemRenderer) { const t = dig(c, "continuationItemRenderer", "continuationEndpoint", "continuationCommand", "token"); if (t) continuation = { token: t }; continue; }
          const it = parseResponsiveItem(c.musicResponsiveListItemRenderer); if (it) items.push(it);
        }
        const nc = dig(sh, "continuations", 0, "nextContinuationData");
        if (nc) continuation = { ctoken: nc.continuation, itct: nc.clickTrackingParams };
        const showAll = dig(sh, "bottomEndpoint", "searchEndpoint", "params");
        shelves.push({ title, items, showAll: showAll || "" });
      } else if (s.itemSectionRenderer) {
        for (const c of s.itemSectionRenderer.contents || []) {
          if (!c.musicResponsiveListItemRenderer) continue;
          (flat = flat || { title: "Results", items: [] }).items.push(parseResponsiveItem(c.musicResponsiveListItemRenderer));
        }
      }
    }
    if (flat && flat.items.length) shelves.push(flat);
    if (shelves.length !== 1) continuation = null; // search.go: only a single (filtered) shelf continues
    const chips = (dig(tabs[0], "tabRenderer", "content", "sectionListRenderer", "header", "chipCloudRenderer", "chips") || []).map(c => ({ text: text(dig(c, "chipCloudChipRenderer", "text")), params: dig(c, "chipCloudChipRenderer", "navigationEndpoint", "searchEndpoint", "params") || "" }));
    return { top, shelves, continuation, chips };
  }

  // ---------- what a click on an item does ----------
  const kindOf = it => {
    const pt = (it.endpoint && it.endpoint.pageType) || "", id = (it.endpoint && it.endpoint.browseId) || "";
    if (/ARTIST|USER_CHANNEL/.test(pt) || (!pt && /^UC/.test(id))) return "artist";
    if (/ALBUM|SINGLE|AUDIOBOOK/.test(pt) || (!pt && /^MPRE/.test(id))) return "album";
    if (/PLAYLIST/.test(pt) || (!pt && /^(VL|PL|RD|OLAK)/.test(id))) return "playlist";
    if (it.videoId) return "song";
    if (id) return "browse";
    if (it.playlistId) return "mix";
    return "";
  };
  const subText = it => (it.subtitle || []).map(s => s.text).join("").replace(/^\s*•\s*/, "");
  const artistLabel = it => { const a = (it.subtitle || []).find(s => /ARTIST|USER_CHANNEL/.test(s.pageType)); if (a) return a.text; const t = (it.subtitle || []).map(s => s.text).filter(x => x && x.trim() !== "•" && !/^(Song|Video|Single|EP|Album|Artist|Playlist|Episode)$/.test(x.trim())); return (t[0] || "").replace(/\s*•\s*$/, ""); };

  // ---------- views inside the host ----------
  // Each host keeps a stack of pages; Back returns to the previous one with its scroll position.
  const hosts = new WeakMap();
  function stateOf(host) {
    let s = hosts.get(host);
    if (!s) { s = { stack: [], token: 0 }; hosts.set(host, s); }
    return s;
  }
  function frame(host) {
    host.classList.add("mu-host");
    let root = host.querySelector(":scope > .mu-root");
    if (!root) { root = E("div", { className: "mu-root" }); fill(host, root); }
    return root;
  }
  function showPage(host, build, { push = true } = {}) {
    const st = stateOf(host), root = frame(host);
    const page = E("div", { className: "mu-page" });
    if (push && st.stack.length) {
      const cur = st.stack[st.stack.length - 1]; cur.scroll = window.scrollY; cur.node.remove();
    }
    if (!push) { st.stack.forEach(p => p.node.remove()); st.stack = []; }
    st.stack.push({ node: page, scroll: 0 });
    root.append(page);
    if (st.stack.length > 1) page.append(E("button", { type: "button", className: "mu-back", onclick: () => goBack(host) }, svg("back", 18), "Back"));
    const body = E("div", { className: "mu-body" }, loading());
    page.append(body);
    if (push && st.stack.length > 1) { const top = host.getBoundingClientRect().top + window.scrollY - 70; if (window.scrollY > top) window.scrollTo(0, Math.max(0, top)); }
    const alive = () => st.stack.some(p => p.node === page);
    Promise.resolve().then(() => build(body, alive)).catch(e => { if (page.isConnected) fill(body, errorBox(e, () => { fill(body, loading()); Promise.resolve(build(body, alive)).catch(err => fill(body, errorBox(err))); })); });
  }
  function goBack(host) {
    const st = stateOf(host);
    if (st.stack.length < 2) return;
    st.stack.pop().node.remove();
    const prev = st.stack[st.stack.length - 1];
    frame(host).append(prev.node);
    window.scrollTo(0, prev.scroll || 0);
  }
  const loading = () => E("div", { className: "mu-loading" }, E("span", { className: "mu-spin" }), "Loading YouTube Music…");
  function errorBox(e, retry) {
    const box = E("div", { className: "mu-error" });
    if (!hv() || (e && e.muCode === "nohelper")) {
      box.append(E("strong", { textContent: `Needs Unitex Helper ${MU_HELPER.replace(/\.0$/, "")}` }), " — Music reads YouTube Music through the helper. ", E("a", { href: "install.html", textContent: "Install" }));
    } else if ((e && e.muCode === "old") || vLess(hv(), MU_HELPER)) {
      box.append(E("strong", { textContent: `Needs Unitex Helper ${MU_HELPER.replace(/\.0$/, "")}` }), ` (you have ${hv()}). `, E("a", { href: "install.html", textContent: "Update" }));
    } else {
      box.append(E("strong", { textContent: "Couldn't load YouTube Music" }), ` — ${(e && e.message) || e}. `);
      if (retry) box.append(E("button", { type: "button", className: "mu-chip", textContent: "Try again", onclick: retry }));
    }
    return box;
  }

  function thumbEl(it, cls, size) {
    const src = bestThumb(it.thumbnails, size);
    const wrap = E("div", { className: "mu-thumb " + (cls || "") });
    if (src) wrap.append(E("img", { src, alt: "", loading: "lazy", referrerPolicy: "no-referrer", onerror() { this.remove(); } }));
    else wrap.append(E("span", { className: "mu-thumb-letter", textContent: (it.title || "?")[0] }));
    return wrap;
  }
  // Subtitle with artist/album runs that open their pages.
  function subLine(host, it) {
    const line = E("div", { className: "mu-sub" });
    let first = true;
    for (const s of it.subtitle || []) {
      if (first && /^\s*•\s*$/.test(s.text)) continue;
      first = false;
      if (s.browseId && /ARTIST|ALBUM|PLAYLIST|USER_CHANNEL/.test(s.pageType)) {
        line.append(E("button", { type: "button", className: "mu-link", textContent: s.text, onclick: ev => { ev.stopPropagation(); openEndpoint(host, { browseId: s.browseId, pageType: s.pageType }); } }));
      } else line.append(s.text);
    }
    return line;
  }
  function activate(host, it, list, index) {
    const k = kindOf(it);
    if (k === "artist" || k === "album" || k === "playlist" || k === "browse") return openEndpoint(host, it.endpoint);
    if (k === "song") return list ? player.playList(list, index) : player.playSong(it);
    if (k === "mix") return player.playMix(it.playlistId, "");
  }
  function openEndpoint(host, ep) {
    if (!ep || !ep.browseId) return;
    const k = kindOf({ endpoint: ep });
    if (k === "artist") return showPage(host, (body, alive) => artistPage(host, body, ep, alive));
    if (k === "album" || k === "playlist") return showPage(host, (body, alive) => collectionPage(host, body, ep, alive));
    return showPage(host, (body, alive) => browsePage(host, body, ep, alive));
  }

  function listRow(host, it, list, index, opts = {}) {
    const playing = player.current() && player.current().videoId && player.current().videoId === it.videoId;
    const row = E("div", { className: "mu-row" + (playing ? " mu-playing" : ""), role: "button", tabIndex: 0, onclick: () => activate(host, it, opts.queueList ? list : null, index), onkeydown(e) { if (e.key === "Enter") activate(host, it, opts.queueList ? list : null, index); } });
    if (opts.number) row.append(E("span", { className: "mu-num", textContent: String(index + 1) }));
    else row.append(thumbEl(it, kindOf(it) === "artist" ? "mu-round" : "", 120));
    row.append(E("div", { className: "mu-row-main" },
      E("div", { className: "mu-title" }, it.explicit && E("span", { className: "mu-e", title: "Explicit", textContent: "E" }), it.title),
      subLine(host, opts.number ? { subtitle: (it.subtitle || []).filter(s => !/ALBUM/.test(s.pageType)) } : it)));
    if (it.videoId) row.dataset.vid = it.videoId;
    if (it.length) row.append(E("span", { className: "mu-len", textContent: it.length }));
    if (it.videoId) row.append(E("button", { type: "button", className: "mu-ibtn mu-row-add", title: "Play next", ariaLabel: "Play next", textContent: "+", onclick: ev => { ev.stopPropagation(); player.playNext(it); } }));
    return row;
  }
  function card(host, it) {
    const k = kindOf(it);
    const c = E("div", { className: "mu-card" + (k === "artist" ? " mu-card-artist" : "") + (it.aspect === "MUSIC_TWO_ROW_ITEM_THUMBNAIL_ASPECT_RATIO_RECTANGLE_16_9" ? " mu-card-wide" : ""), role: "button", tabIndex: 0, onclick: () => activate(host, it), onkeydown(e) { if (e.key === "Enter") activate(host, it); } });
    const th = thumbEl(it, k === "artist" ? "mu-round" : "", 360);
    if ((k === "album" || k === "playlist") && it.playlistId) th.append(E("button", { type: "button", className: "mu-card-play", title: "Play", ariaLabel: "Play " + it.title, onclick: ev => { ev.stopPropagation(); player.playMix(it.playlistId, ""); } }, svg("play", 22)));
    c.append(th, E("div", { className: "mu-card-title", textContent: it.title }), subLine(host, it));
    return c;
  }
  function shelfEl(host, sh, extra) {
    const head = E("div", { className: "mu-shelf-head" }, E("div", {}, sh.subheading && E("div", { className: "mu-strap", textContent: sh.subheading }), sh.title && E("h3", { className: "mu-h3", textContent: sh.title })), extra);
    if (sh.browseId && !extra) head.append(E("button", { type: "button", className: "mu-chip", textContent: "See all", onclick: () => openEndpoint(host, { browseId: sh.browseId, params: sh.params, pageType: /^VL/.test(sh.browseId) ? "MUSIC_PAGE_TYPE_PLAYLIST" : "" }) }));
    const box = E("section", { className: "mu-shelf" }, head);
    if (sh.kind === "categories") box.append(E("div", { className: "mu-cats" }, ...sh.categories.map(c => E("button", { type: "button", className: "mu-cat", style: `--mu-stripe:${c.color}`, textContent: c.text, onclick: () => openEndpoint(host, { browseId: c.browseId, params: c.params }) }))));
    else if (sh.kind === "text") box.append(E("p", { className: "mu-desc", textContent: sh.text }));
    else if (sh.kind === "list") box.append(E("div", { className: "mu-list" }, ...sh.items.map((it, i) => listRow(host, it, sh.items, i, { queueList: false }))));
    else if (sh.kind === "grid") box.append(E("div", { className: "mu-grid" }, ...sh.items.map(it => card(host, it))));
    else box.append(E("div", { className: "mu-carousel" }, ...sh.items.map(it => card(host, it))));
    return box;
  }

  // Home / Explore / Charts (Beatbump's home, explore and trending pages).
  const HOME_TABS = [{ id: "FEmusic_home", label: "Home" }, { id: "FEmusic_explore", label: "Explore" }, { id: "FEmusic_charts", label: "Charts" }];
  async function homePage(host, body, browseId, params, alive) {
    const d = await browse(browseId, params);
    if (!alive()) return;
    const pg = parseBrowsePage(d);
    const kids = [];
    if (pg.chips.length) kids.push(E("div", { className: "mu-chips" }, ...pg.chips.map(c => E("button", { type: "button", className: "mu-chip" + (c.params && c.params === params ? " mu-on" : ""), textContent: c.text, onclick: () => { fill(body, loading()); homePage(host, body, c.browseId || browseId, c.params === params ? "" : c.params, alive).catch(e => fill(body, errorBox(e))); } }))));
    const list = E("div", { className: "mu-shelves" }, ...pg.shelves.map(sh => shelfEl(host, sh)));
    kids.push(list);
    if (!pg.shelves.length) kids.push(E("div", { className: "mu-empty", textContent: "YouTube Music didn't show anything here." }));
    fill(body, ...kids);
    moreSections(host, body, list, browseId, pg.continuation, alive);
  }
  // Further home shelves (home.go continuation), loaded as you reach the end.
  function moreSections(host, body, list, browseId, cont, alive) {
    if (!cont) return;
    const btn = E("button", { type: "button", className: "mu-more", textContent: "Show more" });
    const load = async () => {
      if (btn.disabled) return;
      btn.disabled = true; btn.textContent = "Loading…";
      try {
        const d = await innertube("browse", {}, { query: contQuery(cont.ctoken, cont.itct) });
        if (!alive()) return;
        const pg = parseBrowsePage(d);
        list.append(...pg.shelves.map(sh => shelfEl(host, sh)));
        btn.remove(); io && io.disconnect();
        moreSections(host, body, list, browseId, pg.continuation && pg.shelves.length ? pg.continuation : null, alive);
      } catch (e) { btn.disabled = false; btn.textContent = "Show more"; }
    };
    btn.onclick = load;
    body.append(btn);
    const io = "IntersectionObserver" in window ? new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) load(); }, { rootMargin: "400px" }) : null;
    io && io.observe(btn);
  }
  async function browsePage(host, body, ep, alive) {
    const d = await browse(ep.browseId, ep.params);
    if (!alive()) return;
    const pg = parseBrowsePage(d);
    if (!pg.shelves.length) { const col = parseCollection(d); if (col.tracks.length) return renderCollection(host, body, col, ep); }
    const list = E("div", { className: "mu-shelves" }, ...pg.shelves.map(sh => shelfEl(host, sh)));
    fill(body, pg.header && E("h2", { className: "mu-h2", textContent: pg.header }), list, !pg.shelves.length && E("div", { className: "mu-empty", textContent: "Nothing to show here." }));
    moreSections(host, body, list, ep.browseId, pg.continuation, alive);
  }

  async function artistPage(host, body, ep, alive) {
    const d = await browse(ep.browseId, ep.params);
    if (!alive()) return;
    const a = parseArtist(d);
    const img = bestThumb(a.thumbnails, 900);
    const head = E("div", { className: "mu-artist-head" + (img ? "" : " mu-noimg") },
      img && E("img", { className: "mu-artist-bg", src: img, alt: "", referrerPolicy: "no-referrer", onerror() { this.remove(); } }),
      E("div", { className: "mu-artist-info" },
        E("h2", { className: "mu-artist-name", textContent: a.name }),
        a.subscribers && E("div", { className: "mu-sub", textContent: a.subscribers }),
        E("div", { className: "mu-actions" },
          a.buttons.shuffle && E("button", { type: "button", className: "mu-btn mu-primary", onclick: () => player.playMix(a.buttons.shuffle.playlistId, a.buttons.shuffle.videoId, a.buttons.shuffle.params) }, svg("shuffle", 18), "Shuffle"),
          a.buttons.radio && E("button", { type: "button", className: "mu-btn", onclick: () => player.playMix(a.buttons.radio.playlistId, a.buttons.radio.videoId, a.buttons.radio.params) }, "Radio"))));
    const kids = [head];
    if (a.description) { const p = E("p", { className: "mu-desc mu-clamp", textContent: a.description, onclick() { this.classList.toggle("mu-clamp"); } }); kids.push(p); }
    for (const sh of a.shelves) {
      if (sh.kind === "list") {
        // Top songs: played as one list, like Beatbump's artist page.
        const box = shelfEl(host, { ...sh, items: [] });
        box.querySelector(".mu-list").append(...sh.items.map((it, i) => listRow(host, it, sh.items, i, { queueList: true })));
        kids.push(box);
      } else kids.push(shelfEl(host, sh));
    }
    fill(body, ...kids);
  }

  async function collectionPage(host, body, ep, alive) {
    const d = await browse(ep.browseId, ep.params);
    if (!alive()) return;
    renderCollection(host, body, parseCollection(d), ep, alive);
  }
  function renderCollection(host, body, col, ep, alive = () => true) {
    const isAlbum = /ALBUM|SINGLE/.test(ep.pageType || "") || /^MPRE/.test(ep.browseId);
    // Album tracks carry no picture of their own: they use the cover.
    col.tracks.forEach(t => { if (!t.thumbnails.length) t.thumbnails = col.thumbnails; if (isAlbum && !(t.subtitle || []).some(s => s.text)) t.subtitle = col.artists; });
    const playable = () => col.tracks.filter(t => t.videoId);
    const list = E("div", { className: "mu-list" });
    const addRows = (from) => list.append(...col.tracks.slice(from).map((t, i) => listRow(host, t, col.tracks, from + i, { queueList: true, number: isAlbum })));
    addRows(0);
    const head = E("div", { className: "mu-coll-head" },
      thumbEl(col, "mu-coll-art", 544),
      E("div", { className: "mu-coll-info" },
        E("div", { className: "mu-strap", textContent: isAlbum ? "Album" : "Playlist" }),
        E("h2", { className: "mu-h2", textContent: col.title || "Untitled" }),
        col.artists.length ? subLine(host, { subtitle: col.artists }) : null,
        col.subtitle && E("div", { className: "mu-sub", textContent: col.subtitle }),
        col.secondSubtitle && E("div", { className: "mu-sub", textContent: col.secondSubtitle }),
        E("div", { className: "mu-actions" },
          E("button", { type: "button", className: "mu-btn mu-primary", disabled: !playable().length, onclick: () => player.playList(col.tracks, col.tracks.indexOf(playable()[0])) }, svg("play", 18), "Play"),
          E("button", { type: "button", className: "mu-btn", disabled: !playable().length, onclick: () => player.playList(col.tracks, -1, true) }, svg("shuffle", 18), "Shuffle"))));
    const kids = [head];
    if (col.description) kids.push(E("p", { className: "mu-desc mu-clamp", textContent: col.description, onclick() { this.classList.toggle("mu-clamp"); } }));
    kids.push(list);
    if (!col.tracks.length) kids.push(E("div", { className: "mu-empty", textContent: "No tracks here." }));
    fill(body, ...kids);
    let cont = col.continuation;
    const more = E("button", { type: "button", className: "mu-more", textContent: "Show more" });
    more.onclick = async () => {
      more.disabled = true; more.textContent = "Loading…";
      try {
        const d = cont.token ? await innertube("browse", { continuation: cont.token }) : await innertube("browse", {}, { query: contQuery(cont.ctoken, cont.itct) });
        if (!alive()) return;
        const next = parseCollection(d), from = col.tracks.length;
        col.tracks.push(...next.tracks);
        col.tracks.forEach(t => { if (!t.thumbnails.length) t.thumbnails = col.thumbnails; });
        addRows(from);
        cont = next.tracks.length ? next.continuation : null;
        if (!cont) more.remove(); else { more.disabled = false; more.textContent = "Show more"; }
      } catch (e) { more.disabled = false; more.textContent = "Show more"; }
    };
    if (cont) body.append(more);
    for (const sh of col.more || []) body.append(shelfEl(host, sh));
  }

  // Search results grouped like Beatbump's search page, with its filter chips.
  async function searchPage(host, body, q, filterId, alive) {
    const f = FILTERS.find(x => x.id === filterId) || FILTERS[0];
    const chips = E("div", { className: "mu-chips" }, ...FILTERS.map(x => E("button", { type: "button", className: "mu-chip" + (x.id === f.id ? " mu-on" : ""), textContent: x.label, onclick: () => { fill(body, chips, loading()); [...chips.children].forEach((c, i) => c.classList.toggle("mu-on", FILTERS[i].id === x.id)); searchPage(host, body, q, x.id, alive).catch(e => fill(body, chips, errorBox(e))); } })));
    const d = await innertube("search", { query: q, ...(f.params ? { params: f.params } : {}) });
    if (!alive()) return;
    const r = parseSearch(d);
    const kids = [chips];
    if (r.top && r.top.title) {
      const t = r.top, k = kindOf(t);
      kids.push(E("section", { className: "mu-shelf" }, E("h3", { className: "mu-h3", textContent: "Top result" }),
        E("div", { className: "mu-top", role: "button", tabIndex: 0, onclick: () => activate(host, t) },
          thumbEl(t, k === "artist" ? "mu-round" : "", 360),
          E("div", { className: "mu-row-main" }, E("div", { className: "mu-top-title", textContent: t.title }), subLine(host, t),
            t.videoId && E("button", { type: "button", className: "mu-btn mu-primary", onclick: ev => { ev.stopPropagation(); player.playSong(t); } }, svg("play", 18), "Play"))),
        t.extra.length ? E("div", { className: "mu-list" }, ...t.extra.map((it, i) => listRow(host, it, t.extra, i))) : null));
    }
    for (const sh of r.shelves) {
      if (!sh.items.length) continue;
      const fid = FILTERS.find(x => x.label.toLowerCase() === sh.title.toLowerCase() || x.id === sh.title.toLowerCase().replace(/ /g, "_"));
      const extra = f.id === "all" && fid && fid.id !== "all" ? E("button", { type: "button", className: "mu-chip", textContent: "Show all", onclick: () => chips.children[FILTERS.indexOf(fid)].click() }) : null;
      const grid = f.id !== "all" && /albums|artists|playlists/.test(f.id);
      const shelf = grid ? { title: f.id === "all" ? sh.title : "", kind: "grid", items: sh.items } : { title: f.id === "all" ? sh.title : "", kind: "list", items: sh.items };
      kids.push(shelfEl(host, shelf, extra));
    }
    if (!r.shelves.some(s => s.items.length) && !r.top) kids.push(E("div", { className: "mu-empty", textContent: `No music found for “${q}”.` }));
    fill(body, ...kids);
    // Show more (search.go continuation) for a single filtered shelf.
    let cont = f.id !== "all" ? r.continuation : null;
    if (!cont) return;
    const target = body.querySelector(".mu-shelf:last-of-type .mu-list, .mu-shelf:last-of-type .mu-grid");
    const more = E("button", { type: "button", className: "mu-more", textContent: "Show more" });
    more.onclick = async () => {
      more.disabled = true; more.textContent = "Loading…";
      try {
        const d2 = cont.token ? await innertube("search", { continuation: cont.token }) : await innertube("search", { query: q, ...(f.params ? { params: f.params } : {}) }, { query: contQuery(cont.ctoken, cont.itct) });
        if (!alive()) return;
        const r2 = parseSearch(d2), items = (r2.shelves[0] || { items: [] }).items;
        if (target) target.append(...items.map((it, i) => target.classList.contains("mu-grid") ? card(host, it) : listRow(host, it, items, i)));
        cont = items.length ? r2.continuation : null;
        if (!cont) more.remove(); else { more.disabled = false; more.textContent = "Show more"; }
      } catch { more.disabled = false; more.textContent = "Show more"; }
    };
    body.append(more);
  }

  // Beatbump's search box with suggestions (backend/api/get_search_suggestions.go).
  function searchBox(host, q) {
    const input = E("input", { type: "search", className: "mu-search-input", placeholder: "Search songs, albums, artists", value: q || "", autocomplete: "off", ariaLabel: "Search music" });
    const sug = E("div", { className: "mu-sug", hidden: true });
    let seq = 0, timer = 0;
    const go = v => { sug.hidden = true; v = (v || "").trim(); if (v) { input.value = v; renderMusicTab(v, host); } };
    input.addEventListener("input", () => {
      clearTimeout(timer);
      const v = input.value.trim();
      if (!v) { sug.hidden = true; return; }
      timer = setTimeout(async () => {
        const my = ++seq;
        try {
          const d = await innertube("music/get_search_suggestions", { input: v }, { ms: 6000 });
          if (my !== seq) return;
          const list = (dig(d, "contents", 0, "searchSuggestionsSectionRenderer", "contents") || []).map(c => dig(c, "searchSuggestionRenderer", "navigationEndpoint", "searchEndpoint", "query")).filter(Boolean).slice(0, 8);
          fill(sug, ...list.map(s => E("button", { type: "button", className: "mu-sug-item", textContent: s, onmousedown: e => { e.preventDefault(); go(s); } })));
          sug.hidden = !list.length;
        } catch { sug.hidden = true; }
      }, 180);
    });
    input.addEventListener("keydown", e => { if (e.key === "Enter") go(input.value); if (e.key === "Escape") sug.hidden = true; });
    input.addEventListener("blur", () => setTimeout(() => { sug.hidden = true; }, 150));
    return E("form", { className: "mu-search", onsubmit: e => { e.preventDefault(); go(input.value); } }, input, sug);
  }

  function renderMusicTab(query, host) {
    if (!host) return;
    player.ensure();
    const q = (query || "").trim();
    const st = stateOf(host);
    st.token++;
    const root = frame(host);
    let top = root.querySelector(":scope > .mu-top-bar");
    if (!top) { top = E("div", { className: "mu-top-bar" }); root.prepend(top); }
    const tabs = E("div", { className: "mu-tabs" });
    fill(top, searchBox(host, q), tabs);
    showPage(host, (body, alive) => q ? searchPage(host, body, q, "all", alive) : homePage(host, body, "FEmusic_home", "", alive), { push: false });
    if (!q) {
      const set = id => [...tabs.children].forEach((b, i) => b.classList.toggle("mu-on", HOME_TABS[i].id === id));
      tabs.append(...HOME_TABS.map(t => E("button", { type: "button", className: "mu-tab", textContent: t.label, onclick: () => { set(t.id); showPage(host, (body, alive) => homePage(host, body, t.id, "", alive), { push: false }); } })));
      set("FEmusic_home");
    }
  }

  // ---------- the player (Beatbump's lib/player.ts + stores/list/sessionList.ts) ----------
  const player = (() => {
    let bar = null, audio = null, embed = null, engine = "audio", ui = {};
    let queue = [], original = null, pos = -1, mixId = "", mixCont = "", auto = false, loadingMore = false;
    let shuffled = false, repeat = store.get("mu.repeat", "off"), volume = store.get("mu.volume", 1), muted = false;
    let streamFails = 0, playSeq = 0, posTimer = 0;

    function ensure() {
      if (bar && bar.isConnected) return;
      audio = E("audio", { preload: "auto", className: "mu-audio" });
      audio.volume = volume;
      audio.addEventListener("timeupdate", () => engine === "audio" && tick(audio.currentTime, audio.duration));
      audio.addEventListener("durationchange", () => engine === "audio" && tick(audio.currentTime, audio.duration));
      audio.addEventListener("play", () => engine === "audio" && setPlaying(true));
      audio.addEventListener("pause", () => engine === "audio" && setPlaying(false));
      audio.addEventListener("ended", () => engine === "audio" && ended());
      audio.addEventListener("error", () => { if (engine === "audio" && audio.getAttribute("src")) { streamFails++; useEmbed(queue[pos]); } });
      ui.art = E("div", { className: "mu-p-art" });
      ui.title = E("div", { className: "mu-p-title", textContent: "" });
      ui.artist = E("div", { className: "mu-p-artist", textContent: "" });
      ui.play = iconBtn("play", "Play", () => toggle(), 30); ui.play.classList.add("mu-p-play");
      ui.prev = iconBtn("prev", "Previous", () => prev());
      ui.next = iconBtn("next", "Next", () => next(true));
      ui.shuffle = iconBtn("shuffle", "Shuffle", () => toggleShuffle(), 20); ui.shuffle.classList.add("mu-p-opt");
      ui.repeat = iconBtn("repeat", "Repeat", () => cycleRepeat(), 20); ui.repeat.classList.add("mu-p-opt");
      ui.cur = E("span", { className: "mu-p-time", textContent: "0:00" });
      ui.dur = E("span", { className: "mu-p-time", textContent: "0:00" });
      ui.seek = E("input", { type: "range", className: "mu-p-seek", min: 0, max: 1000, value: 0, step: 1, ariaLabel: "Seek" });
      ui.seek.addEventListener("input", () => { ui.seeking = true; ui.cur.textContent = fmtTime(ui.seek.value / 1000 * (ui.duration || 0)); });
      ui.seek.addEventListener("change", () => { ui.seeking = false; seek(ui.seek.value / 1000 * (ui.duration || 0)); });
      ui.vol = E("input", { type: "range", className: "mu-p-vol", min: 0, max: 100, value: Math.round(volume * 100), ariaLabel: "Volume" });
      ui.vol.addEventListener("input", () => setVolume(ui.vol.value / 100));
      ui.mute = iconBtn(volume ? "volume" : "mute", "Mute", () => { muted = !muted; applyVolume(); }, 20);
      ui.queueBtn = iconBtn("queue", "Up next", () => toggleQueue(), 22);
      ui.videoBtn = iconBtn("video", "Show video", () => toggleVideo(), 20); ui.videoBtn.hidden = true;
      ui.close = iconBtn("close", "Close player", () => stop(), 18);
      ui.qShuffle = iconBtn("shuffle", "Shuffle", () => toggleShuffle(), 20);
      ui.qRepeat = iconBtn("repeat", "Repeat", () => cycleRepeat(), 20);
      ui.queue = E("div", { className: "mu-q", hidden: true }, E("div", { className: "mu-q-head" }, E("strong", { textContent: "Up next" }), E("div", { className: "mu-q-opts" }, ui.qShuffle, ui.qRepeat), iconBtn("close", "Close", () => toggleQueue(false), 18)), E("div", { className: "mu-q-list" }));
      ui.video = E("div", { className: "mu-video mu-video-min" });
      ui.note = E("div", { className: "mu-p-note", hidden: true });
      bar = E("div", { className: "mu-player", hidden: true, role: "region", ariaLabel: "Music player" },
        E("div", { className: "mu-p-progress" }, ui.cur, ui.seek, ui.dur),
        E("div", { className: "mu-p-row" },
          E("div", { className: "mu-p-now" }, ui.art, E("div", { className: "mu-p-text" }, ui.title, ui.artist)),
          E("div", { className: "mu-p-ctrls" }, ui.shuffle, ui.prev, ui.play, ui.next, ui.repeat),
          E("div", { className: "mu-p-side" }, E("div", { className: "mu-p-volbox" }, ui.mute, ui.vol), ui.videoBtn, ui.queueBtn, ui.close)),
        ui.note);
      document.body.append(bar, ui.queue, ui.video, audio);
      updateOpts();
    }

    const current = () => queue[pos] || null;
    function showBar() { ensure(); bar.hidden = false; document.body.classList.add("mu-has-player"); }
    function note(msg) { ui.note.textContent = msg; ui.note.hidden = !msg; }

    // Beatbump's player endpoint: IOS_MUSIC client, itag 140 (mp4a) first (parsers/player.ts sort()).
    async function streamFor(it) {
      const d = await innertube("player", {
        videoId: it.videoId, ...(it.playlistId ? { playlistId: it.playlistId } : {}),
        contentCheckOk: true, racyCheckOk: true,
        playbackContext: { contentPlaybackContext: { html5Preference: "HTML5_PREF_WANTS" } },
      }, { client: IOS_MUSIC, ms: 10000 });
      const status = dig(d, "playabilityStatus", "status");
      if (status !== "OK") throw new Error(dig(d, "playabilityStatus", "reason") || `not playable (${status || "no answer"})`);
      const fmts = (dig(d, "streamingData", "adaptiveFormats") || []).filter(f => f.url && /^audio\//.test(f.mimeType || ""));
      const can = m => { try { return !!audio.canPlayType(m.split(";")[0] + (/codecs/.test(m) ? ";" + m.split(";")[1] : "")); } catch { return false; } };
      const pick = fmts.find(f => +f.itag === 140) || fmts.filter(f => can(f.mimeType)).sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0))[0];
      if (!pick) throw new Error("no plain audio address");
      return { url: pick.url, duration: (+pick.approxDurationMs || 0) / 1000 || +dig(d, "videoDetails", "lengthSeconds") || 0 };
    }

    async function load(index, autoplay = true) {
      if (index < 0 || index >= queue.length) return;
      showBar();
      pos = index;
      const it = queue[pos], my = ++playSeq;
      paintNow(it); renderQueue(); markRows(); prefetchMix();
      note("");
      ui.duration = parseLen(it.length); tick(0, ui.duration);
      if (streamFails >= 2 || engine === "embed-only") return useEmbed(it, autoplay);
      try {
        const s = await streamFor(it);
        if (my !== playSeq) return;
        stopEmbed();
        engine = "audio";
        audio.src = s.url;
        if (s.duration) ui.duration = s.duration;
        applyVolume();
        if (autoplay) audio.play().catch(e => { if (e && e.name === "NotAllowedError") setPlaying(false); });
        streamFails = 0;
      } catch (e) {
        if (my !== playSeq) return;
        if (e && (e.muCode === "nohelper" || e.muCode === "old")) streamFails = 2;
        else streamFails++;
        useEmbed(it, autoplay);
      }
    }

    // When the stream can't be read directly: YouTube's own embedded player (youtube-nocookie.com).
    function useEmbed(it, autoplay = true) {
      if (!it) return;
      engine = "embed";
      try { audio.pause(); audio.removeAttribute("src"); audio.load(); } catch {}
      stopEmbed();
      const origin = /^https?:/.test(location.origin) ? `&origin=${encodeURIComponent(location.origin)}` : "";
      embed = E("iframe", { className: "mu-embed", title: "YouTube player", allow: "autoplay; encrypted-media", referrerPolicy: "strict-origin-when-cross-origin",
        src: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(it.videoId)}?enablejsapi=1&autoplay=${autoplay ? 1 : 0}&playsinline=1&controls=0&rel=0${origin}` });
      embed.addEventListener("load", () => { post({ event: "listening", id: "mu", channel: "widget" }); setTimeout(applyVolume, 400); });
      fill(ui.video, embed);
      ui.videoBtn.hidden = false;
      setPlaying(autoplay);
    }
    function stopEmbed() { if (embed) { embed.remove(); embed = null; } ui.videoBtn.hidden = true; ui.video.classList.add("mu-video-min"); }
    const post = msg => { try { embed && embed.contentWindow.postMessage(JSON.stringify(msg), "*"); } catch {} };
    const cmd = (func, args = []) => post({ event: "command", func, args, id: "mu", channel: "widget" });
    window.addEventListener("message", e => {
      if (!embed || e.source !== embed.contentWindow) return;
      let d; try { d = typeof e.data === "string" ? JSON.parse(e.data) : e.data; } catch { return; }
      if (!d) return;
      if (d.event === "onReady") { post({ event: "listening", id: "mu", channel: "widget" }); applyVolume(); }
      const info = d.info;
      if (d.event === "onStateChange" || (d.event === "infoDelivery" && info && info.playerState != null)) {
        const s = d.event === "onStateChange" ? info : info.playerState;
        if (s === 1) setPlaying(true); else if (s === 2) setPlaying(false); else if (s === 0) ended();
      }
      if (d.event === "infoDelivery" && info) {
        if (info.duration) ui.duration = info.duration;
        if (info.currentTime != null) tick(info.currentTime, ui.duration);
      }
      if (d.event === "onError") { note("YouTube won't play this one here — skipping."); setTimeout(() => next(true), 1200); }
    });

    function toggle() {
      if (!current()) return;
      if (engine === "audio") { if (audio.paused) audio.play().catch(() => {}); else audio.pause(); }
      else { if (ui.playing) cmd("pauseVideo"); else cmd("playVideo"); setPlaying(!ui.playing); }
    }
    function seek(t) {
      if (engine === "audio") { try { audio.currentTime = t; } catch {} }
      else cmd("seekTo", [t, true]);
      tick(t, ui.duration);
    }
    function setVolume(v) { volume = Math.max(0, Math.min(1, v)); muted = false; store.set("mu.volume", volume); applyVolume(); }
    function applyVolume() {
      const v = muted ? 0 : volume;
      if (audio) audio.volume = v;
      if (embed) { cmd("setVolume", [Math.round(v * 100)]); cmd(v ? "unMute" : "mute"); }
      if (ui.mute) ui.mute.replaceChildren(svg(v ? "volume" : "mute", 20));
      if (ui.vol && !muted) ui.vol.value = Math.round(volume * 100);
    }
    function setPlaying(p) {
      ui.playing = p;
      ui.play.replaceChildren(svg(p ? "pause" : "play", 30));
      ui.play.title = ui.play.ariaLabel = p ? "Pause" : "Play";
      if ("mediaSession" in navigator) try { navigator.mediaSession.playbackState = p ? "playing" : "paused"; } catch {}
    }
    function tick(t, d) {
      if (d && isFinite(d)) ui.duration = d;
      const dur = ui.duration || 0;
      if (!ui.seeking) { ui.cur.textContent = fmtTime(t); ui.seek.value = dur ? Math.round(t / dur * 1000) : 0; }
      ui.dur.textContent = fmtTime(dur);
      ui.seek.style.setProperty("--mu-fill", (dur ? Math.min(100, t / dur * 100) : 0) + "%");
      ui.time = t;
      // Media Session position (lib/player.ts setPosition), a few times a minute is plenty.
      if ("mediaSession" in navigator && navigator.mediaSession.setPositionState && dur && Date.now() - posTimer > 5000) {
        posTimer = Date.now();
        try { navigator.mediaSession.setPositionState({ duration: dur, position: Math.min(t, dur), playbackRate: 1 }); } catch {}
      }
    }
    function ended() {
      if (repeat === "one") { seek(0); if (engine === "audio") audio.play().catch(() => {}); else cmd("playVideo"); return; }
      next(false);
    }
    function next(user) {
      if (pos + 1 < queue.length) return load(pos + 1);
      if (repeat === "all" && queue.length) return load(0);
      if (auto) return loadMoreMix().then(added => { if (added) load(pos + 1); else if (!user) setPlaying(false); });
      if (!user) setPlaying(false);
    }
    function prev() {
      if ((ui.time || 0) > 3 || pos <= 0) return seek(0);
      load(pos - 1);
    }

    // Beatbump's metaDataHandler.
    function paintNow(it) {
      fill(ui.art, thumbEl(it, "", 120));
      ui.title.textContent = it.title;
      ui.artist.textContent = artistLabel(it);
      if (!("mediaSession" in navigator)) return;
      try {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: it.title, artist: artistLabel(it), album: it.album ? it.album.text : "",
          artwork: (it.thumbnails || []).slice().reverse().map(t => ({ src: /googleusercontent|ggpht/.test(t.url) ? bestThumb([t], 544) : t.url, sizes: `${t.width || 512}x${t.height || 512}`, type: "image/jpeg" })),
        });
        const h = (a, f) => { try { navigator.mediaSession.setActionHandler(a, f); } catch {} };
        h("play", () => { if (!ui.playing) toggle(); });
        h("pause", () => { if (ui.playing) toggle(); });
        h("previoustrack", () => prev());
        h("nexttrack", () => next(true));
        h("seekto", s => s && s.seekTime != null && seek(s.seekTime));
        h("seekbackward", s => seek(Math.max(0, (ui.time || 0) - ((s && s.seekOffset) || 10))));
        h("seekforward", s => seek((ui.time || 0) + ((s && s.seekOffset) || 10)));
      } catch {}
    }

    // Up next (sessionList.initAutoMixSession / initPlaylistSession).
    async function fetchNext(videoId, playlistId, params, continuation) {
      const body = continuation ? { continuation, enablePersistentPlaylistPanel: true, isAudioOnly: true, tunerSettingValue: "AUTOMIX_SETTING_NORMAL" }
        : { ...(videoId ? { videoId } : {}), ...(playlistId ? { playlistId: playlistId.replace(/^VL/, "") } : {}), enablePersistentPlaylistPanel: true, isAudioOnly: true, tunerSettingValue: "AUTOMIX_SETTING_NORMAL", params: params || "wAEB" };
      return parseNext(await innertube("next", body));
    }
    const normal = it => ({ ...it, subtitle: it.subtitle || [], thumbnails: it.thumbnails || [] });
    async function playSong(it) {
      it = normal(it);
      setQueue([it], 0, true);
      load(0);
      try {
        const r = await fetchNext(it.videoId, it.playlistId || `RDAMVM${it.videoId}`, it.playerParams);
        if (queue[0] !== it) return; // something else started meanwhile
        const rest = r.results.filter(x => x.videoId !== it.videoId);
        queue.push(...rest); mixId = r.mixId; mixCont = r.continuation;
        if (shuffled) { original = queue.slice(); shuffleAfter(); }
        renderQueue(); prefetchMix();
      } catch {}
    }
    async function playMix(playlistId, videoId, params) {
      showBar(); note("Loading…");
      ui.title.textContent = "Loading…"; ui.artist.textContent = "";
      try {
        const r = await fetchNext(videoId, playlistId, params);
        if (!r.results.length) throw new Error("This list has nothing to play.");
        mixId = r.mixId; mixCont = r.continuation;
        setQueue(r.results, 0, /^RD/.test(playlistId || "") || !playlistId);
        load(0);
      } catch (e) { note(e.muCode ? "Music needs Unitex Helper " + MU_HELPER.replace(/\.0$/, "") + "." : "Couldn't start this: " + e.message); }
    }
    function playList(list, index, shuffle = false) {
      const items = list.filter(t => t.videoId).map(normal);
      if (!items.length) return;
      let start = index < 0 ? 0 : Math.max(0, items.findIndex(t => t.videoId === (list[index] || {}).videoId));
      if (shuffle) { start = Math.floor(Math.random() * items.length); if (!shuffled) { shuffled = true; updateOpts(); } }
      setQueue(items, start, false);
      if (shuffled) shuffleAfter();
      load(pos);
    }
    function playNext(it) {
      it = normal(it);
      if (!queue.length) return playSong(it);
      queue.splice(pos + 1, 0, it); if (original) original.push(it);
      renderQueue(); note(`“${it.title}” plays next`); setTimeout(() => note(""), 2500);
    }
    function setQueue(items, start, isAuto) { queue = items.slice(); pos = start; auto = isAuto; original = null; mixCont = ""; if (shuffled) original = queue.slice(); }
    async function loadMoreMix() {
      if (loadingMore || !auto) return 0;
      loadingMore = true;
      try {
        const last = queue[queue.length - 1];
        const r = mixCont ? await fetchNext("", "", "", mixCont) : await fetchNext(last.videoId, mixId || `RDAMVM${last.videoId}`);
        const have = new Set(queue.map(q => q.videoId));
        const add = r.results.filter(x => !have.has(x.videoId));
        mixCont = r.continuation || "";
        queue.push(...add); if (original) original.push(...add);
        renderQueue();
        return add.length;
      } catch { return 0; } finally { loadingMore = false; }
    }
    function prefetchMix() { if (auto && queue.length - pos <= 2) loadMoreMix(); }

    // Shuffle the tracks after the current one; turning it off puts the list back (Controls.svelte).
    function shuffleAfter() {
      const cur = queue[pos], rest = queue.filter((_, i) => i !== pos);
      for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [rest[i], rest[j]] = [rest[j], rest[i]]; }
      queue = cur ? [cur, ...rest] : rest; pos = cur ? 0 : -1;
    }
    function toggleShuffle() {
      ensure();
      shuffled = !shuffled;
      if (shuffled) { original = queue.slice(); shuffleAfter(); }
      else if (original) { const cur = queue[pos]; queue = original.filter(x => queue.includes(x)).concat(queue.filter(x => !original.includes(x))); pos = Math.max(0, queue.indexOf(cur)); original = null; }
      updateOpts(); renderQueue();
    }
    function cycleRepeat() { repeat = repeat === "off" ? "all" : repeat === "all" ? "one" : "off"; store.set("mu.repeat", repeat); updateOpts(); }
    function updateOpts() {
      if (!ui.shuffle) return;
      for (const b of [ui.shuffle, ui.qShuffle]) { b.classList.toggle("mu-on", shuffled); b.ariaPressed = String(shuffled); }
      for (const b of [ui.repeat, ui.qRepeat]) {
        b.classList.toggle("mu-on", repeat !== "off");
        b.dataset.one = repeat === "one" ? "1" : "";
        b.title = b.ariaLabel = repeat === "off" ? "Repeat: off" : repeat === "all" ? "Repeat: all" : "Repeat: one";
      }
    }
    function toggleQueue(force) {
      ensure();
      const show = force != null ? force : ui.queue.hidden;
      ui.queue.hidden = !show; ui.queueBtn.classList.toggle("mu-on", show);
      if (show) { renderQueue(); const c = ui.queue.querySelector(".mu-q-cur"); c && c.scrollIntoView({ block: "nearest" }); }
    }
    function toggleVideo() { ui.video.classList.toggle("mu-video-min"); ui.videoBtn.classList.toggle("mu-on", !ui.video.classList.contains("mu-video-min")); }
    function renderQueue() {
      if (!ui.queue || ui.queue.hidden) return;
      const list = ui.queue.querySelector(".mu-q-list");
      fill(list, ...queue.map((it, i) => E("div", { className: "mu-row mu-q-row" + (i === pos ? " mu-q-cur mu-playing" : ""), role: "button", tabIndex: 0, onclick: () => load(i), onkeydown(e) { if (e.key === "Enter") load(i); } },
        thumbEl(it, "", 120),
        E("div", { className: "mu-row-main" }, E("div", { className: "mu-title", textContent: it.title }), E("div", { className: "mu-sub", textContent: artistLabel(it) })),
        it.length && E("span", { className: "mu-len", textContent: it.length }),
        i !== pos && E("button", { type: "button", className: "mu-ibtn mu-row-add", title: "Remove", ariaLabel: "Remove from up next", textContent: "×", onclick: ev => { ev.stopPropagation(); queue.splice(i, 1); if (original) original = original.filter(x => x !== it); if (i < pos) pos--; renderQueue(); } }))));
      if (!queue.length) list.append(E("div", { className: "mu-empty", textContent: "Nothing queued." }));
    }
    function markRows() {
      const id = current() && current().videoId;
      document.querySelectorAll(".mu-root .mu-row[data-vid]").forEach(r => r.classList.toggle("mu-playing", !!id && r.dataset.vid === id));
    }
    function stop() {
      playSeq++;
      try { audio.pause(); audio.removeAttribute("src"); audio.load(); } catch {}
      stopEmbed(); queue = []; pos = -1; auto = false; original = null;
      bar.hidden = true; ui.queue.hidden = true; document.body.classList.remove("mu-has-player");
      if ("mediaSession" in navigator) try { navigator.mediaSession.metadata = null; } catch {}
      setPlaying(false);
    }
    return { ensure, current, playSong, playMix, playList, playNext };
  })();

  window.renderMusicTab = renderMusicTab;
})();
