<!--
	A sentence from the catalog with its important words marked: "**Milk** checked
	off". The emphasis is part of the copy, so each language decides where it
	falls (→ `RichText` in `$lib/i18n/messages/en.ts`). It is inline text and draws
	nothing else; how the strong words look is the caller's `:global(strong)`.
-->
<script lang="ts">
	import type { RichText } from '$lib/i18n/messages/en';

	let { parts }: { parts: RichText } = $props();
</script>

{#each parts as part, index (index)}{#if part.strong}<strong>{part.text}</strong
		>{:else}{part.text}{/if}{/each}
