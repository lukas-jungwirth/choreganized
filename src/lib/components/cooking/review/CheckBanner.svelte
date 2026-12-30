<!--
	The count at the top of the review [R1] [R2] (→ plan 45): how many things
	the import asks about and has no answer to yet, in gold; a tap goes to the
	first open question. Once they are all answered, sage: "Nothing left to
	check". With none asked at all it claims nothing (Lukas, 2026-12-08): no
	question can also mean nothing was compared, so it says the recipe was
	read automatically and asks for a look, in a quiet neutral box.
-->
<script lang="ts">
	import { announceChange } from '$lib/announce.svelte';
	import { messages } from '$lib/i18n';
	import Check from '@lucide/svelte/icons/check';
	import ScanSearch from '@lucide/svelte/icons/scan-search';

	type Props = {
		/** The questions still open. */
		open: number;
		/** Whether there were any at all: "Nothing left to check" vs "Imported automatically". */
		asked: boolean;
		/** The headline when nothing was asked: "Imported automatically". */
		title: string;
		/** The line under the headline. */
		line: string;
		onshow: () => void;
	};

	let { open, asked, title, line, onshow }: Props = $props();

	const m = messages();
	const t = m.cooking.import.review;

	// An answered question goes from the page; this is what is left.
	announceChange(() => (open > 0 ? t.count(open) : t.allChecked));
</script>

{#if open > 0}
	<button type="button" class="banner" aria-describedby="review-banner-line" onclick={onshow}>
		<span class="count" aria-hidden="true">{open}</span>
		<span class="words">
			<b>{t.count(open)}</b>
			<span id="review-banner-line">{line}</span>
		</span>
		<span class="sr-only">{t.showFirst}</span>
	</button>
{:else if asked}
	<div class="banner ok">
		<span class="count" aria-hidden="true"><Check size={18} strokeWidth={2.6} /></span>
		<span class="words">
			<b>{t.allChecked}</b>
			<span>{line}</span>
		</span>
	</div>
{:else}
	<div class="banner auto">
		<span class="count" aria-hidden="true"><ScanSearch size={18} strokeWidth={2.4} /></span>
		<span class="words">
			<b>{title}</b>
			<span>{line}</span>
		</span>
	</div>
{/if}

<style>
	.banner {
		display: flex;
		align-items: center;
		gap: 12px;
		width: 100%;
		margin-top: 14px;
		padding: 12px 14px;
		border-radius: var(--r-block);
		background: var(--gold-tint);
		color: var(--gold-deep);
		font-size: var(--fs-15);
		line-height: 1.35;
		text-align: left;
	}

	.banner.ok {
		background: var(--sage-tint);
		color: var(--sage-deep);
	}

	.count {
		display: grid;
		place-items: center;
		flex: none;
		width: 34px;
		height: 34px;
		border-radius: 50%;
		background: var(--gold);
		font-size: var(--fs-16);
		font-weight: 700;
		color: var(--on-gold);
	}

	.ok .count {
		background: var(--sage);
		color: var(--on-sage);
	}

	.banner.auto {
		background: var(--sunken);
		color: var(--text-2);
	}

	.auto .count {
		background: var(--card);
		color: var(--text-2);
	}

	.auto b {
		color: var(--ink);
	}

	.words {
		min-width: 0;
		overflow-wrap: anywhere;
	}

	b {
		display: block;
		font-size: var(--fs-16);
	}
</style>
