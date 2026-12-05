// Unitex: Daffodil's in-memory product backend, filled with Unitex's product finder results
// (Amazon, eBay, Google Shopping, Bing Shopping and your country's stores) instead of made-up products.
// Unitex runs the search and leaves the results in sessionStorage["unitex.shop.results"] before opening the shop.
import { Injectable } from '@angular/core';

import {
  DaffProduct,
  DaffProductTypeEnum,
} from '@daffodil/product';
import { DaffInMemoryBackendProductService } from '@daffodil/product/driver/in-memory';

interface UnitexItem {
  title: string;
  url: string;
  image?: string;
  price?: string;
  site?: string;
  rating?: number;
  reviews?: string;
  condition?: string;
}

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const idOf = (url: string) => { let h = 0; for (let i = 0; i < url.length; i++) {h = (h * 31 + url.charCodeAt(i)) | 0;} return 'u' + (h >>> 0).toString(36); };

export function unitexProduct(it: UnitexItem): DaffProduct {
  const id = idOf(it.url);
  const price = it.price ? Number(it.price.replace(/[^\d.]/g, '')) || undefined : undefined;
  const image = { id: id + '-img', url: it.image || '', label: it.title };
  const facts = [it.rating ? `★ ${it.rating}${it.reviews ? ` (${esc(it.reviews)})` : ''}` : '', it.condition ? esc(it.condition) : ''].filter(Boolean).join(' · ');
  return {
    type: DaffProductTypeEnum.Simple,
    id,
    url: `/${id}.html`,
    canonicalUrl: it.url,
    name: it.title,
    brand: it.site || '',
    price,
    in_stock: true,
    discount: { amount: 0, percent: 0 },
    thumbnail: image,
    images: [image],
    description: `<p>${facts}</p><p><a href="${esc(it.url)}" target="_blank" rel="noopener">View it at ${esc(it.site || 'the store')} ↗</a></p>`,
    short_description: it.site || '',
  } as DaffProduct;
}

@Injectable({ providedIn: 'root' })
export class UnitexInMemoryBackendProductService extends DaffInMemoryBackendProductService {
  constructor() {
    super();
    let items: UnitexItem[] = [];
    try { items = JSON.parse(sessionStorage.getItem('unitex.shop.results') || '[]'); } catch {}
    this._products = items.filter(i => i?.url && i?.title).map(unitexProduct);
  }
}
