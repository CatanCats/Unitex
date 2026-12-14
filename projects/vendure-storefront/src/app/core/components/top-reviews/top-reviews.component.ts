import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';

interface Review {
    id: number;
    title: string;
    rating: number;
    content: string;
    author: string;
    date: string;
    datetime: string;
}

@Component({
    selector: 'vsf-top-reviews',
    templateUrl: './top-reviews.component.html',
    styleUrls: ['./top-reviews.component.scss'],
    changeDetection: ChangeDetectionStrategy.OnPush
})
// Unitex: the product's real reviews, read from its page at the store (Unitex's unitexReviews, through the helper)
// when its page is opened, in place of the example reviews this storefront came with.
export class TopReviewsComponent implements OnInit {
    reviews: Review[] = [];
    rating: number | null = null;
    count: number | null = null;
    site = 'the store';
    url = '';
    state: 'none' | 'loading' | 'done' | 'empty' | 'nohelper' = 'none';

    constructor(private route: ActivatedRoute, private cd: ChangeDetectorRef) {}

    ngOnInit() {
        this.route.paramMap.subscribe(p => this.load(p.get('slug') || ''));
    }

    private load(slug: string) {
        const hash = (s: string) => { let h = 5381; for (let i = 0; i < s.length; i++) h = (h * 33 + s.charCodeAt(i)) >>> 0; return h.toString(36); };
        let items: any[] = [];
        try { items = JSON.parse(sessionStorage.getItem('unitex.shop.results') || '[]'); } catch {}
        const it = items.find(x => x?.url && 'u' + hash(x.url) === slug);
        const parent = window.parent as any;
        this.reviews = []; this.rating = null; this.count = null;
        if (!it || !parent?.unitexReviews) { this.state = 'none'; this.cd.markForCheck(); return; }
        this.site = it.site || 'the store'; this.url = it.url; this.state = 'loading'; this.cd.markForCheck();
        parent.unitexReviews(it.url).then((r: any) => {
            if (this.url !== it.url) return;
            if (!r) { this.state = parent.helperVersion?.() ? 'empty' : 'nohelper'; this.cd.markForCheck(); return; }
            const esc = (t: string) => String(t ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
            this.rating = r.rating; this.count = r.count; if (r.from) this.url = r.from;
            this.reviews = (r.reviews || []).map((v: any, n: number) => ({
                id: n, title: v.title || '', rating: Math.round(v.stars || 0), author: v.author || '', date: v.date || '', datetime: '',
                content: `<p>${esc(v.body.length > 900 ? v.body.slice(0, 900) + '…' : v.body)}</p>`,
            }));
            this.state = this.reviews.length || this.rating != null ? 'done' : 'empty';
            this.cd.markForCheck();
        }, () => { this.state = 'empty'; this.cd.markForCheck(); });
    }
}
