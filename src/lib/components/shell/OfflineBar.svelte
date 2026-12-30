<!--
	"Offline, as of 14:32": the line on top of every screen while the server can't
	be reached (→ SPEC §8, DECISIONS #368). What is below it is real but may be
	out of date, and this is what says so, so it stays for as long as that is true.

	In the flow rather than floating: it must not cover the list it is about.
	Cook mode puts it under its own header, on its own surface.
-->
<script lang="ts">
	import { announceWhen } from '$lib/announce.svelte';
	import { connection } from '$lib/connection.svelte';
	import { messages } from '$lib/i18n';
	import { formatTimeIn, toCalendarDate, todayIn } from '$lib/utils/dates';
	import CloudOff from '@lucide/svelte/icons/cloud-off';

	type Props = {
		timezone: string;
		tone?: 'page' | 'cook';
	};

	let { timezone, tone = 'page' }: Props = $props();

	const m = messages();

	const text = $derived.by(() => {
		if (connection.asOf === null) return m.offline.bar;
		const at = new Date(connection.asOf);
		return m.offline.barAsOf(
			formatTimeIn(at, timezone),
			toCalendarDate(at, timezone),
			todayIn(timezone)
		);
	});

	announceWhen(() => (connection.offline ? text : null));
</script>

{#if connection.offline}
	<p class="bar {tone}">
		<CloudOff size={17} strokeWidth={2} aria-hidden="true" />
		<span>{text}</span>
	</p>
{/if}

<style>
	.bar {
		display: flex;
		flex: none;
		align-items: center;
		justify-content: center;
		gap: 9px;
		margin: 0 0 12px;
		padding: 9px 14px;
		border-radius: var(--r-input);
		font-size: var(--fs-15);
		font-weight: 600;
	}

	.bar :global(svg) {
		flex: none;
	}

	.page {
		background: var(--sunken-2);
		color: var(--text-3);
	}

	.cook {
		margin: 14px 24px 0;
		background: var(--cook-surface);
		color: var(--cook-muted);
	}
</style>
