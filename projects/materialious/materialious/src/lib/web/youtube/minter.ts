import { asset } from '$app/paths';

// Unitex: there's no server to ask (/api/poToken), so the server's own token code runs in a worker
// (projects/materialious/unitex/worker.js). Its requests go through this page's fetch, so through Unitex Helper.
let worker: Worker | undefined;
let seq = 0;
const waiting = new Map<number, { resolve: (token: string) => void; reject: (e: Error) => void }>();

function start(): Worker {
	const started = new Worker(asset('unitex-token.js'));
	started.onmessage = async ({ data }) => {
		if (data.type === 'fetch') {
			try {
				const resp = await fetch(data.url, data.init);
				started.postMessage({
					type: 'fetched',
					id: data.id,
					status: resp.status,
					body: await resp.text()
				});
			} catch (error) {
				started.postMessage({ type: 'fetched', id: data.id, error: String(error) });
			}
			return;
		}
		const request = waiting.get(data.id);
		waiting.delete(data.id);
		if (data.token) request?.resolve(data.token);
		else request?.reject(new Error(data.error || 'No playback token'));
	};
	started.onerror = (event) => {
		for (const { reject } of waiting.values()) reject(new Error(event.message || 'Worker failed'));
		waiting.clear();
		started.terminate();
		if (worker === started) worker = undefined;
	};
	return started;
}

export async function webPoTokenMinter(
	requestKey: string,
	contentBinding: string,
	forceRefresh = false
): Promise<string> {
	if ((window as { unitexNoToken?: boolean }).unitexNoToken)
		throw new Error('Unitex Helper needs its update');
	worker ??= start();
	const id = ++seq;
	return new Promise((resolve, reject) => {
		const timer = setTimeout(() => {
			waiting.delete(id);
			reject(new Error('Making the playback token took too long'));
		}, 30_000);
		waiting.set(id, {
			resolve: (token) => (clearTimeout(timer), resolve(token)),
			reject: (error) => (clearTimeout(timer), reject(error))
		});
		worker!.postMessage({ id, requestKey, contentBinding, forceRefresh });
	});
}
