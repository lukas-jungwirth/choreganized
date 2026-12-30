<!--
	Settings → Always at home (→ SPEC §4.8, DECISIONS #371): what the ingredient
	picker opens unticked. The app learns most of it from what gets left off; here
	it can be seen, taken off and entered by hand.

	A learned name says so, because it behaves differently: it goes again once it
	is bought, an entered one stays. The field offers the names in the household's
	own recipes, since a staple only works under the name the recipe uses.
-->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { announce } from '$lib/announce.svelte';
	import SuggestionList from '$lib/components/shopping/SuggestionList.svelte';
	import BottomSheet from '$lib/components/ui/BottomSheet.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import TextField from '$lib/components/ui/TextField.svelte';
	import { messages } from '$lib/i18n';
	import { itemSuggest } from '$lib/item-suggest.svelte';
	import type { Staple } from '$lib/server/services/pantry';
	import { STAPLES_TYPED_MAX, suggestionKey } from '$lib/utils/shopping';
	import X from '@lucide/svelte/icons/x';
	import type { SubmitFunction } from '@sveltejs/kit';

	type Props = {
		staples: Staple[];
		/** The ingredient names in the household's recipes, most used first. */
		names: string[];
		onclose: () => void;
	};

	let { staples, names, onclose }: Props = $props();

	const m = messages();
	const t = m.settings.staples;
	const uid = $props.id();
	const listId = `${uid}-suggestions`;

	let name = $state('');
	let error = $state<string | undefined>();
	let submitting = $state(false);

	/** Entered already is nothing to offer; a learned one can still be kept for good. */
	const offered = $derived.by(() => {
		const pinned = new Set(staples.filter((s) => s.pinned).map((s) => suggestionKey(s.name)));
		return names.filter((other) => !pinned.has(suggestionKey(other)));
	});
	/** Only the name being typed: in "Salt, Oli" that is "Oli". */
	const typing = $derived(name.slice(name.lastIndexOf(',') + 1).trim());
	const suggest = itemSuggest(
		() => typing,
		() => offered
	);
	const anyLearned = $derived(staples.some((staple) => !staple.pinned));

	const removing =
		(word: string): SubmitFunction =>
		() =>
		async ({ result, update }) => {
			await update({ reset: false });
			if (result.type === 'success') announce(m.said.removed(word));
		};

	function take(picked: string) {
		const before = name.slice(0, name.lastIndexOf(',') + 1);
		name = (before ? `${before} ` : '') + suggest.pick(picked);
	}
</script>

<BottomSheet {onclose} eyebrow={m.settings.household} title={t.title} subtitle={t.subtitle}>
	<div class="body">
		<form
			class="add"
			method="POST"
			action="?/addStaple"
			use:enhance={() => {
				submitting = true;
				error = undefined;
				const sent = name;
				return async ({ result, update }) => {
					await update({ reset: false });
					submitting = false;
					// What was typed while it was on its way stays.
					if (result.type === 'success' && name === sent) name = '';
					if (result.type === 'success') announce(m.said.added(sent.trim()));
					if (result.type === 'failure') {
						error =
							typeof result.data?.stapleError === 'string' ? result.data.stapleError : undefined;
					}
				};
			}}
		>
			<!-- Relative, so the names float under the field and don't shove the list down. -->
			<div class="named">
				<TextField
					label={t.field}
					name="name"
					bind:value={name}
					{error}
					placeholder={t.placeholder}
					maxlength={STAPLES_TYPED_MAX}
					autocomplete="off"
					enterkeyhint="done"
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
					<SuggestionList
						id={listId}
						matches={suggest.matches}
						active={suggest.active}
						onpick={take}
					/>
				{/if}
			</div>
			<p class="hint">{t.hint}</p>
			<Button type="submit" disabled={submitting || !name.trim()}>{t.add}</Button>
		</form>

		{#if staples.length}
			<ul class="clips list" aria-label={t.title}>
				{#each staples as staple (staple.id)}
					<li>
						<span class="name">{staple.name}</span>
						{#if !staple.pinned}<span class="learned">{t.learned}</span>{/if}
						<form method="POST" action="?/removeStaple" use:enhance={removing(staple.name)}>
							<input type="hidden" name="id" value={staple.id} />
							<button type="submit" class="remove" aria-label={t.remove(staple.name)}>
								<X size={18} strokeWidth={2.2} aria-hidden="true" />
							</button>
						</form>
					</li>
				{/each}
			</ul>
			{#if anyLearned}<p class="note">{t.learnedNote}</p>{/if}
		{:else}
			<p class="empty">{t.empty}</p>
		{/if}
	</div>
</BottomSheet>

<style>
	/* Room for six names under the field, also while the list is still empty. */
	.body {
		min-height: 365px;
	}

	.add {
		margin-bottom: 22px;
	}

	.named {
		position: relative;
	}

	.hint {
		margin: 8px 4px 14px;
		font-size: var(--fs-14);
		color: var(--text-4);
	}

	.list {
		margin: 0;
		padding: 0;
		overflow: hidden;
		border-radius: var(--r-block);
		background: var(--field);
		list-style: none;
	}

	li {
		display: flex;
		align-items: center;
		gap: 12px;
		min-height: 52px;
		padding: 0 4px 0 16px;
		border-top: 1px solid var(--divider-sheet);
	}

	li:first-child {
		border-top: 0;
	}

	.name {
		flex: 1;
		min-width: 0;
		font-size: var(--fs-17);
		font-weight: 500;
		overflow-wrap: anywhere;
	}

	.learned {
		flex: none;
		font-size: var(--fs-14);
		color: var(--text-4);
	}

	.remove {
		display: grid;
		place-items: center;
		width: 44px;
		height: 44px;
		color: var(--text-4);
	}

	.note,
	.empty {
		margin: 12px 4px 0;
		font-size: var(--fs-14);
		line-height: 1.45;
		color: var(--text-4);
	}

	.empty {
		margin: 0;
		font-size: var(--fs-16);
	}
</style>
