// Unitex: the part of merge.ts that needs no files, so the browser can use it too.
import {
	ALL_FORMATS,
	EncodedAudioPacketSource,
	EncodedPacketSink,
	EncodedVideoPacketSource,
	Input,
	MkvOutputFormat,
	Mp4OutputFormat,
	Output,
	WebMOutputFormat,
	type EncodedPacket,
	type OutputFormat,
	type Source,
	type Target
} from 'mediabunny';
import type { MergeContainer } from './types.js';

function getCodecs(mimeType?: string): string[] {
	if (!mimeType) return [];
	const codecsMatch = mimeType.match(/codecs="([^"]+)"/);
	return codecsMatch ? codecsMatch[1].split(',').map((codec) => codec.trim()) : [];
}

export function inferMergeContainer(
	videoFormat: { mimeType?: string },
	audioFormat: { mimeType?: string },
	preferredContainer?: string
): MergeContainer {
	const videoCodec = getCodecs(videoFormat.mimeType)[0] ?? '';
	const audioCodec = getCodecs(audioFormat.mimeType)[0] ?? '';

	const fitsMp4 = videoCodec.startsWith('avc') && audioCodec.startsWith('mp4a');

	const webmVideo =
		videoCodec.startsWith('vp9') ||
		videoCodec.startsWith('vp09') ||
		videoCodec.startsWith('vp8') ||
		videoCodec.startsWith('av01');
	const webmAudio = audioCodec.startsWith('opus') || audioCodec.startsWith('vorbis');

	// Only honour the requested container when both tracks genuinely fit it;
	// muxing anything else produces broken files (e.g. green screens).
	if (preferredContainer === 'mp4' && fitsMp4) return 'mp4';
	if (preferredContainer === 'webm' && webmVideo && webmAudio) return 'webm';
	if (preferredContainer === 'mkv') return 'mkv';

	if (fitsMp4) return 'mp4';
	if (webmVideo && webmAudio) return 'webm';
	return 'mkv';
}

function createOutputFormat(container: MergeContainer, appendOnly?: boolean): OutputFormat {
	switch (container) {
		case 'mp4':
			// Same streamable layout ffmpeg produced with frag_keyframe+empty_moov.
			return new Mp4OutputFormat({ fastStart: 'fragmented' });
		case 'webm':
			return new WebMOutputFormat({ appendOnly });
		case 'mkv':
			return new MkvOutputFormat({ appendOnly });
	}
}

export function abortError(): Error {
	return new Error('Download aborted');
}

/**
 * Copies the encoded packets of both tracks into one container without
 * re-encoding (like `ffmpeg -c copy`). Packets are fed in timestamp order so
 * the muxer never has to buffer one track while waiting for the other.
 */
export async function muxTracks(options: {
	video: Source;
	audio: Source;
	target: Target;
	container: MergeContainer;
	/** Unitex: the target only takes data in order. */
	appendOnly?: boolean;
	onProgress?: (seconds: number) => void;
	signal: AbortSignal;
}): Promise<void> {
	const videoInput = new Input({
		source: options.video,
		formats: ALL_FORMATS
	});
	const audioInput = new Input({
		source: options.audio,
		formats: ALL_FORMATS
	});
	const output = new Output({
		format: createOutputFormat(options.container, options.appendOnly),
		target: options.target
	});

	try {
		const videoTrack = await videoInput.getPrimaryVideoTrack();
		const audioTrack = await audioInput.getPrimaryAudioTrack();
		if (!videoTrack?.codec) throw new Error('Downloaded video track is missing or unsupported');
		if (!audioTrack?.codec) throw new Error('Downloaded audio track is missing or unsupported');

		const videoSource = new EncodedVideoPacketSource(videoTrack.codec);
		const audioSource = new EncodedAudioPacketSource(audioTrack.codec);
		output.addVideoTrack(videoSource, { rotation: await videoTrack.getRotation() });
		output.addAudioTrack(audioSource, { languageCode: await audioTrack.getLanguageCode() });
		await output.start();

		const videoConfig = await videoTrack.getDecoderConfig();
		const audioConfig = await audioTrack.getDecoderConfig();
		if (!videoConfig || !audioConfig) throw new Error('Downloaded track has no decoder config');

		const videoPackets = new EncodedPacketSink(videoTrack).packets();
		const audioPackets = new EncodedPacketSink(audioTrack).packets();
		let video = await videoPackets.next();
		let audio = await audioPackets.next();
		let firstVideo = true;
		let firstAudio = true;

		while (!video.done || !audio.done) {
			if (options.signal.aborted) throw abortError();
			let packet: EncodedPacket;
			if (!video.done && (audio.done || video.value.timestamp <= audio.value.timestamp)) {
				packet = video.value;
				await videoSource.add(packet, firstVideo ? { decoderConfig: videoConfig } : undefined);
				firstVideo = false;
				video = await videoPackets.next();
			} else {
				packet = (audio as IteratorYieldResult<EncodedPacket>).value;
				await audioSource.add(packet, firstAudio ? { decoderConfig: audioConfig } : undefined);
				firstAudio = false;
				audio = await audioPackets.next();
			}
			options.onProgress?.(packet.timestamp);
		}

		videoSource.close();
		audioSource.close();
		await output.finalize();
	} catch (err) {
		if (output.state === 'started' || output.state === 'pending') await output.cancel();
		throw err;
	} finally {
		videoInput.dispose();
		audioInput.dispose();
	}
}
