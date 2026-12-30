<script lang="ts">
	import { CHAT_FORM_RESIZE_MS } from '#lib/constants/index.ts';
	import { serverStore } from '#lib/stores/index.ts';

	interface Props {
		/** Transparent but still in place, e.g. behind the expanded chat form. */
		faded?: boolean;
		isEmpty: boolean;
	}

	let { faded = false, isEmpty = false }: Props = $props();
</script>

<!-- fades with the form's wrapper; behind the expanded form it fades out at once, and back in once the form settles -->
<div
	style:transition-delay="{faded ? 0 : CHAT_FORM_RESIZE_MS}ms"
	class={[
		'transition-opacity duration-300',
		faded && 'opacity-0',
		'pointer-events-none mb-4 hidden px-4 text-center text-balance select-none',
		isEmpty && 'md:mb-8 block!',
		isEmpty && !faded && 'pointer-events-auto',
		// out of the page flow, just above the form: inside the form
		// wrapper's top padding, so showing it never changes the wrapper's height
		isEmpty && 'absolute inset-x-0 mb-0 bottom-[calc(100%-var(--chat-form-padding-top))]'
	]}
>
	<div>
		<h1 class="mb-2 text-heading tracking-tight md:text-display">Hello there</h1>

		<p class="text-muted-foreground md:text-title md:font-normal">
			{serverStore.props?.modalities?.audio ? 'Record audio, type a message ' : 'Type a message'} or upload
			files to get started
		</p>
	</div>
</div>
