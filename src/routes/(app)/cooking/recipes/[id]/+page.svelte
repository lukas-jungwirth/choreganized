<!--
	A recipe [7a] — hero photo, what it takes, what's in it, what to do.

	The hero is full-bleed, so it steps back out of the shell's padding; the
	content below rides up over it on a 26px radius, which is the whole trick of
	this screen. Everything else is the app's usual furniture.
-->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { replaceState } from '$app/navigation';
	import { page } from '$app/state';
	import DayPickerSheet from '$lib/components/cooking/DayPickerSheet.svelte';
	import IngredientPickSheet from '$lib/components/cooking/IngredientPickSheet.svelte';
	import MealPlanSheet from '$lib/components/cooking/MealPlanSheet.svelte';
	import ServingsField from '$lib/components/cooking/ServingsField.svelte';
	import RecipeImage from '$lib/components/cooking/RecipeImage.svelte';
	import RecipeIngredientRow from '$lib/components/cooking/RecipeIngredientRow.svelte';
	import RecipeMenuSheet from '$lib/components/cooking/RecipeMenuSheet.svelte';
	import RecipeStepRow from '$lib/components/cooking/RecipeStepRow.svelte';
	import SourceLink from '$lib/components/cooking/SourceLink.svelte';
	import { dietName, tagName } from '$lib/components/cooking/tag-names';
	import ShoppingResultBanner from '$lib/components/cooking/ShoppingResultBanner.svelte';
	import BasketIcon from '$lib/components/icons/BasketIcon.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import { messages } from '$lib/i18n';
	import type { IngredientPick } from '$lib/server/services/recipe-shopping';
	import type { CalendarDate } from '$lib/utils/dates';
	import { slotForRecipe, type MealSlot } from '$lib/utils/meals';
	import { scaleIngredients, servingsFactor } from '$lib/utils/ingredients';
	import { emptyFilter, recipeFilterHref, type RecipeFilter } from '$lib/utils/recipe-filter';
	import { isMeatFree, splitTag, type RecipeTag } from '$lib/utils/recipe-tags';
	import { groupByPart, readServings } from '$lib/utils/recipes';
	import { viewRuns } from '$lib/utils/step-links';
	import { formatDuration } from '$lib/utils/timer-parse';
	import CalendarDays from '@lucide/svelte/icons/calendar-days';
	import ChefHat from '@lucide/svelte/icons/chef-hat';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import Clock from '@lucide/svelte/icons/clock';
	import Heart from '@lucide/svelte/icons/heart';
	import Leaf from '@lucide/svelte/icons/leaf';
	import MoreHorizontal from '@lucide/svelte/icons/more-horizontal';
	import Users from '@lucide/svelte/icons/users';
	import { untrack } from 'svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const m = messages();

	const recipe = $derived(data.recipe);

	/** Which sheet is up: the day picker, the plan sheet for a day, or the menu. */
	let choosingDay = $state(false);
	/**
	 * The day picked, and the slot on it this recipe would take — always a new
	 * dish from here, on the meal the recipe is tagged for, added beside
	 * whatever is there (→ `$lib/utils/meals`, DECISIONS #358).
	 */
	let planning = $state<{ date: CalendarDate; slot: MealSlot } | null>(null);
	let menu = $state(false);

	/**
	 * The ingredient picker [3e]. Two ways in: "Add to list" here, which opens on
	 * the reading the load already did, and the plan sheet's toggle, whose
	 * `?/plan` answer carries a picker for whichever recipe *it* chose — not
	 * necessarily this one. Copied out of `form` so closing it sticks.
	 */
	let picking = $state<IngredientPick | null>(null);

	$effect(() => {
		const offered = form && 'pick' in form ? form.pick : null;
		if (offered) untrack(() => (picking = offered));
	});

	/**
	 * How many people this is being read for (→ SPEC §4.5). Read from `?serves=`
	 * once at mount and written back on every step, the same one-way traffic
	 * cook mode's `?step=` runs: `replaceState` keeps the address bar honest
	 * without a round trip, so a reload comes back to the same amounts and
	 * "Cook" carries the choice through the link.
	 *
	 * Null for a recipe that never recorded what it serves — there is nothing to
	 * scale from, so the control doesn't appear.
	 */
	let serves = $state<number | null>(untrack(() => servesFromUrl()));

	/**
	 * The address the bar is *currently* showing. Not `page.url`, which shallow
	 * routing deliberately leaves at whatever the navigation landed on: comparing
	 * against that, stepping 4 → 6 → 4 computes the original address again, skips
	 * the write, and leaves a stale `?serves=6` behind for the next reload to
	 * come back to. Plain `let`, not `$state` — the effect must not depend on it.
	 */
	let written = untrack(() => page.url.href);

	/**
	 * Which recipe the two above were read for. This screen is one component for
	 * every recipe, so a same-route navigation — ••• → Duplicate lands on the copy
	 * through `redirect(303)` — swaps `data.recipe` underneath without a remount,
	 * and the initializers would never run again: the new recipe would inherit the
	 * old one's count and write it onto the old one's address. Cook mode keeps a
	 * `cursorFor` for exactly this reason; the count needs the same.
	 */
	let servesFor = $state(untrack(() => recipe.id));

	$effect(() => {
		const id = recipe.id;
		if (untrack(() => servesFor) === id) return;

		servesFor = id;
		written = page.url.href;
		serves = untrack(() => servesFromUrl());
	});

	/** `?serves=`, else however many the recipe says it was written for. */
	function servesFromUrl(): number | null {
		return readServings(page.url.searchParams.get('serves')) ?? data.recipe.servings;
	}

	const factor = $derived(servingsFactor(recipe.servings, serves ?? 0));
	/** The amounts as this reader needs them — the whole point of the stepper. */
	const ingredients = $derived(scaleIngredients(recipe.ingredients, factor));

	/** The ingredients and the steps under their parts (→ plan 43), numbered straight through. */
	const ingredientParts = $derived(groupByPart(ingredients));
	const stepParts = $derived(
		groupByPart(recipe.steps.map((step, index) => ({ ...step, number: index + 1 })))
	);

	/** Cook mode inherits the count rather than asking again with wet hands. */
	const cookHref = $derived(
		serves !== null && serves !== recipe.servings
			? `/cooking/recipes/${recipe.id}/cook?serves=${serves}`
			: `/cooking/recipes/${recipe.id}/cook`
	);

	/** One `replaceState` per actual change, and none at all on mount. */
	$effect(() => {
		const url = new URL(page.url);
		if (serves !== null && serves !== recipe.servings)
			url.searchParams.set('serves', String(serves));
		else url.searchParams.delete('serves');

		if (url.href === written) return;
		written = url.href;
		replaceState(url, page.state);
	});

	const day = $derived(
		data.plan.weeks.flatMap((week) => week.days).find((entry) => entry.date === planning?.date) ??
			null
	);
	const shopping = $derived(form && 'shopping' in form ? form.shopping : null);

	/**
	 * The heart, shown as the last tap left it while any of its posts is still
	 * in flight — the load after the last one then says the same thing
	 * (→ plan 40). Counted, so a second tap's answer isn't undone by the first.
	 */
	let favouring = $state<boolean | null>(null);
	let favourPosts = 0;
	const favourite = $derived(favouring ?? recipe.favourite);

	/** Each tag pill is the library filtered by that tag. */
	function tagHref(tag: RecipeTag): string {
		const [group, value] = splitTag(tag);
		const filter: RecipeFilter = emptyFilter();
		if (group === 'meal') filter.meals = [value as RecipeFilter['meals'][number]];
		if (group === 'kind') filter.kinds = [value as RecipeFilter['kinds'][number]];
		if (group === 'free') filter.free = [value as RecipeFilter['free'][number]];
		return recipeFilterHref(filter);
	}

	/** The icon travels with its line, so a recipe missing one still reads right. */
	const meta = $derived(
		[
			{
				icon: Clock,
				text: recipe.timeMinutes ? m.cooking.cookTime(recipe.timeMinutes) : null
			},
			// The count this reader chose, not the one it was written for: the
			// amounts below have already moved, and a meta line still saying
			// "Serves 4" over six people's worth of pasta is the contradiction.
			{ icon: Users, text: recipe.servings ? m.cooking.serves(serves ?? recipe.servings) : null }
			// Who added it is not here: a household of two knows, and it crowded the
			// line the cook actually reads (→ DECISIONS #345).
		].filter((entry) => entry.text !== null)
	);
</script>

<svelte:head>
	<title>{recipe.name} · Haushaltsheld</title>
</svelte:head>

<div class="hero">
	<RecipeImage imagePath={recipe.imagePath} stripe={8} eager />
	<div class="bar">
		<a class="round" href="/cooking/recipes" aria-label={m.cooking.recipe.back}>
			<ChevronLeft size={18} strokeWidth={2.4} />
		</a>
		<div class="bar-end">
			<form
				method="POST"
				action="?/favourite"
				use:enhance={() => {
					favouring = !favourite;
					favourPosts += 1;
					return async ({ update }) => {
						await update({ reset: false });
						favourPosts -= 1;
						if (favourPosts === 0) favouring = null;
					};
				}}
			>
				<input type="hidden" name="favourite" value={favourite ? '0' : '1'} />
				<button
					type="submit"
					class="round heart"
					class:on={favourite}
					aria-pressed={favourite}
					aria-label={m.cooking.recipe.favourite}
				>
					<Heart
						size={18}
						strokeWidth={favourite ? 0 : 2.2}
						fill={favourite ? 'currentColor' : 'none'}
						aria-hidden="true"
					/>
				</button>
			</form>
			<button
				type="button"
				class="round"
				onclick={() => (menu = true)}
				aria-label={m.cooking.recipe.options}
			>
				<MoreHorizontal size={18} strokeWidth={2.4} />
			</button>
		</div>
	</div>
</div>

<article class="panel">
	<h1>{recipe.name}</h1>

	{#if meta.length > 0 || recipe.sourceUrl}
		<p class="meta">
			{#each meta as entry (entry.text)}
				{@const Icon = entry.icon}
				<span><Icon size={16} strokeWidth={1.9} aria-hidden="true" />{entry.text}</span>
			{/each}
			<!-- Where it came from: metadata on the meta line, not a third button (→ #353). -->
			<SourceLink url={recipe.sourceUrl} />
		</p>
	{/if}

	{#if recipe.tags.length > 0 || recipe.diet}
		<ul class="tags" aria-label={m.cooking.recipe.tags}>
			{#each recipe.tags.filter((tag) => tag.startsWith('meal:') || tag.startsWith('kind:')) as tag (tag)}
				<li>
					<a href={tagHref(tag)} aria-label={m.cooking.recipe.showTagged(tagName(tag, m))}>
						{tagName(tag, m)}
					</a>
				</li>
			{/each}
			{#if recipe.diet}
				<li>
					<a
						class:leaf={isMeatFree(recipe.diet)}
						href={recipeFilterHref({ ...emptyFilter(), diets: [recipe.diet] })}
						aria-label={m.cooking.recipe.showTagged(dietName(recipe.diet, m))}
					>
						{#if isMeatFree(recipe.diet)}<Leaf
								size={13}
								strokeWidth={2.4}
								aria-hidden="true"
							/>{/if}
						{dietName(recipe.diet, m)}
					</a>
				</li>
			{/if}
			{#each recipe.tags.filter((tag) => tag.startsWith('free:')) as tag (tag)}
				<li>
					<a href={tagHref(tag)} aria-label={m.cooking.recipe.showTagged(tagName(tag, m))}>
						{tagName(tag, m)}
					</a>
				</li>
			{/each}
		</ul>
	{/if}

	<div class="actions">
		<button type="button" class="plan" onclick={() => (choosingDay = true)}>
			<CalendarDays size={17} strokeWidth={2.2} aria-hidden="true" />{m.cooking.recipe.addToPlan}
		</button>
		<!-- Up here, not under the last step: you open a recipe to cook it, and
			 the way in shouldn't need a scroll past the whole method (→ #345). -->
		{#if recipe.steps.length > 0}
			<a class="cook" href={cookHref}>
				<ChefHat size={18} strokeWidth={2} aria-hidden="true" />{m.cooking.recipe.cook}
			</a>
		{/if}
	</div>

	<ShoppingResultBanner result={shopping} />

	{#if recipe.ingredients.length > 0}
		<!-- The one way to the picker [3e]: beside the ingredients it picks from.
			 A basket beside "Add to plan" used to open the same sheet (→ #345). -->
		<div class="section-head">
			<h2>{m.cooking.recipe.ingredients}</h2>
			{#if data.pick && data.tabs.includes('shopping')}
				<button type="button" class="add-list" onclick={() => (picking = data.pick)}>
					<BasketIcon size={16} strokeWidth={2} />{m.cooking.recipe.addToList}
				</button>
			{/if}
		</div>
		{#if recipe.servings !== null}
			<!-- Narrowed on the field itself rather than on `scalable`, which
				 TypeScript can't see through to know the count is a number here. -->
			<ServingsField bind:value={serves} writtenFor={recipe.servings} />
		{/if}

		{#each ingredientParts as part, at (at)}
			{#if part.section}<h3 class="part">{part.section}</h3>{/if}
			<Card radius="md">
				<ul class="ingredients">
					{#each part.rows as ingredient (ingredient.id)}
						<RecipeIngredientRow
							name={ingredient.name}
							note={ingredient.note}
							amount={m.units.amount(ingredient.quantity, ingredient.unit)}
						/>
					{/each}
				</ul>
			</Card>
		{/each}
	{/if}

	{#if recipe.steps.length > 0}
		<h2 class="steps-head">{m.cooking.recipe.steps}</h2>
		{#each stepParts as part, at (at)}
			{#if part.section}<h3 class="part">{part.section}</h3>{/if}
			<ol class="steps" start={part.rows[0].number}>
				{#each part.rows as step (step.id)}
					<RecipeStepRow
						number={step.number}
						runs={viewRuns(step, ingredients, factor)}
						timer={step.timer
							? m.cooking.form.timerChip(
									step.timer.label ?? m.cooking.cook.timerForStep(step.number),
									formatDuration(step.timer.seconds)
								)
							: null}
					/>
				{/each}
			</ol>
		{/each}
	{:else}
		<p class="no-steps">
			{m.cooking.recipe.noStepsLead}<a href="/cooking/recipes/{recipe.id}/edit"
				>{m.cooking.recipe.noStepsLink}</a
			>{m.cooking.recipe.noStepsRest}
		</p>
	{/if}
</article>

{#if choosingDay}
	<DayPickerSheet
		weeks={data.plan.weeks}
		onclose={() => (choosingDay = false)}
		onpick={(date) => {
			choosingDay = false;
			planning = {
				date,
				slot: slotForRecipe(data.recipes.find((entry) => entry.id === recipe.id)?.tags ?? [])
			};
		}}
	/>
{/if}

{#if day && planning}
	<MealPlanSheet
		date={day.date}
		meal={null}
		slot={planning.slot}
		dayMeals={day.meals}
		preselectRecipeId={recipe.id}
		recipes={data.recipes}
		members={data.members}
		lists={data.tabs.includes('shopping')}
		onclose={() => (planning = null)}
	/>
{/if}

{#if picking}
	<!-- Opened on whatever this screen is showing: the amounts you just decided
		 on are the amounts you're about to buy. A picker raised by the plan sheet
		 is about another recipe entirely, so it opens on that one's own count. -->
	<IngredientPickSheet
		pick={picking}
		cookingFor={picking.recipeId === recipe.id ? serves : null}
		onclose={() => (picking = null)}
	/>
{/if}

{#if menu}
	<RecipeMenuSheet {recipe} aiEnabled={data.aiEnabled} onclose={() => (menu = false)} />
{/if}

<style>
	/* Out of the shell's padding on three sides — the design's photo bleeds. */
	.hero {
		position: relative;
		height: 290px;
		margin: calc((8px + env(safe-area-inset-top)) * -1) calc(var(--page-pad) * -1) 0;
		overflow: hidden;
		background: var(--sunken);
	}

	.bar {
		position: absolute;
		top: calc(14px + env(safe-area-inset-top));
		left: var(--page-pad);
		right: var(--page-pad);
		display: flex;
		align-items: center;
		justify-content: space-between;
	}

	/* Frosted, because it sits on a photograph nobody chose for contrast. */
	.round {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 34px;
		height: 34px;
		border-radius: 50%;
		background: var(--tabbar-bg);
		backdrop-filter: blur(6px);
		color: var(--ink);
	}

	.bar-end {
		display: flex;
		gap: 8px;
	}

	.heart {
		color: var(--ink);
	}

	.heart.on {
		color: var(--heart);
	}

	/* Between the meta line and the actions, one quiet row of pills. */
	.tags {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		margin: -10px 0 22px;
		padding: 0;
		list-style: none;
	}

	.tags a {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		padding: 5px 11px;
		border-radius: var(--r-chip);
		background: var(--sunken);
		font-size: var(--fs-14);
		font-weight: 600;
		color: var(--text-2);
		text-decoration: none;
	}

	.tags a.leaf {
		background: var(--sage-tint);
		color: var(--sage-deep);
	}

	.panel {
		position: relative;
		margin: -26px calc(var(--page-pad) * -1) 0;
		padding: 24px var(--page-pad) 0;
		border-radius: 26px 26px 0 0;
		background: var(--bg);
	}

	h1 {
		margin-bottom: 12px;
		font-size: var(--fs-30);
		line-height: 1.1;
		overflow-wrap: anywhere;
	}

	.meta {
		display: flex;
		flex-wrap: wrap;
		gap: 8px 18px;
		margin: 0 0 22px;
		font-size: var(--fs-15);
		color: var(--text-2);
	}

	.meta span {
		display: flex;
		align-items: center;
		gap: 7px;
		color: var(--text-4);
	}

	.meta :global(.source) {
		color: var(--text-4);
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 10px;
		margin-bottom: 26px;
	}

	/* Two equal halves; at a large phone text size the basis (in em) outgrows
	   half the row and they stack instead of squeezing their labels. */
	.plan,
	.cook {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 8px;
		flex: 1 1 8.5em;
		padding: 14px;
		/* The dark one needs its hairline; the sage one an invisible match, so the
		   two stay the same height when they stack. */
		border: 1.5px solid transparent;
		border-radius: var(--r-input);
		box-shadow: var(--shadow-button);
		font-size: var(--fs-17);
		font-weight: 700;
		text-align: center;
	}

	.plan {
		background: var(--sage);
		color: var(--on-sage);
	}

	/* The dark button of the mockup's "Start cook mode", moved up beside the plan. */
	.cook {
		border-color: var(--btn-dark-border);
		background: var(--btn-dark);
		color: var(--btn-dark-text);
		text-decoration: none;
	}

	.section-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		margin-bottom: 12px;
	}

	h2 {
		font-size: var(--fs-20);
	}

	/* The only way to the picker here, so it needs a thumb's target — but not a
	   third button competing with the two above: sage text with the basket, its
	   box 44px tall and a little wider than the words, pulled back by negative
	   margins so the heading row keeps its height and the text its edge (→ #345). */
	.add-list {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		flex-shrink: 0;
		min-height: 44px;
		margin: -10px -8px -10px 0;
		padding: 0 8px;
		border-radius: var(--r-input);
		font-size: var(--fs-15);
		font-weight: 700;
		color: var(--sage);
	}

	.ingredients {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	/* A part of the dish over its ingredients and its steps [V1] [V2]. */
	.part {
		margin: 18px 4px 8px;
		font-family: var(--font-display);
		font-size: var(--fs-18);
		font-weight: 600;
	}

	.steps-head + .part,
	.steps + .part {
		margin-top: 0;
	}

	.steps-head {
		margin: 26px 0 14px;
	}

	.steps {
		margin: 0 0 24px;
		padding: 0;
		list-style: none;
	}

	.no-steps {
		margin: 26px 0 0;
		font-size: var(--fs-16);
		line-height: 1.5;
		color: var(--text-4);
	}
</style>
