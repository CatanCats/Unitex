// Unitex: what Flathub's API would answer, made in the browser from Unitex's app search (Google Play, the App
// Store, Steam, the Microsoft Store, F-Droid and Flathub, read by the Unitex page this front end is shown in:
// window.parent.unitexApps). Collections, categories and search are app searches; an app's page is built from
// the card that listed it. Each app gets an ID Flathub's pages accept (Google Play's package name, "apple.id123",
// "steam.app570"…), and the cards are kept in this tab so its page and its Install button (bridge.js) find them.

type Card = { name: string; url: string; icon?: string; banner?: string; developer?: string; summary?: string; rating?: number; reviews?: number;
  price?: string; free?: boolean; openSource?: boolean; license?: string; platforms?: string[]; category?: string; site?: string; game?: boolean }

const KEY = "unitex.appstore.apps"
const known = (): Record<string, Card> => { try { return JSON.parse(sessionStorage.getItem(KEY) || "{}") } catch { return {} } }
function remember(list: [string, Card][]) {
  const all = known()
  for (const [id, c] of list) all[id] = c
  try { sessionStorage.setItem(KEY, JSON.stringify(all)) } catch {}
}
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 80)
export function idOf(c: Card): string {
  let m: RegExpMatchArray | null
  try {
    const u = new URL(c.url)
    if (/play\.google\.com$/.test(u.hostname) && (m = [u.searchParams.get("id") || ""] as any) && m[0]) return m[0]
    if ((m = u.href.match(/flathub\.org\/(?:[a-z-]+\/)?apps\/([\w.-]+)/))) return m[1]
    if ((m = u.href.match(/f-droid\.org\/(?:[a-z-]+\/)?packages\/([\w.]+)/))) return m[1]
    if ((m = u.href.match(/apps\.apple\.com\/.*\/id(\d+)/))) return `apple.app.id${m[1]}`
    if ((m = u.href.match(/store\.steampowered\.com\/app\/(\d+)/))) return `steam.app.id${m[1]}`
    if ((m = u.href.match(/apps\.microsoft\.com\/.*\/([a-z0-9]{12})/i))) return `microsoft.store.${m[1].toLowerCase()}`
    return `web.${slug(u.hostname)}.${slug(u.pathname) || "app"}`
  } catch { return `web.app.${slug(c.name)}` }
}
const parent = (): any => { try { return window.parent !== window ? window.parent : null } catch { return null } }
async function find(q: string): Promise<[string, Card][]> {
  const p = parent()
  let list: Card[] = []
  if (p?.unitexApps) { try { list = await p.unitexApps(q) } catch {} }
  const seen = new Set<string>(), out: [string, Card][] = []
  for (const c of list) {
    if (!c?.url || !c.name) continue
    const id = idOf(c)
    if (seen.has(id)) continue
    seen.add(id); out.push([id, c])
  }
  remember(out)
  return out
}

// Flathub's categories and collections, as app searches.
const CATEGORY_QUERY: Record<string, string> = {
  audiovideo: "music and video player", development: "code editor", education: "education learning", game: "@steam", graphics: "photo editor",
  network: "web browser", office: "office documents", science: "science", system: "system utilities", utility: "utilities", healthfitness: "fitness workout",
}
const COLLECTION_QUERY: Record<string, string> = {
  popular: "@apple:top-free", trending: "@steam", "recently-updated": "@apple:top-paid", "recently-added": "new apps", mobile: "@apple:top-free", verified: "popular apps",
}

const html = (s = "") => s.replace(/[&<>"]/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]!))
const isMobile = (c: Card) => (c.platforms || []).some(p => /android|iphone/i.test(p))
function indexItem(id: string, c: Card, category?: string) {
  return {
    name: c.name, summary: c.summary || [c.developer, c.site].filter(Boolean).join(" · "), description: c.summary || "", id, app_id: id, type: "desktop-application",
    project_license: c.license || (c.openSource ? "Open source" : "Proprietary"), is_free_license: !!c.openSource, icon: c.icon || null,
    main_categories: category ? [category] : [], sub_categories: [], developer_name: c.developer || c.site || null,
    verification_verified: false, verification_method: "none", verification_login_name: null, verification_login_provider: null,
    verification_login_is_organization: null, verification_website: null, verification_timestamp: null, runtime: null,
    updated_at: Math.floor(Date.now() / 1000), arches: [], isMobileFriendly: isMobile(c), installs_last_month: c.reviews || 0,
  }
}
function page(list: [string, Card][], params: any, query = "", category?: string) {
  const per = +params.per_page || +params.hits_per_page || 24, pg = Math.max(1, +params.page || 1)
  const hits = list.slice((pg - 1) * per, pg * per).map(([id, c]) => indexItem(id, c, category))
  return { hits, query, processingTimeMs: 1, hitsPerPage: per, page: pg, totalPages: Math.max(1, Math.ceil(list.length / per)), totalHits: list.length, facetDistribution: {} }
}
function appstream(id: string, c: Card) {
  const facts = [c.developer && `By ${html(c.developer)}`, c.price && `Price: ${html(c.price)}`, c.rating && `Rated ${c.rating} out of 5${c.reviews ? ` (${c.reviews.toLocaleString("en")} ratings)` : ""}`,
    c.platforms?.length && `Runs on ${html(c.platforms.join(", "))}`, c.license && `Licence: ${html(c.license)}`].filter(Boolean)
  return {
    type: "desktop-application", id, name: c.name, summary: c.summary || [c.developer, c.site].filter(Boolean).join(" · "),
    description: `${c.summary ? `<p>${html(c.summary)}</p>` : ""}<ul>${facts.map(f => `<li>${f}</li>`).join("")}</ul><p>From ${html(c.site || "the store")}.</p>`,
    developer_name: c.developer || null, icon: c.icon || null, icons: c.icon ? [{ url: c.icon, width: 128, height: 128, scale: 1 }] : [],
    screenshots: c.banner ? [{ sizes: [{ src: c.banner, width: "1248", height: "702", scale: "1x" }], default: true }] : [],
    releases: [], urls: { homepage: c.url }, categories: c.game ? ["Game"] : c.category ? [c.category] : [], project_license: c.license || null,
    bundle: { value: `app/${id}/x86_64/stable`, type: "flatpak" }, metadata: {}, is_free_license: !!c.openSource, isMobileFriendly: isMobile(c), is_eol: false,
  }
}
const EMPTY_SUMMARY = (id: string) => ({ id, arches: [], branch: "stable", timestamp: Math.floor(Date.now() / 1000), download_size: 0, installed_size: 0,
  metadata: { name: id, runtime: "", sdk: "", tags: [], command: "", permissions: { shared: [], sockets: [], devices: [], filesystems: [], "session-bus": { talk: [], own: [] } }, extensions: {}, builtExtensions: [], extraData: null } })

async function cardFor(id: string): Promise<Card | undefined> {
  const have = known()[id]
  if (have) return have
  // A link straight to an app nobody listed in this tab: look for it by its name in the ID.
  const words = id.replace(/^(apple|steam|microsoft|web)\.(app|store)?\.?(id)?/, "").split(/[._-]/).filter(w => w.length > 2 && !/^(com|org|net|app|android|id\d+)$/.test(w)).join(" ")
  if (words) for (const [i, c] of await find(words)) if (i === id) return c
  return undefined
}

export async function answer(method: string, path: string, params: any, body: any): Promise<any> {
  if (typeof window === "undefined") return undefined // building: no data
  let m: RegExpMatchArray | null
  if (method === "post" && path === "/search") {
    const q = String(body?.query || "").trim()
    return page(q ? await find(q) : [], { per_page: body?.hits_per_page || 21, page: body?.page || 1 }, q)
  }
  if ((m = path.match(/^\/collection\/category\/([^/]+)(\/subcategories)?$/))) {
    const sub = [].concat(params.subcategory || []).join(" ")
    return page(await find(sub ? `${sub} ${m[1] === "game" ? "games" : ""}`.trim() : CATEGORY_QUERY[m[1]] || m[1]), params, "", m[1])
  }
  if ((m = path.match(/^\/collection\/(developer|keyword)\/?(.*)$/))) return page(await find(decodeURIComponent(m[2] || params.keyword || "")), params)
  if ((m = path.match(/^\/collection\/([a-z-]+)$/)) && COLLECTION_QUERY[m[1]]) return page(await find(COLLECTION_QUERY[m[1]]), params)
  if ((m = path.match(/^\/appstream\/(.+)$/))) { const id = decodeURIComponent(m[1]), c = await cardFor(id); return c ? appstream(id, c) : undefined }
  if ((m = path.match(/^\/summary\/(.+)$/))) return EMPTY_SUMMARY(decodeURIComponent(m[1]))
  if ((m = path.match(/^\/verification\/(.+)\/status$/))) return { verified: false, method: "none", detail: null }
  if (/^\/eol\/(rebase|message)\//.test(path)) return null
  if (/^\/addon\//.test(path)) return []
  if ((m = path.match(/^\/app-picks\/app-of-the-day\/(.+)$/))) { const l = await find("@apple:top-free"); return l[0] ? { app_id: l[new Date().getDate() % l.length][0], day: m[1] } : undefined }
  if (/^\/app-picks\/apps-of-the-week\//.test(path)) { const l = await find("@steam"); return { apps: l.slice(0, 5).map(([id], i) => ({ app_id: id, position: i + 1, isFullscreen: false })) } }
  if (/^\/app-picks\/curated-app-selections\//.test(path)) return []
  if (/^\/favorites\/.+\/count/.test(path)) return 0
  if (path === "/platforms") return {}
  return undefined
}
