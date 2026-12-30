// jsdom looks these up as it loads; pages without cross-origin isolation have no SharedArrayBuffer.
globalThis.SharedArrayBuffer ??= class SharedArrayBuffer {
	get byteLength() {
		throw new TypeError('not a SharedArrayBuffer');
	}
	get growable() {
		throw new TypeError('not a SharedArrayBuffer');
	}
};
