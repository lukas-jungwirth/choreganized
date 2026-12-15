<!--
	Installing by hand, for a browser that has no dialog to open: the Share sheet
	on iPhone and iPad, the browser's own menu everywhere else (→ SPEC §1.5a).
	Shared by the last onboarding step and the sheet in Settings.
-->
<script lang="ts">
	import { messages } from '$lib/i18n';
	import Check from '@lucide/svelte/icons/check';
	import EllipsisVertical from '@lucide/svelte/icons/ellipsis-vertical';
	import HousePlus from '@lucide/svelte/icons/house-plus';
	import Share from '@lucide/svelte/icons/share';
	import SquarePlus from '@lucide/svelte/icons/square-plus';

	type Props = { way: 'ios' | 'menu' };

	let { way }: Props = $props();

	const m = messages();

	const steps = $derived(
		way === 'ios'
			? [
					{ Icon: Share, text: m.install.ios.share },
					{ Icon: SquarePlus, text: m.install.ios.choose },
					{ Icon: Check, text: m.install.ios.confirm }
				]
			: [
					{ Icon: EllipsisVertical, text: m.install.menu.open },
					{ Icon: HousePlus, text: m.install.menu.choose }
				]
	);
</script>

<ol>
	{#each steps as { Icon, text } (text)}
		<li>
			<span class="tile" aria-hidden="true"><Icon size={20} strokeWidth={1.9} /></span>
			<span class="text">{text}</span>
		</li>
	{/each}
</ol>
<p class="note">{way === 'ios' ? m.install.ios.note : m.install.menu.note}</p>

<style>
	ol {
		display: flex;
		flex-direction: column;
		gap: 9px;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	li {
		display: flex;
		align-items: center;
		gap: 13px;
		padding: 12px 14px;
		border: 1.5px solid var(--border);
		border-radius: var(--r-input);
		background: var(--card);
	}

	.tile {
		flex: none;
		display: grid;
		place-items: center;
		width: 38px;
		height: 38px;
		border-radius: var(--r-input);
		background: var(--sage-tint);
		color: var(--sage);
	}

	.text {
		flex: 1;
		min-width: 0;
		font-size: var(--fs-16);
		line-height: 1.4;
	}

	.note {
		margin: 14px 4px 0;
		font-size: var(--fs-15);
		line-height: 1.45;
		color: var(--text-4);
	}
</style>
