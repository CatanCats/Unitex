import shaka from 'shaka-player/dist/shaka-player.ui';

// Unitex: streams from YouTube.js's fallback clients (manifestOnly) are fetched by Shaka through the page's fetch,
// which reaches googlevideo.com the same way the SABR adapter's requests do (window.fetch is fetchProxy's, and in
// Unitex that goes through Unitex Helper). Registered like ShakaPlayerAdapter registers its schemes.
function parse(
	uri: string,
	request: shaka.extern.Request,
	requestType: shaka.net.NetworkingEngine.RequestType,
	_progressUpdated: shaka.extern.ProgressUpdated,
	headersReceived: shaka.extern.HeadersReceived
): shaka.extern.IAbortableOperation<shaka.extern.Response> {
	const controller = new AbortController();
	const pending = (async (): Promise<shaka.extern.Response> => {
		const response = await window.fetch(uri, {
			method: request.method,
			headers: request.headers as Record<string, string>,
			body: (request.body as BodyInit | null) || undefined,
			signal: controller.signal
		});
		const headers: Record<string, string> = {};
		response.headers.forEach((value, key) => (headers[key.toLowerCase()] = value));
		headersReceived(headers);
		const data = await response.arrayBuffer();
		if (response.status < 200 || response.status > 299) {
			throw new shaka.util.Error(
				shaka.util.Error.Severity.RECOVERABLE,
				shaka.util.Error.Category.NETWORK,
				shaka.util.Error.Code.BAD_HTTP_STATUS,
				uri,
				response.status,
				'',
				headers,
				requestType
			);
		}
		return { uri: response.url || uri, originalUri: uri, data, status: response.status, headers, fromCache: false, originalRequest: request };
	})();
	return new shaka.util.AbortableOperation(pending, () => {
		controller.abort();
		return Promise.resolve();
	});
}

export function useManifestFetch(): void {
	for (const scheme of ['http', 'https']) {
		shaka.net.NetworkingEngine.registerScheme(
			scheme,
			parse,
			shaka.net.NetworkingEngine.PluginPriority.PREFERRED
		);
	}
}
