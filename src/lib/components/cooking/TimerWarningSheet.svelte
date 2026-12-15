<!--
	"Your timer is running" — what a started timer can and can't promise (→ SPEC
	§4.6, DECISIONS #360, sketch design/sketches/timer-warning.html). It opens
	over a timer that is already counting, so nobody waits for it, and the title
	says so because the sheet covers the ring.

	Only the button keeps the tick. Swiping the sheet away says "not now", which
	is not the same as "never again".
-->
<script lang="ts">
	import { env } from '$env/dynamic/public';
	import BottomSheet from '$lib/components/ui/BottomSheet.svelte';
	import { messages } from '$lib/i18n';
	import { readPushState } from '$lib/push-client';
	import { dismissTimerWarning, timerCases, type TimerCase } from '$lib/timer-warning';
	import ArrowUpFromLine from '@lucide/svelte/icons/arrow-up-from-line';
	import BellOff from '@lucide/svelte/icons/bell-off';
	import BellRing from '@lucide/svelte/icons/bell-ring';
	import Check from '@lucide/svelte/icons/check';
	import LayoutGrid from '@lucide/svelte/icons/layout-grid';
	import Lock from '@lucide/svelte/icons/lock';
	import Smartphone from '@lucide/svelte/icons/smartphone';
	import SquarePlay from '@lucide/svelte/icons/square-play';

	type Props = {
		/** Whether this timer has a track that rings a locked phone (→ `canTrack`). */
		hasTrack: boolean;
		onclose: () => void;
	};

	let { hasTrack, onclose }: Props = $props();

	const m = messages();

	const ICONS = {
		open: Smartphone,
		locked: Lock,
		otherApp: LayoutGrid,
		video: SquarePlay,
		swiped: ArrowUpFromLine
	};

	let open = $state(true);
	let never = $state(false);
	/** Assumed on until the browser answers, so the line doesn't cry wolf first. */
	let notified = $state(true);

	const cases = $derived(timerCases(hasTrack));

	$effect(() => {
		if (!open) onclose();
	});

	$effect(() => {
		readPushState(env.PUBLIC_VAPID_PUBLIC_KEY ?? '').then(
			(state) => (notified = state === 'subscribed'),
			() => (notified = false)
		);
	});

	function understood() {
		if (never) dismissTimerWarning();
		open = false;
	}
</script>

{#snippet lines(list: TimerCase[])}
	<ul>
		{#each list as name (name)}
			{@const Icon = ICONS[name]}
			<li>
				<Icon size={20} strokeWidth={2} aria-hidden="true" />
				{m.cooking.cook.warning.cases[name]}
			</li>
		{/each}
	</ul>
{/snippet}

<BottomSheet
	bind:open
	title={m.cooking.cook.warning.title}
	subtitle={m.cooking.cook.warning.subtitle}
	tone="dark"
>
	<section class="rings">
		<h3>
			<BellRing size={17} strokeWidth={2.2} aria-hidden="true" />{m.cooking.cook.warning.rings}
		</h3>
		{@render lines(cases.rings)}
	</section>

	<section class="silent">
		<h3>
			<BellOff size={17} strokeWidth={2.2} aria-hidden="true" />{m.cooking.cook.warning.silent}
		</h3>
		{@render lines(cases.silent)}
		<p class="then">
			{notified ? m.cooking.cook.warning.notified : m.cooking.cook.warning.notNotified}
		</p>
	</section>

	<p class="tip">{m.cooking.cook.warning.tip}</p>

	<label class="never">
		<input type="checkbox" bind:checked={never} />
		<span class="box" class:on={never}>
			{#if never}<Check size={15} strokeWidth={3.4} aria-hidden="true" />{/if}
		</span>
		{m.cooking.cook.warning.never}
	</label>

	<button type="button" class="understood" onclick={understood}>
		{m.cooking.cook.warning.understood}
	</button>
</BottomSheet>

<style>
	section + section {
		margin-top: 18px;
	}

	h3 {
		display: flex;
		align-items: center;
		gap: 8px;
		margin: 0 0 8px;
		font-family: var(--font-body);
		font-size: var(--fs-15);
		font-weight: 700;
	}

	ul {
		margin: 0;
		padding: 4px 14px;
		border-radius: var(--r-block);
		list-style: none;
	}

	li {
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 10px 0;
		font-size: var(--fs-17);
		font-weight: 500;
		overflow-wrap: anywhere;
	}

	li :global(svg),
	h3 :global(svg) {
		flex: none;
	}

	.rings h3,
	.rings li :global(svg) {
		color: var(--cook-sage-text);
	}

	.rings ul {
		background: var(--cook-sage-tint);
	}

	.silent h3,
	.silent li :global(svg) {
		color: var(--cook-amber);
	}

	.silent ul {
		background: var(--cook-amber-tint);
	}

	.then {
		margin: 8px 0 0;
		font-size: var(--fs-15);
		color: var(--cook-muted);
		text-wrap: pretty;
	}

	.tip {
		margin: 16px 0 0;
		font-size: var(--fs-16);
		color: var(--cook-text-2);
		text-wrap: pretty;
	}

	.never {
		position: relative;
		display: flex;
		align-items: center;
		gap: 12px;
		min-height: 48px;
		margin: 12px 0;
		font-size: var(--fs-17);
		cursor: pointer;
	}

	/* Kept over the whole row, so a screen reader and a finger find the same thing. */
	.never input {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		margin: 0;
		opacity: 0;
		cursor: pointer;
	}

	.never:has(input:focus-visible) {
		border-radius: 10px;
		outline: 2px solid var(--cook-amber);
	}

	.box {
		display: flex;
		align-items: center;
		justify-content: center;
		flex: none;
		width: 24px;
		height: 24px;
		border: 2px solid var(--cook-muted);
		border-radius: 8px;
	}

	.box.on {
		border-color: var(--sage);
		background: var(--sage);
		color: var(--on-sage);
	}

	.understood {
		width: 100%;
		padding: 16px;
		border-radius: var(--r-button);
		background: var(--sage);
		box-shadow: var(--shadow-button);
		font-size: var(--fs-18);
		font-weight: 700;
		color: var(--on-sage);
	}
</style>
