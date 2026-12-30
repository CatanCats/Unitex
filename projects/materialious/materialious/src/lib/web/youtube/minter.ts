import {
	fetchInnerTubeChallenge,
	mintPoToken,
	withBotGuardLock
} from '@materialious/shared/poToken';

// Unitex: there's no server to ask (/api/poToken), so YouTube's puzzle for the playback token is solved right here in
// the page, as youtube.com does in its own: with the server's code (shared/src/poToken.ts), but in the real browser.
export function webPoTokenMinter(
	requestKey: string,
	contentBinding: string,
	forceRefresh = false
): Promise<string> {
	return withBotGuardLock(async () => {
		const { ytConfig, challengeResponse, interpreterJavascript } =
			await fetchInnerTubeChallenge(forceRefresh);
		const page = window as unknown as { yt?: { config_?: unknown } };
		const before = page.yt;
		// The puzzle reads the settings of the YouTube page it came with.
		page.yt = { ...before, config_: JSON.parse(ytConfig) };
		try {
			new Function(interpreterJavascript)();
			return await mintPoToken(requestKey, contentBinding, challengeResponse);
		} finally {
			page.yt = before;
		}
	});
}
