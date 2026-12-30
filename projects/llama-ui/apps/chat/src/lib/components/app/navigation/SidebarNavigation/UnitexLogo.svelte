<script lang="ts">
	// Unitex's own logo, in place of llama.cpp's
	let { class: className = '' }: { class?: string } = $props();
</script>

<span
	style:background="linear-gradient(135deg, var(--action-primary), var(--unitex-accent-2, var(--action-primary)))"
	class="grid place-items-center rounded-[9px] text-base font-bold text-white {className}"
	aria-hidden="true">U</span
>
