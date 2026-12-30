<!--
	A screen's primary action, kept at the bottom of the reading column
	(Lukas, 2026-12-08: "nowhere else there is a button on top right,
	especially not for the primary action"). Sticky rather than fixed: it rides
	at the end of the page's flow, so the last row is never hidden under it,
	and it stays in reach above the tab bar (and the running-timer dock, which
	the shell lifts everything by) while the page scrolls under a soft fade.

	It holds whatever the screen puts in it, usually one full-width `Button`,
	sometimes a quieter second action above it.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';

	type Props = { children: Snippet };

	let { children }: Props = $props();
</script>

<!-- `action-bar` is for the page: it scrolls a focused row clear of it (→ app.css). -->
<div class="bar action-bar">
	{@render children()}
</div>

<style>
	.bar {
		position: sticky;
		bottom: calc(var(--tabbar-h) + var(--timer-dock-h) + env(safe-area-inset-bottom));
		z-index: 4;
		display: flex;
		flex-direction: column;
		gap: 10px;
		margin: 24px calc(var(--page-pad) * -1) 0;
		padding: 18px var(--page-pad) 12px;
		/* The page fades out under it instead of ending on a hard line. */
		background: linear-gradient(to bottom, transparent, var(--bg) 18px);
	}

	/* A very low window: it stays at the end of the page (→ app.css). */
	@media (max-height: 320px) {
		.bar {
			position: static;
		}
	}
</style>
