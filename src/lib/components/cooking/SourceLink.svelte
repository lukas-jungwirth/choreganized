<!--
	Where a recipe came from online, as one quiet link on its meta line:
	"Original on chefkoch.de ↗" (→ SPEC §4.5, DECISIONS #353). The recipe view
	and the import's review both show it. Metadata, not an action: the meta
	line's own size and colour, underlined so it reads as a link. It opens in a
	new tab, so the recipe stays where it was. Nothing at all for a link that is
	not http(s) (→ `sourceHost`).
-->
<script lang="ts">
	import { messages } from '$lib/i18n';
	import { readSourceUrl, sourceHost } from '$lib/utils/recipes';
	import ArrowUpRight from '@lucide/svelte/icons/arrow-up-right';

	let { url }: { url: string | null | undefined } = $props();

	const m = messages();
	const href = $derived(readSourceUrl(url));
	const host = $derived(sourceHost(href));
</script>

{#if href && host}
	<a
		class="source"
		{href}
		target="_blank"
		rel="noopener noreferrer"
		aria-label={m.cooking.recipe.sourceLabel(host)}
	>
		{m.cooking.recipe.source(host)}<ArrowUpRight size={14} strokeWidth={2.2} aria-hidden="true" />
	</a>
{/if}

<style>
	.source {
		display: inline-flex;
		align-items: center;
		gap: 2px;
		min-width: 0;
		color: inherit;
		text-decoration: underline;
		text-decoration-color: var(--text-5);
		text-underline-offset: 3px;
		overflow-wrap: anywhere;
	}

	.source :global(svg) {
		flex-shrink: 0;
	}
</style>
