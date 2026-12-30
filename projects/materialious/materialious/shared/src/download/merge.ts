import { createReadStream, createWriteStream } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream as NodeReadableStream } from 'node:stream/web';
import { FilePathSource, FilePathTarget } from 'mediabunny';
import { abortError, muxTracks } from './mux.js';
import type { MergeContainer } from './types.js';

export { inferMergeContainer } from './mux.js';

export type MergeStreamsOptions = {
	videoStream: ReadableStream<Uint8Array>;
	audioStream: ReadableStream<Uint8Array>;
	container: MergeContainer;
	durationMs?: number;
	totalBytes?: number;
	onProgress?: (progress: number) => void;
	abortSignal?: AbortSignal;
	/** Writable directory for working files; defaults to the OS temp dir. */
	tempDir?: string;
};

export type MergedStream = {
	stream: ReadableStream<Uint8Array>;
	close: () => Promise<void>;
};

export async function mergeStreams(options: MergeStreamsOptions): Promise<MergedStream> {
	const { videoStream, audioStream, container, durationMs, totalBytes, onProgress, abortSignal } =
		options;
	const tmpDir = await mkdtemp(join(options.tempDir ?? tmpdir(), 'materialious-'));
	const videoPath = join(tmpDir, 'video');
	const audioPath = join(tmpDir, 'audio');
	const outputPath = join(tmpDir, `output.${container}`);
	const abort = new AbortController();
	let downloads: Promise<unknown>[] = [];
	let output: Readable | undefined;
	let cleanupPromise: Promise<void> | undefined;
	const onAbort = () => void cleanup();

	function cleanup(): Promise<void> {
		cleanupPromise ??= (async () => {
			abortSignal?.removeEventListener('abort', onAbort);
			abort.abort();
			output?.destroy();
			await Promise.allSettled(downloads);
			await rm(tmpDir, { recursive: true, force: true });
		})();
		return cleanupPromise;
	}

	let downloadedBytes = 0;
	const makeCounter = () =>
		new Transform({
			transform(chunk: Buffer, _encoding, callback) {
				downloadedBytes += chunk.length;
				if (onProgress && totalBytes) onProgress(Math.min(90, (downloadedBytes / totalBytes) * 90));
				callback(null, chunk);
			}
		});

	abortSignal?.addEventListener('abort', onAbort, { once: true });
	try {
		if (abortSignal?.aborted) throw abortError();
		downloads = [
			pipeline(
				Readable.fromWeb(videoStream as unknown as NodeReadableStream),
				makeCounter(),
				createWriteStream(videoPath),
				{ signal: abort.signal }
			),
			pipeline(
				Readable.fromWeb(audioStream as unknown as NodeReadableStream),
				makeCounter(),
				createWriteStream(audioPath),
				{ signal: abort.signal }
			)
		];
		await Promise.all(downloads);
		if (abort.signal.aborted) throw abortError();

		let lastProgress = totalBytes ? 90 : 0;
		await muxTracks({
			video: new FilePathSource(videoPath),
			audio: new FilePathSource(audioPath),
			target: new FilePathTarget(outputPath),
			container,
			signal: abort.signal,
			onProgress: (seconds) => {
				if (!onProgress || !durationMs) return;
				const percent = Math.max(0, Math.min(100, ((seconds * 1000) / durationMs) * 100));
				const value = totalBytes ? 90 + percent * 0.1 : percent;
				if (value > lastProgress) {
					lastProgress = value;
					onProgress(value);
				}
			}
		});
		onProgress?.(100);

		output = createReadStream(outputPath);
		// Temp files go as soon as the merged file has been fully read.
		output.once('close', () => void cleanup());
	} catch (err) {
		await cleanup();
		throw abort.signal.aborted && abortSignal?.aborted ? abortError() : err;
	}

	return {
		stream: Readable.toWeb(output) as unknown as ReadableStream<Uint8Array>,
		close: cleanup
	};
}
