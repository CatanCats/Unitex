// Bundles worker.js into materialious/static/unitex-token.js. Run by scripts/build-projects.sh.
import esbuild from 'esbuild';
import { nodeModulesPolyfillPlugin } from 'esbuild-plugins-node-modules-polyfill';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
// The blank page loads nothing, so jsdom's networking and file parts are never used.
const UNUSED = /^(undici(\/.*)?|canvas|(node:)?(worker_threads|sqlite|child_process|net|tls|http|https|http2|dns|fs\/promises|zlib|vm))$/;
const unused = {
	name: 'unused',
	setup(build) {
		build.onResolve({ filter: UNUSED }, (a) => ({ path: a.path, namespace: 'unused' }));
		build.onLoad({ filter: /.*/, namespace: 'unused' }, () => ({
			contents: 'function C() { if (!new.target) return "" } C.prototype.compose = function () { return this }; module.exports = new Proxy(C, { get: (t, k) => k === "__esModule" ? false : k === "prototype" ? t.prototype : C });'
		}));
		// The one file jsdom reads: its default style sheet.
		const sheet = here + '../materialious/node_modules/jsdom/lib/jsdom/browser/default-stylesheet.css';
		build.onResolve({ filter: /^(node:)?fs$/ }, (a) => ({ path: a.path, namespace: 'sheet' }));
		build.onLoad({ filter: /.*/, namespace: 'sheet' }, () => ({
			contents: `module.exports = { readFileSync: () => ${JSON.stringify(readFileSync(sheet, 'utf8'))}, existsSync: () => false };`
		}));
		build.onResolve({ filter: /^(node:)?crypto$/ }, (a) => ({ path: a.path, namespace: 'crypto' }));
		build.onLoad({ filter: /.*/, namespace: 'crypto' }, () => ({
			contents: 'const c = globalThis.crypto; module.exports = { webcrypto: c, randomUUID: () => c.randomUUID(), getRandomValues: (a) => c.getRandomValues(a), randomFillSync: (a) => c.getRandomValues(a) };'
		}));
	}
};
await esbuild.build({
	entryPoints: [here + 'worker.js'],
	outfile: here + '../materialious/static/unitex-token.js',
	nodePaths: [here + '../materialious/node_modules'],
	bundle: true,
	minify: true,
	format: 'iife',
	platform: 'browser',
	define: { 'process.env.NODE_ENV': '"production"', __dirname: '"/"', __filename: '"/x.js"', 'require.resolve': 'String' },
	logLevel: 'error',
	plugins: [unused, nodeModulesPolyfillPlugin({ globals: { Buffer: true, process: true }, fallback: 'empty' })]
});
