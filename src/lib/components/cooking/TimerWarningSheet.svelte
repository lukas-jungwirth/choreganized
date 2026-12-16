<!--
	"Your timer is running" — what a started timer can and can't promise (→ SPEC
	§4.6, DECISIONS #360, #363, sketch design/sketches/timer-warning.html). It opens
	over a timer that is already counting, so nobody waits for it, and the title
	says so because the sheet covers the ring.

	The same list on every phone: only the open app is sure enough to promise,
	even where a track often rings a locked one (→ `alarm-track.ts`).

	Only the button keeps the tick. Swiping the sheet away says "not now", which
	is not the same as "never again".
-->
<script lang="ts">
	import { env } from '$env/dynamic/public';
	import BottomSheet from '$lib/components/ui/BottomSheet.svelte';
	import { messages } from '$lib/i18n';
	import { readPushState } from '$lib/push-client';
	import { dismissTimerWarning } from '$lib/timer-warning';
	import BellOff from '@lucide/svelte/icons/bell-off';
	import BellRing from '@lucide/svelte/icons/bell-ring';
	import Check from '@lucide/svelte/icons/check';
	import LayoutGrid from '@lucide/svelte/icons/layout-grid';
	import Lock from '@lucide/svelte/icons/lock';
	import Smartphone from '@lucide/svelte/icons/smartphone';
	import SquarePlay from '@lucide/svelte/icons/square-play';
	import SquareX from '@lucide/svelte/icons/square-x';

	type Props = {
		onclose: () => void;
	};

	let { onclose }: Props = $props();

	const m = messages();

	const { cases } = m.cooking.cook.warning;

	const RINGS = [{ icon: Smartphone, text: cases.open }];
	const SILENT = [
		{ icon: Lock, text: cases.locked },
		{ icon: LayoutGrid, text: cases.otherApp },
		{ icon: SquarePlay, text: cases.media },
		{ icon: SquareX, text: cases.closed }
	];

	let open = $state(true);
	let never = $state(false);
	/** Whether this device gets the notification. Where it doesn't, the sheet promises none. */
	let notified = $state(false);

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

{#snippet lines(list: typeof SILENT)}
	<ul>
		{#each list as { icon: Icon, text } (text)}
			<li>
				<Icon size={20} strokeWidth={2} aria-hidden="true" />
				{text}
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
		{@render lines(RINGS)}
	</section>

	<section class="silent">
		<h3>
			<BellOff size={17} strokeWidth={2.2} aria-hidden="true" />{m.cooking.cook.warning.silent}
		</h3>
		{@render lines(SILENT)}
		{#if notified}<p class="then">{m.cooking.cook.warning.notified}</p>{/if}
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
