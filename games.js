// Alternatives (like AlternativeTo shows them): Unitex's own list (alternatives.js) plus Flathub and F-Droid
// through the helper. (Games are the Games tab's own site, arcade/.)

const bigIcon = url => `https://www.google.com/s2/favicons?domain=${host(url)}&sz=128`;

const ALT_STOP = new Set(["alternative", "alternatives", "to", "for", "open", "source", "free", "foss", "self", "hosted", "best", "like", "replacement", "replace", "the", "a", "an", "of", "app", "apps", "software", "tool", "tools"]);
const altTerms = q => String(q || "").toLowerCase().replace(/[^a-z0-9+ ]/g, " ").split(/\s+/).filter(w => w.length > 1 && !ALT_STOP.has(w));
const platformsIn = t => [["Android", /android/i], ["iPhone & iPad", /\bios\b|iphone|ipad/i], ["Windows", /windows/i], ["Mac", /\bmac(os)?\b/i], ["Linux", /linux/i]].filter(([, re]) => re.test(t)).map(([p]) => p);
// Every known alternative that suits the search: the product's own list, or the apps whose name or purpose has the words.
function altEntries(q) {
  const found = detectAlternatives(q);
  if (found?.match) return found.match.entry.alts.map(a => ({ a, instead: found.match.name }));
  const terms = altTerms(found?.product || q);
  const all = ALTERNATIVES.flatMap(e => e.alts.map(a => ({ a, instead: e.names[0], hay: `${a[0]} ${a[2]} ${e.names.join(" ")}`.toLowerCase() })));
  const seen = new Set();
  const list = terms.length ? all.map(x => ({ ...x, score: terms.filter(t => x.hay.includes(t)).length })).filter(x => x.score > 0).sort((a, b) => b.score - a.score) : all;
  return list.filter(x => !seen.has(x.a[0]) && seen.add(x.a[0])).slice(0, 30);
}
const altCard = ({ a: [name, url, desc, license], instead }) => ({ title: name, url, image: bigIcon(url), domain: host(url), via: "Unitex list",
  card: { kind: "app", name, developer: `Instead of ${instead}`, icon: bigIcon(url), price: "Free", free: true, openSource: true, license, summary: desc, platforms: platformsIn(desc), site: "Unitex list" } });
// The stores are asked about the alternatives themselves (GIMP, Krita…), or the words of the search.
const altStoreNames = q => { const f = detectAlternatives(q); return f?.match ? f.match.entry.alts.slice(0, 4).map(a => a[0]) : [appWords(q)]; };
// GitHub's repository search (any website may read it): the most-starred open-source projects for the words, or "X alternative".
const kfmt = n => n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k` : String(n);
async function githubApps(q) {
  const f = detectAlternatives(q);
  const what = f?.explicit ? `${f.product} alternative` : altTerms(q).join(" ");
  if (!what.trim()) return [];
  const d = await getJson(`https://api.github.com/search/repositories?q=${encodeURIComponent(what + " in:name,description,topics")}&sort=stars&order=desc&per_page=24`, 9000);
  return (d.items || []).filter(r => !r.archived && !r.fork && r.description).map(r => appCard({ name: r.name, url: r.html_url, icon: r.owner?.avatar_url, developer: r.owner?.login, reviews: `${kfmt(r.stargazers_count)} stars`,
    price: "Free", free: true, openSource: true, license: r.license?.spdx_id && r.license.spdx_id !== "NOASSERTION" ? r.license.spdx_id : undefined, category: r.language || undefined,
    summary: short(r.description, 200), platforms: platformsIn(`${r.description} ${(r.topics || []).join(" ")}`) }, "GitHub")).filter(Boolean);
}
APP_SOURCES.github = { name: "GitHub (open source)", async run(q) { const c = appChoices(); return c.license === "open" || saysOpenSource(q) ? githubApps(q) : []; } };
const ALT_SOURCES = {
  list: { name: "Unitex list", async run(q) { return altEntries(q).map(altCard); } },
  github: { name: "GitHub", run: githubApps },
  flathub: { name: "Flathub (Linux)", helper: true, async run(q) { const names = altStoreNames(q); return (await Promise.all(names.map(n => APP_SOURCES.flathub.run(n).catch(() => [])))).flat().filter(c => c.card.openSource || names.some(n => lc(c.card.name) === lc(n))); } },
  fdroid: { name: "F-Droid (Android)", helper: true, async run(q) { return (await Promise.all(altStoreNames(q).map(n => APP_SOURCES.fdroid.run(n).catch(() => [])))).flat(); } },
};
function altSourcesFor() {
  const out = {};
  for (const [id, s] of Object.entries(ALT_SOURCES)) out[(s.helper ? "helper_app_" : "app_") + id] = s.helper ? { ...s, enabled: () => !!helperVersion() } : s;
  return out;
}
