<!--
	The sheets one row of a recipe opens: an ingredient's, a step's links, a step's
	timer. One set for the editor and the import's review, which both hold an
	`EditorState` and differ only in how they change it: each names the row that is
	open (`editing`, `linking`, `timing`, by id) and answers for the change.
-->
<script lang="ts">
	import { withUnitWord } from '$lib/utils/amounts';
	import {
		findRow,
		hasParts,
		linkedNames,
		linkTargets,
		partNames,
		suggesting,
		type EditorIngredient,
		type EditorState
	} from '$lib/utils/recipe-editor';
	import type { StepTimer } from '$lib/utils/recipes';
	import { plainName } from '$lib/utils/step-highlight';
	import type { EditorLink } from '$lib/utils/step-link-editor';
	import { parseStepDuration } from '$lib/utils/timer-parse';
	import IngredientSheet from './IngredientSheet.svelte';
	import StepLinkSheet from './StepLinkSheet.svelte';
	import StepTimerSheet from './StepTimerSheet.svelte';

	type Props = {
		editor: EditorState;
		/** The household's own unit words, as added; the ingredient sheet can add one. */
		own: string[];
		/** The same words, lowercased. */
		known: ReadonlySet<string>;
		/** The recipe's servings: the link sheet's "Show for 4 / 8 people". */
		servings: number | null;
		editing: string | null;
		linking: string | null;
		timing: string | null;
		oningredient: (id: string, fields: Omit<EditorIngredient, 'id'>, part: string | null) => void;
		onremove: (id: string) => void;
		/** One place up or down in its part; absent: the sheet offers no sorting. */
		onmove?: (id: string, delta: -1 | 1) => void;
		onlinks: (id: string, links: EditorLink[], dismissed: string[]) => void;
		ontimer: (id: string, timer: StepTimer | null) => void;
		/** A step's links or timer have shut: where the caller goes next. */
		onstepclose?: (id: string) => void;
	};

	let {
		editor,
		own = $bindable(),
		known,
		servings,
		editing = $bindable(),
		linking = $bindable(),
		timing = $bindable(),
		oningredient,
		onremove,
		onmove,
		onlinks,
		ontimer,
		onstepclose
	}: Props = $props();

	const targets = $derived(linkTargets(editor.ingredients));
</script>

{#if editing}
	{@const found = findRow(editor.ingredients, editing)}
	{#if found}
		{@const { row, part } = found}
		{@const id = row.id}
		<IngredientSheet
			ingredient={row}
			part={part.name}
			parts={hasParts(editor) ? partNames(editor) : []}
			{own}
			onsave={(fields, to) => oningredient(id, fields, to)}
			onremove={() => onremove(id)}
			place={onmove && { at: part.rows.indexOf(row), count: part.rows.length }}
			onmove={onmove && ((delta) => onmove(id, delta))}
			onadded={(word) => (own = withUnitWord(own, word))}
			onclose={() => (editing = null)}
		/>
	{/if}
{/if}

{#if linking}
	{@const found = findRow(editor.steps, linking)}
	{#if found}
		{@const { row: step, number } = found}
		{@const id = step.id}
		<StepLinkSheet
			index={number}
			text={step.text}
			links={step.links}
			dismissed={step.dismissed}
			suggesting={suggesting(step)}
			{targets}
			{servings}
			{known}
			onsave={(links, dismissed) => onlinks(id, links, dismissed)}
			onclose={() => {
				// `id` is read again once `linking` moves: tell the caller first.
				onstepclose?.(id);
				linking = null;
			}}
		/>
	{/if}
{/if}

{#if timing}
	{@const found = findRow(editor.steps, timing)}
	{#if found}
		{@const { row: step, number } = found}
		{@const id = step.id}
		<StepTimerSheet
			index={number}
			timer={step.timer}
			suggestedSeconds={parseStepDuration(step.text)}
			names={[...new Set(linkedNames(step, targets, known).map(plainName))]}
			onsave={(timer) => ontimer(id, timer)}
			onremove={() => ontimer(id, null)}
			onclose={() => {
				onstepclose?.(id);
				timing = null;
			}}
		/>
	{/if}
{/if}
