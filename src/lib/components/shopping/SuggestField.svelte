<!--
	A sheet's text field that finishes a name you started, from names the household
	already uses (→ SPEC §3.1, `lib/item-suggest.svelte.ts`). A pick fills the field
	and stops: the sheet still has its own button.

	The quick field above the lists adds what is picked and shows its list beside
	it, and an expense's suggestions carry a category, so those two draw their own.
-->
<script lang="ts">
	import SuggestionList from '$lib/components/shopping/SuggestionList.svelte';
	import TextField from '$lib/components/ui/TextField.svelte';
	import { itemSuggest } from '$lib/item-suggest.svelte';
	import type { HTMLInputAttributes } from 'svelte/elements';

	type Props = HTMLInputAttributes & {
		label: string;
		value: string;
		error?: string;
		/** The names to offer, most used first. */
		pool: string[];
		/** The part of the text being finished, when the field holds several names. */
		typing?: string;
		/** The field's text once a name is picked; absent: the name itself. */
		fill?: (picked: string) => string;
	};

	let { value = $bindable(), pool, typing, fill = (picked) => picked, ...field }: Props = $props();

	const uid = $props.id();
	const listId = `${uid}-suggestions`;

	const suggest = itemSuggest(
		() => typing ?? value,
		() => pool
	);

	function take(picked: string) {
		value = fill(suggest.pick(picked));
	}
</script>

<!-- Relative, so the names float under the field and don't shove the sheet down. -->
<div class="named">
	<TextField
		{...field}
		bind:value
		autocomplete="off"
		role="combobox"
		aria-expanded={suggest.open}
		aria-controls={suggest.open ? listId : undefined}
		aria-autocomplete="list"
		aria-activedescendant={suggest.active >= 0 ? `${listId}-${suggest.active}` : undefined}
		onfocus={() => (suggest.focused = true)}
		onblur={() => (suggest.focused = false)}
		onkeydown={(event) => {
			const picked = suggest.keydown(event);
			if (picked) take(picked);
		}}
	/>
	{#if suggest.open}
		<SuggestionList id={listId} matches={suggest.matches} active={suggest.active} onpick={take} />
	{/if}
</div>

<style>
	.named {
		position: relative;
	}
</style>
