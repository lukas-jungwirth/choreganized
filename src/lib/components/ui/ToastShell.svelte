<!--
	The dark pill above the tab bar that says one thing and goes away: the undo
	bar, a housemate's news, a tap refused offline. They share the place, so they
	are one piece of furniture: it must not move a pixel when they swap. Only the
	shell is here, when to come and go belongs to whoever raises it.

	`RichText` is about something a household named: one line, cut where it ends,
	its name bright. A plain string is the app's own sentence and may wrap.
-->
<script lang="ts">
	import { announceWhen } from '$lib/announce.svelte';
	import RichTextLine from '$lib/components/ui/RichText.svelte';
	import type { RichText } from '$lib/i18n/messages/en';
	import type { Snippet } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';

	type Props = HTMLAttributes<HTMLDivElement> & {
		message: RichText | string;
		icon?: Snippet;
		/** After the message: the one button there is. */
		children?: Snippet;
		/**
		 * On top of an open sheet too. A sheet is a modal `<dialog>`, over
		 * everything on the page whatever its `z-index`; only a popover gets there.
		 */
		overSheets?: boolean;
	};

	let { message, icon, children, overSheets = false, ...rest }: Props = $props();

	// From the sheet on top, if one is open: this pill is then out of a screen
	// reader's reach, and a region that arrives with its text is often missed.
	announceWhen(() =>
		typeof message === 'string' ? message : message.map((part) => part.text).join('')
	);

	function raise(node: HTMLElement) {
		// Older browsers have no popovers: then it sits on the page, under a sheet.
		if (overSheets) node.showPopover?.();
	}
</script>

<div
	class="bar"
	class:over={overSheets}
	popover={overSheets ? 'manual' : undefined}
	use:raise
	data-toast
	{...rest}
>
	<div class="row" class:acting={children} class:plain={typeof message === 'string'}>
		{@render icon?.()}
		{#if typeof message === 'string'}
			<span>{message}</span>
		{:else}
			<span class="text"><RichTextLine parts={message} /></span>
		{/if}
		{@render children?.()}
	</div>
</div>

<style>
	/* The tab bar's own framing — pinned to the 480px column, not to the viewport
	   — so bar, dock and tabs line up as one piece of furniture in a desktop
	   window. Above `TimerDock`'s 11, because it is the newer thing to say and
	   the dock is not going anywhere. */
	.bar {
		position: fixed;
		bottom: calc(var(--tabbar-h) + var(--timer-dock-h) + env(safe-area-inset-bottom));
		left: 50%;
		transform: translateX(-50%);
		z-index: 12;
		width: 100%;
		max-width: 480px;
		padding: 0 var(--page-pad) 8px;
		animation: rise 180ms ease-out;
	}

	/* A popover comes centred, bordered and on its own background. */
	.over {
		inset: auto auto calc(var(--tabbar-h) + var(--timer-dock-h) + env(safe-area-inset-bottom)) 50%;
		margin: 0;
		border: 0;
		background: none;
		overflow: visible;
		pointer-events: none;
	}

	.row {
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 10px 16px 10px 14px;
		border-radius: var(--r-sheet);
		background: var(--toast);
		--focus-ring: var(--toast-accent);
		/* The hairline is dark-mode only: on a night screen the pill and the page
		   behind it are both dark, so the edge is what says "this is a separate
		   thing" — in light mode the inversion already does that job, and the token
		   is transparent there.

		   An inset shadow rather than a border, so light mode keeps the exact
		   geometry it had: `* { box-sizing: border-box }` means a 1px border would
		   eat 1px of padding on every side even while invisible. */
		box-shadow:
			inset 0 0 0 1px var(--toast-border),
			var(--shadow-toast);
		font-size: var(--fs-17);
		color: var(--toast-muted);
	}

	/* The button brings its own padding on the right. */
	.acting {
		padding-right: 10px;
	}

	.plain {
		padding: 12px 16px;
	}

	.plain > span {
		color: var(--toast-text);
	}

	.row > :global(svg) {
		flex: none;
	}

	/* One line, always: "Sonnenblumenkerne (geschält) checked off" wrapping would
	   push the bar over the tabs it is supposed to sit above. */
	.text {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
	}

	/* The name is the bright, bold run; "checked off" trails it in the muted
	   tone, the way the sketch weights them. */
	.text :global(strong) {
		font-weight: 700;
		color: var(--toast-text);
	}

	@keyframes rise {
		from {
			opacity: 0;
			transform: translate(-50%, 8px);
		}
		to {
			opacity: 1;
			transform: translate(-50%, 0);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.bar {
			animation: none;
		}
	}
</style>
