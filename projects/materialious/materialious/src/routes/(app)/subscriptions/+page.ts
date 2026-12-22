import { getFeed } from '#lib/api/index';
import type { PlaylistPageVideo, Video, VideoBase } from '#lib/api/model';
import { localDb } from '#lib/dexie';
import { authProtected } from '#lib/auth';
import { feedCacheStore, feedLoadingStore } from '#lib/store';
import { resolve } from '$app/paths';
import { getSubscriptions } from '#lib/api/index';
import { isYTBackend } from '#lib/backend';
import { error, redirect } from '@sveltejs/kit';
import { get } from 'svelte/store';

type supportedVideos = (VideoBase | Video | PlaylistPageVideo)[];

export async function _sortVideosByFavourites(videos: supportedVideos): Promise<supportedVideos> {
	if (!window.indexedDB) return videos;

	const favouritedChannels = (await localDb.favouriteChannels.toArray()).map(
		(channel) => channel.channelId
	);

	if (favouritedChannels.length === 0) {
		return videos;
	}

	const regularVideos: supportedVideos = [];
	const favouriteVideos: supportedVideos = [];

	videos.forEach((video) => {
		if (favouritedChannels.includes(video.authorId)) {
			video.promotedBy = 'favourited';
			favouriteVideos.push(video);
		} else {
			regularVideos.push(video);
		}
	});

	return [...favouriteVideos, ...regularVideos];
}

export async function load() {
	authProtected();

	// Unitex: this is the home page with YouTube as the source. With no subscriptions it would be empty, so it
	// shows videos instead: the last video search made in Unitex, else trending ones.
	if (isYTBackend() && (await getSubscriptions()).length === 0) {
		let recent = '';
		try {
			recent = JSON.parse(localStorage.getItem('unitex.area.videos') ?? '[]')[0] ?? '';
		} catch {
			// No earlier searches.
		}
		redirect(
			302,
			resolve('/(app)/search/[searchQuery]', {
				searchQuery: encodeURIComponent(recent || 'trending')
			})
		);
	}

	feedLoadingStore.set(true);

	try {
		const feed = await getFeed(100, 1);
		const videos = await _sortVideosByFavourites([...feed.notifications, ...feed.videos]);
		feedCacheStore.set({ ...get(feedCacheStore), subscription: videos });
	} catch (e) {
		error(500, e instanceof Error ? e.message : String(e));
	} finally {
		feedLoadingStore.set(false);
	}
}
