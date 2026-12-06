// Unitex: Vendure's Shop API (the storefront's own schema.graphql), answered in the browser.
// Products come from what the Unitex area that opened the shop (Shopping, Books) found and left in
// sessionStorage["unitex.shop.results"]: after a search they're grouped by store; on the home page by shelf
// ("Popular in headphones", "Keep shopping for …"), and sessionStorage["unitex.shop.cats"] adds the area's
// categories (each opens that search in Unitex). Filters are Store and Condition. The cart is kept in
// localStorage. Buying (or reading) happens at each site.
import { buildSchema, GraphQLObjectType } from 'graphql';

import { SHOP_API_SDL } from './schema.generated';

type Item = { title: string; url: string; image?: string; price?: string; site?: string; rating?: number | string; reviews?: number | string; condition?: string;
    group?: string; details?: string[]; cta?: string; placeholder?: string };
type Cat = { name: string; q: string; emoji?: string };

const hash = (s: string) => { let h = 5381; for (let i = 0; i < s.length; i++) h = (h * 33 + s.charCodeAt(i)) >>> 0; return h.toString(36); };
const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'store';
const esc = (s: string) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const cents = (p?: string) => { const m = String(p || '').replace(/,/g, '').match(/\d+(\.\d+)?/); return m ? Math.round(parseFloat(m[0]) * 100) : 0; };

function items(): Item[] {
    try { return JSON.parse(sessionStorage.getItem('unitex.shop.results') || '[]'); } catch { return []; }
}
// The storefront adds "?preset=…&format=webp" to image addresses; after "#" that's ignored by the store's server.
const cats = (): Cat[] => { try { return JSON.parse(sessionStorage.getItem('unitex.shop.cats') || '[]'); } catch { return []; } };
const emojiImage = (e = '🔎') => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><rect width="300" height="300" fill="#eef0f6"/><text x="150" y="190" font-size="140" text-anchor="middle">${e}</text></svg>`);
const asset = (id: string, image?: string, name = '') => image ? { __typename: 'Asset', id: 'a' + id, name, width: 800, height: 800, preview: image + '#', focalPoint: null } : null;

const ROOT = { id: 'root', name: '__root_collection__', slug: '__root_collection__' };
const groupOf = (it: Item) => it.group || it.site || 'Store';
function collections() {
    const seen = new Map<string, any>();
    for (const it of items()) {
        const g = groupOf(it);
        if (!seen.has(g)) seen.set(g, { __typename: 'Collection', id: 'c' + hash(g), name: g, slug: slugify(g), description: it.group ? '' : `Found at ${esc(g)}`, parent: ROOT, featuredAsset: asset('c' + hash(g), it.image, g), children: [] });
    }
    for (const c of seen.values()) c.breadcrumbs = [ROOT, { id: c.id, name: c.name, slug: c.slug }];
    // The area's categories, in one "Categories" menu (each opens that search in Unitex, see bridge.js).
    const list = cats();
    if (list.length) {
        const top: any = { __typename: 'Collection', id: 'cats', name: 'Categories', slug: 'categories', description: '', parent: ROOT, featuredAsset: asset('cats', emojiImage('🗂️'), 'Categories'), children: [] as any[] };
        top.breadcrumbs = [ROOT, { id: top.id, name: top.name, slug: top.slug }];
        const link = { id: top.id, name: top.name, slug: top.slug };
        for (const c of list) {
            const slug = 'find-' + slugify(c.name);
            const col = { __typename: 'Collection', id: 'k' + hash(c.name), name: c.name, slug, description: '', parent: link, featuredAsset: asset('k' + hash(c.name), emojiImage(c.emoji), c.name), children: [], breadcrumbs: [ROOT, link, { id: 'k' + hash(c.name), name: c.name, slug }] };
            top.children.push(col); seen.set(slug, col);
        }
        seen.set('categories', top);
    }
    return [...seen.values()];
}
function product(it: Item) {
    const id = 'u' + hash(it.url);
    const price = cents(it.price);
    const site = it.site || 'Store';
    const facts = [...(it.details || []).map(esc), it.rating ? `Rated ${esc(String(it.rating))}${it.reviews ? ` (${esc(String(it.reviews))} reviews)` : ''}` : '', it.condition ? esc(it.condition) : '', it.price ? `Price at ${esc(site)}: ${esc(it.price)}` : ''].filter(Boolean);
    const description = `${facts.map(f => `<p>${f}</p>`).join('')}<p><a href="${esc(it.url)}" target="_blank" rel="noopener">${esc(it.cta || 'View it at')} ${esc(site)} ↗</a></p>`;
    const a = asset(id, it.image || emojiImage(it.placeholder || '🛍️'), it.title);
    const group = groupOf(it);
    const col = collections().find(c => c.name === group);
    return {
        __typename: 'Product', id, slug: id, name: it.title, description, site, group, price, url: it.url,
        featuredAsset: a, assets: a ? [a] : [], collections: col ? [col] : [],
        facetValueIds: ['s' + hash(site), ...(it.condition ? ['k' + hash(it.condition)] : [])],
        variants: [{ __typename: 'ProductVariant', id: 'v' + id, name: it.title, sku: site, options: [], price, priceWithTax: price }],
    };
}
const products = () => { const seen = new Set<string>(); return items().filter(it => it && it.url && it.title && !seen.has(it.url) && seen.add(it.url)).map(product); };
const findVariant = (variantId: string) => products().find(p => p.variants[0].id === variantId);

// The cart.
type Line = { id: string; variantId: string; name: string; image?: string; unit: number; quantity: number };
const loadLines = (): Line[] => { try { return JSON.parse(localStorage.getItem('unitex.shop.cart') || '[]'); } catch { return []; } };
const saveLines = (l: Line[]) => localStorage.setItem('unitex.shop.cart', JSON.stringify(l));
function order(lines = loadLines()) {
    const total = lines.reduce((s, l) => s + l.unit * l.quantity, 0);
    return {
        __typename: 'Order', id: 'cart', code: 'UNITEX', state: 'AddingItems', active: true, updatedAt: new Date().toISOString(), orderPlacedAt: null,
        lines: lines.map(l => ({
            __typename: 'OrderLine', id: l.id, featuredAsset: asset(l.id, l.image, l.name), unitPrice: l.unit, unitPriceWithTax: l.unit, quantity: l.quantity,
            linePriceWithTax: l.unit * l.quantity, discountedLinePriceWithTax: l.unit * l.quantity, productVariant: { id: l.variantId, name: l.name }, discounts: [],
        })),
        totalQuantity: lines.reduce((s, l) => s + l.quantity, 0), subTotal: total, subTotalWithTax: total, total, totalWithTax: total,
        shipping: 0, shippingWithTax: 0, shippingLines: [], discounts: [], currencyCode: 'AUD',
    };
}

const Query: Record<string, (args: any) => any> = {
    activeChannel: () => ({ id: '1', code: 'unitex', token: 'unitex', currencyCode: 'AUD', defaultLanguageCode: 'en', pricesIncludeTax: true }),
    activeCustomer: () => null,
    activeOrder: () => loadLines().length ? order() : null,
    availableCountries: () => [{ id: 'au', code: 'AU', name: 'Australia', enabled: true }],
    collections: () => { const c = collections(); return { items: c, totalItems: c.length }; },
    collection: ({ id, slug }) => collections().find(c => (id && c.id === id) || (slug && c.slug === slug)) || null,
    product: ({ id, slug }) => products().find(p => (id && p.id === id) || (slug && p.slug === slug)) || null,
    search: ({ input }) => {
        let list = products();
        const col = input.collectionId || input.collectionSlug ? collections().find(c => c.id === input.collectionId || c.slug === input.collectionSlug) : null;
        if (col) list = list.filter(p => p.group === col.name);
        const facetValues = new Map<string, any>();
        for (const it of items()) {
            if (col && groupOf(it) !== col.name) continue;
            for (const [prefix, facet, name] of [['s', 'Store', it.site || 'Store'], ['k', 'Condition', it.condition]] as const) {
                if (!name) continue;
                const id = prefix + hash(name);
                const fv = facetValues.get(id) || { count: 0, facetValue: { id, name, facet: { id: 'f' + prefix, name: facet } } };
                fv.count++; facetValues.set(id, fv);
            }
        }
        for (const f of input.facetValueFilters || []) {
            const any = f.and ? [f.and] : f.or || [];
            if (any.length) list = list.filter(p => any.some((id: string) => p.facetValueIds.includes(id)));
        }
        const sort = input.sort || {};
        if (sort.price) list.sort((a, b) => (a.price - b.price) * (sort.price === 'DESC' ? -1 : 1));
        if (sort.name) list.sort((a, b) => a.name.localeCompare(b.name) * (sort.name === 'DESC' ? -1 : 1));
        const skip = input.skip || 0, take = input.take || 24;
        return {
            totalItems: list.length,
            facetValues: [...facetValues.values()],
            collections: [],
            items: list.slice(skip, skip + take).map(p => ({
                productId: p.id, productName: p.name, slug: p.slug, description: p.description, sku: p.site,
                productVariantId: p.variants[0].id, productVariantName: p.name, currencyCode: 'AUD', score: 1,
                facetIds: [], facetValueIds: p.facetValueIds, collectionIds: [],
                price: { __typename: 'PriceRange', min: p.price, max: p.price },
                priceWithTax: { __typename: 'PriceRange', min: p.price, max: p.price },
                productAsset: p.featuredAsset && { id: p.featuredAsset.id, preview: p.featuredAsset.preview, focalPoint: null },
                productVariantAsset: null,
            })),
        };
    },
};
const Mutation: Record<string, (args: any) => any> = {
    addItemToOrder: ({ productVariantId, quantity }) => {
        const p = findVariant(productVariantId);
        const lines = loadLines();
        const line = lines.find(l => l.variantId === productVariantId);
        if (line) line.quantity += quantity;
        else if (p) lines.push({ id: 'l' + hash(productVariantId), variantId: productVariantId, name: p.name, image: p.featuredAsset?.preview.replace(/#$/, ''), unit: p.price, quantity });
        else return { __typename: 'OrderModificationError', errorCode: 'ORDER_MODIFICATION_ERROR', message: 'That product is no longer in the results.' };
        saveLines(lines);
        return order(lines);
    },
    adjustOrderLine: ({ orderLineId, quantity }) => {
        let lines = loadLines();
        const line = lines.find(l => l.id === orderLineId);
        if (line) line.quantity = quantity;
        lines = lines.filter(l => l.quantity > 0);
        saveLines(lines);
        return order(lines);
    },
    removeOrderLine: ({ orderLineId }) => { const lines = loadLines().filter(l => l.id !== orderLineId); saveLines(lines); return order(lines); },
    removeAllOrderLines: () => { saveLines([]); return order([]); },
};

export const shopSchema = buildSchema(SHOP_API_SDL);
for (const [typeName, resolvers] of [['Query', Query], ['Mutation', Mutation]] as const) {
    const fields = (shopSchema.getType(typeName) as GraphQLObjectType).getFields();
    for (const [name, fn] of Object.entries(resolvers)) if (fields[name]) fields[name].resolve = (_src, args) => fn(args);
}
