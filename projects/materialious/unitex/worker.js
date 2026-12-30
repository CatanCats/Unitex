// Unitex: makes YouTube's playback token in the browser. Materialious's website asks its own server for it
// (/api/poToken, shared/src/jsdom.ts); Unitex has no server, so the same code (shared/src/browserRuntime.ts, in a blank
// jsdom page) runs in this worker instead. Its requests go through the page that started it, so through Unitex Helper.
import './shims.js';
import { JSDOM } from 'jsdom';
import { USER_AGENT } from 'bgutils-js/utils';
import { mintPoTokenInDom } from '../materialious/shared/dist/browserRuntime.js';

const YOUTUBE_URL = 'https://www.youtube.com/';
let seq = 0;
const waiting = new Map();
const fetchFn = (input, init = {}) =>
	new Promise((resolve, reject) => {
		const id = ++seq;
		waiting.set(id, { resolve, reject });
		postMessage({ type: 'fetch', id, url: String(input), init: { method: init.method, headers: init.headers, body: init.body } });
	});

onmessage = async ({ data }) => {
	if (data.type === 'fetched') {
		const w = waiting.get(data.id);
		waiting.delete(data.id);
		if (data.error) w?.reject(new Error(data.error));
		else w?.resolve(new Response(data.body, { status: data.status }));
		return;
	}
	try {
		const token = await mintPoTokenInDom({
			createDom: () =>
				new JSDOM('<!DOCTYPE html><html lang="en"><head><title>YouTube</title></head><body></body></html>', {
					url: YOUTUBE_URL,
					referrer: YOUTUBE_URL,
					resources: { userAgent: USER_AGENT }
				}),
			userAgent: USER_AGENT,
			runtime: 'worker',
			requestKey: data.requestKey,
			contentBinding: data.contentBinding,
			forceRefresh: data.forceRefresh,
			fetchFn
		});
		postMessage({ type: 'token', id: data.id, token });
	} catch (error) {
		postMessage({ type: 'token', id: data.id, error: error?.message ?? String(error) });
	}
};
