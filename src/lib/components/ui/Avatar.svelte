<!--
	Member avatar: initial on the member's colour. `empty` renders the dashed
	placeholder used for "Anyone" tasks and the waiting-for-a-housemate row.
	`guest` is someone outside the household in Expenses (→ SPEC §11.15) [G1]:
	a disc tinted with their colour, the letter and a ring in it, so a guest is
	never mistaken for a housemate.
	`hat` puts a party hat on it, for the day it is their birthday (→ SPEC §15).
	Sizes are the design's: 20 · 26 · 32 · 36 · 44 · 52.
-->
<script lang="ts">
	import PartyHat from './PartyHat.svelte';
	import type { Snippet } from 'svelte';

	type Props = {
		name?: string;
		color?: string;
		size?: number;
		empty?: boolean;
		/** A guest in Expenses: outlined rather than filled [G1]. */
		guest?: boolean;
		/** A party hat: it's their birthday today. */
		hat?: boolean;
		/** Adds the paper ring used when avatars overlap or sit on cards. */
		ring?: boolean;
		/** What the ring cuts out of: the screen by default, `--card` on a card. */
		ringColor?: string;
		/** Icon for the empty variant, e.g. the + on "waiting to join" [5d]. */
		children?: Snippet;
	};

	let {
		name = '',
		color = 'var(--member-sage)',
		size = 36,
		empty = false,
		guest = false,
		hat = false,
		ring = false,
		ringColor = 'var(--bg)',
		children
	}: Props = $props();

	// Spread, not charAt: display names are free text, and charAt(0) would hand
	// back half a surrogate pair for a name that starts with an emoji.
	const initial = $derived(([...name.trim()][0] ?? '').toUpperCase());
</script>

<span
	class="avatar"
	class:empty
	class:guest
	class:hatted={hat}
	class:ring
	style:--avatar-size="{size}px"
	style:--avatar-color={color}
	style:--avatar-ring={ringColor}
	style:--avatar-ring-width={size >= 32 ? '2.5px' : '2px'}
	aria-hidden="true"
>
	{#if empty}{@render children?.()}{:else}{initial}{/if}
	{#if hat}<PartyHat class="hat" />{/if}
</span>

<style>
	.avatar {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		flex: none;
		width: var(--avatar-size);
		height: var(--avatar-size);
		border-radius: 50%;
		background: var(--avatar-color);
		/* The fill is a member's colour, which doesn't lift in dark mode — so the
		   initial stays white in both themes (→ app.css `--on-member`). */
		color: var(--on-member);
		font-size: calc(var(--avatar-size) * 0.38);
		font-weight: 700;
		line-height: 1;
		user-select: none;
	}

	.ring {
		box-shadow: 0 0 0 var(--avatar-ring-width) var(--avatar-ring);
	}

	.hatted {
		position: relative;
	}

	/* Off to one side and tilted, over the top of the disc: centred and upright
	   it reads as a traffic cone. */
	.avatar :global(.hat) {
		position: absolute;
		bottom: 82%;
		left: 39%;
		width: 54%;
		height: auto;
		transform: rotate(14deg);
		transform-origin: bottom center;
	}

	/* The guest's own colour carries the letter and the ring, on a tint of it
	   over the card, so the disc reads in both themes. */
	.guest {
		background: color-mix(in srgb, var(--avatar-color) 16%, var(--card));
		color: color-mix(in srgb, var(--avatar-color) 55%, var(--ink));
		box-shadow: inset 0 0 0 1.5px var(--avatar-color);
	}

	.guest.ring {
		box-shadow:
			inset 0 0 0 1.5px var(--avatar-color),
			0 0 0 var(--avatar-ring-width) var(--avatar-ring);
	}

	.empty {
		background: var(--divider);
		border: 1.5px dashed var(--border-dashed);
		color: var(--text-disabled);
	}
</style>
