<!--
	Settings → Test data (→ SPEC §12, DECISIONS #365): fill a tab with the demo
	data or empty it, one at a time or all four, to see a screen both ways. Only
	on the test environment and in admin mode, so neither button asks first.

	The number beside a tab is what is in it right now, which is also how a tap
	shows that it worked; the line under the list says it in words.
-->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { announceWhen } from '$lib/announce.svelte';
	import { TAB_ICONS } from '$lib/components/shell/tab-icons';
	import BottomSheet from '$lib/components/ui/BottomSheet.svelte';
	import { messages } from '$lib/i18n';
	import { isTabKey, TAB_KEYS, type TabKey } from '$lib/utils/tabs';

	type Props = {
		/** How many open items, recipes, tasks and expenses there are. */
		contents: Record<TabKey, number>;
		onclose: () => void;
	};

	let { contents, onclose }: Props = $props();

	const m = messages();
	const t = m.settings.testTools.data;

	let busy = $state(false);
	let note = $state('');
	let failed = $state(false);

	announceWhen(() => note);

	const nameOf = (tab: unknown) => (isTabKey(tab) ? m.nav[tab] : t.everything);
</script>

{#snippet buttons(tab: TabKey | 'all')}
	<span class="buttons">
		<button
			type="submit"
			formaction="?/emptyTestData"
			name="tab"
			value={tab}
			disabled={busy}
			aria-label={t.emptyLabel(nameOf(tab))}
		>
			{t.empty}
		</button>
		<button
			type="submit"
			class="fill"
			formaction="?/fillTestData"
			name="tab"
			value={tab}
			disabled={busy}
			aria-label={t.fillLabel(nameOf(tab))}
		>
			{t.fill}
		</button>
	</span>
{/snippet}

<BottomSheet {onclose} eyebrow={m.settings.testTools.title} title={t.row} subtitle={t.subtitle}>
	<form
		method="POST"
		use:enhance={({ formData }) => {
			const name = nameOf(formData.get('tab'));
			busy = true;
			note = '';
			failed = false;
			return async ({ result, update }) => {
				// Offline, or a server error: `update` would swap the whole page for the
				// error screen, and this sheet can say it itself.
				if (result.type !== 'error') await update({ reset: false });
				busy = false;
				if (result.type === 'success') {
					note = result.data?.testData === 'filled' ? t.filled(name) : t.emptied(name);
				} else {
					failed = true;
					note = t.failed;
				}
			};
		}}
	>
		<ul class="clips list">
			{#each TAB_KEYS as tab (tab)}
				{@const Icon = TAB_ICONS[tab]}
				<li>
					<span class="icon" aria-hidden="true"><Icon size={20} strokeWidth={1.9} /></span>
					<span class="name">{m.nav[tab]} <span class="count">{contents[tab]}</span></span>
					{@render buttons(tab)}
				</li>
			{/each}
			<li>
				<span class="name">{t.everything}</span>
				{@render buttons('all')}
			</li>
		</ul>
	</form>
	<p class="note" class:failed>{note}</p>
</BottomSheet>

<style>
	.list {
		margin: 0;
		padding: 0;
		overflow: hidden;
		border-radius: var(--r-block);
		background: var(--field);
		list-style: none;
	}

	/* At a large text size the two buttons drop under the name, kept right. */
	li {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 4px 12px;
		min-height: 56px;
		padding: 6px 12px 6px 16px;
		border-top: 1px solid var(--divider-sheet);
	}

	li:first-child {
		border-top: 0;
	}

	.icon {
		display: grid;
		flex: none;
		color: var(--sage);
	}

	.name {
		flex: 1 0 auto;
		max-width: 100%;
		font-size: var(--fs-17);
		font-weight: 500;
	}

	.count {
		margin-left: 4px;
		font-size: var(--fs-15);
		color: var(--text-4);
	}

	.buttons {
		display: flex;
		flex: none;
		gap: 8px;
		margin-left: auto;
	}

	.buttons button {
		min-height: 44px;
		padding: 0 14px;
		border: 1.5px solid var(--border);
		border-radius: var(--r-button);
		background: var(--card);
		font-size: var(--fs-15);
		font-weight: 700;
		color: var(--text-2);
	}

	.buttons .fill {
		border-color: transparent;
		background: var(--sage-tint);
		color: var(--sage-deep);
	}

	.buttons button:disabled {
		opacity: 0.55;
		cursor: default;
	}

	/* Always there, so the line arriving doesn't move the sheet. */
	.note {
		min-height: 1.45em;
		margin: 12px 4px 0;
		font-size: var(--fs-15);
		line-height: 1.45;
		color: var(--text-3);
	}

	.note.failed {
		color: var(--danger-deep);
	}
</style>
