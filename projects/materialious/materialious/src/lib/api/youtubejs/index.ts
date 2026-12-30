import { getPublicEnv } from '#lib/env';
import { normalizeContentRegion } from '#lib/regions';
import { interfaceRegionStore } from '#lib/store';
import { get } from 'svelte/store';
import Innertube, { UniversalCache } from 'youtubei.js';

let innertube: Innertube | undefined;

export async function getInnertube(): Promise<Innertube> {
	if (innertube) return innertube;

	innertube = await Innertube.create({
		fetch: fetch,
		cache: new UniversalCache(true),
		location: normalizeContentRegion(get(interfaceRegionStore)) ?? 'US',
		user_agent: navigator.userAgent, // Unitex: the browser's own, as on every request and in the token
		player_id: getPublicEnv('PLAYER_ID')
	});

	return innertube;
}
