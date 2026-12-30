import { inferMergeContainer, muxTracks, SabrStream } from '@materialious/shared/download/browser';
import { sanitizeFilename } from '@materialious/shared';
import { BlobSource, StreamTarget } from 'mediabunny';
import type {
	AvailableFormats,
	DownloadResult,
	DownloadSelection
} from '#lib/api/youtubejs/download';
import { getVideoYTjs } from '#lib/api/youtubejs/video';

// Unitex: Materialious's website lets its server download videos (shared/src/download/download.ts). Here the browser
// does the same with the same parts: fetch both tracks, put them in one file, save it.

type Track = { stream: ReadableStream<Uint8Array>; mimeType?: string; size?: number };

async function session(videoId: string) {
	const { ytjs } = await getVideoYTjs(videoId);
	if (!ytjs) throw new Error("YouTube didn't offer this video for download");
	return ytjs;
}

export async function getDownloadFormatsBrowser(videoId: string): Promise<AvailableFormats> {
	const { video } = await session(videoId);
	const sabr = new SabrStream(video);
	return { title: sabr.getTitle(), formats: sabr.getFormats() };
}

export async function startBrowserDownload(
	videoId: string,
	selection: DownloadSelection,
	onProgress?: (progress: number) => void
): Promise<DownloadResult> {
	const { video, innertube, playbackPoToken, manifestOnly } = await session(videoId);
	const audioOnly = selection.type === 'audio';
	const tracks: Track[] = [];

	if (manifestOnly) {
		// Another app's streams: plain files, fetched in pieces by YouTube.js.
		const get = async (type: 'video' | 'audio'): Promise<Track> => {
			const options = {
				type,
				quality: type === 'video' ? (selection.quality ?? 'best') : 'best',
				format: selection.format ?? 'mp4',
				...(type === 'audio' && selection.itag ? { itag: selection.itag } : {})
			};
			const format = video.chooseFormat(options);
			return {
				stream: await video.download({ ...options, itag: format.itag }),
				mimeType: format.mime_type,
				size: format.content_length
			};
		};
		if (!audioOnly) tracks.push(await get('video'));
		tracks.push(await get('audio'));
	} else {
		const sabr = new SabrStream(video);
		const before = innertube.session.po_token;
		innertube.session.po_token = playbackPoToken;
		try {
			if (audioOnly) {
				const { stream, format } = await sabr.download(selection);
				tracks.push({ stream, mimeType: format.mimeType, size: format.contentLength });
			} else {
				const both = await sabr.downloadBoth(selection);
				tracks.push(
					{
						stream: both.videoStream,
						mimeType: both.videoFormat.mimeType,
						size: both.videoFormat.contentLength
					},
					{
						stream: both.audioStream,
						mimeType: both.audioFormat.mimeType,
						size: both.audioFormat.contentLength
					}
				);
			}
		} finally {
			innertube.session.po_token = before;
		}
	}

	const total = tracks.every((t) => t.size) ? tracks.reduce((n, t) => n + t.size!, 0) : 0;
	const share = audioOnly ? 100 : 90;
	let received = 0;
	const counted = (stream: ReadableStream<Uint8Array>) =>
		stream.pipeThrough(
			new TransformStream<Uint8Array, Uint8Array>({
				transform(chunk, controller) {
					received += chunk.byteLength;
					if (total) onProgress?.(Math.min(share, (received / total) * share));
					controller.enqueue(chunk);
				}
			})
		);
	const blobs = await Promise.all(tracks.map((t) => new Response(counted(t.stream)).blob()));
	if (blobs.some((b) => b.size === 0)) throw new Error('YouTube sent no video');

	let file = blobs[0];
	let container = tracks[0].mimeType?.match(/^[^/]+\/([^;]+)/)?.[1] ?? 'mp4';
	if (!audioOnly) {
		container = inferMergeContainer(tracks[0], tracks[1], selection.format);
		const seconds = video.basic_info.duration ?? 0;
		// Kept as Blobs, which the browser can put on disk, so a long video doesn't fill the memory.
		const parts: Blob[] = [];
		await muxTracks({
			video: new BlobSource(blobs[0]),
			audio: new BlobSource(blobs[1]),
			target: new StreamTarget(
				new WritableStream({ write: ({ data }) => void parts.push(new Blob([data as BlobPart])) })
			),
			container: container as 'mp4' | 'webm' | 'mkv',
			appendOnly: true,
			signal: new AbortController().signal,
			onProgress: (at) => seconds && onProgress?.(share + Math.min(10, (at / seconds) * 10))
		});
		file = new Blob(parts, { type: container === 'mp4' ? 'video/mp4' : 'video/webm' });
	}

	const url = URL.createObjectURL(file);
	const a = document.createElement('a');
	a.href = url;
	a.download = `${sanitizeFilename(video.basic_info.title ?? videoId)}.${audioOnly && container === 'mp4' ? 'm4a' : container}`;
	document.body.appendChild(a);
	a.click();
	a.remove();
	setTimeout(() => URL.revokeObjectURL(url), 60_000);
	onProgress?.(100);
	return {};
}
