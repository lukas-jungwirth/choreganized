<!--
	Why a tap did nothing while offline: the change can't be made now, or the
	screen isn't saved on this phone (→ `$lib/connection.svelte`). The undo
	toast's pill in the undo toast's place, and over it: this is the newer news.

	A popover only for where it puts it: a sheet is a modal `<dialog>`, over
	everything on the page whatever its `z-index`, and a refused Save in a sheet
	has to say so on top of it.
-->
<script lang="ts">
	import { connection } from '$lib/connection.svelte';
	import { messages } from '$lib/i18n';
	import CloudOff from '@lucide/svelte/icons/cloud-off';

	const m = messages();

	function raise(node: HTMLElement) {
		// Older browsers have no popovers: then it sits on the page, under a sheet.
		node.showPopover?.();
	}
</script>

{#if connection.notice}
	<div class="bar" popover="manual" use:raise>
		<p class="row" role="status">
			<CloudOff size={19} strokeWidth={2} aria-hidden="true" />
			<span>{m.offline.refused[connection.notice]}</span>
		</p>
	</div>
{/if}

<style>
	.bar {
		position: fixed;
		/* A popover comes centred, bordered and on its own background. */
		inset: auto;
		margin: 0;
		border: 0;
		background: none;
		overflow: visible;
		bottom: calc(var(--tabbar-h) + var(--timer-dock-h) + env(safe-area-inset-bottom));
		left: 50%;
		transform: translateX(-50%);
		z-index: 12;
		width: 100%;
		max-width: 480px;
		padding: 0 var(--page-pad) 8px;
		pointer-events: none;
		animation: rise 180ms ease-out;
	}

	.row {
		display: flex;
		align-items: center;
		gap: 12px;
		margin: 0;
		padding: 12px 16px;
		border-radius: var(--r-sheet);
		background: var(--toast);
		box-shadow:
			inset 0 0 0 1px var(--toast-border),
			var(--shadow-toast);
		font-size: var(--fs-17);
		color: var(--toast-text);
	}

	.row :global(svg) {
		flex: none;
		color: var(--toast-muted);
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
