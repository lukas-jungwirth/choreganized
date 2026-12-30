<!--
	"Enable notifications on this device": the first row of Settings' "This
	device" group [6a], and the real home of the question. The switch per kind of
	notification sits in the group above it, because that one is about what you
	want to hear, once for the account, rather than where it lands
	(→ DECISIONS #130). Who hasn't answered yet is asked in onboarding and by
	Home's card (→ `PushPrompt`, SPEC §1.5b).
-->
<script lang="ts">
	import { env } from '$env/dynamic/public';
	import { announce } from '$lib/announce.svelte';
	import Toggle from '$lib/components/ui/Toggle.svelte';
	import { connection } from '$lib/connection.svelte';
	import { messages } from '$lib/i18n';
	import { disablePush, enablePush, readPushState, type PushState } from '$lib/push-client';
	import { pushPrompt } from '$lib/push-prompt.svelte';

	const m = messages();

	/**
	 * Read here rather than passed in, so the component can be dropped into any
	 * screen (plan 10's Settings) without that screen's `load` knowing about
	 * push. Dynamic, not static: the key is set in Coolify's env at deploy time,
	 * long after `vite build` ran (→ ARCHITECTURE.md "Deployment").
	 */
	const vapidKey = env.PUBLIC_VAPID_PUBLIC_KEY ?? '';

	let pushState = $state<PushState>('loading');
	let busy = $state(false);
	let error = $state<string | null>(null);
	/** The switch's own position: optimistic while in flight, corrected after. */
	let checked = $state(false);

	// Needs a browser: permission and an existing subscription can't be read while
	// rendering on the server.
	$effect(() => {
		void refresh();
	});

	async function refresh() {
		try {
			pushState = await readPushState(vapidKey);
		} catch {
			// A browser that won't even answer the question can't be subscribed.
			pushState = 'unsupported';
		}
		checked = pushState === 'subscribed';
	}

	async function apply(next: boolean) {
		if (busy) return;
		if (connection.refuses()) {
			checked = pushState === 'subscribed';
			return;
		}
		busy = true;
		error = null;

		try {
			pushState = next ? await enablePush(vapidKey) : await disablePush();
			// Switching off lands back in `prompt`, which is the state Home's card
			// asks on — so record it as an answer. Being told "no" in Settings and
			// then asking again on Home is exactly the nagging this is meant to
			// avoid.
			if (!next) pushPrompt.dismiss();
		} catch (failure) {
			error = failure instanceof Error ? failure.message : m.enablePush.failed;
		} finally {
			busy = false;
			// Whatever the browser and the server actually agreed on wins over the
			// position the thumb left the switch in.
			checked = pushState === 'subscribed';
			if (note) announce(note, { urgent: error !== null });
		}
	}

	/** Why the switch isn't the answer — shown only when there's something to say. */
	const note = $derived.by(() => {
		if (error) return error;

		switch (pushState) {
			case 'unsupported':
				return m.enablePush.unsupported;
			case 'unconfigured':
				return m.enablePush.unconfigured;
			case 'denied':
				return m.enablePush.denied;
			case 'subscribed':
				return m.enablePush.subscribed;
			// Nothing is wrong here — the switch is simply off. What still needs
			// saying is that it's off *here*, on this browser, and that turning it
			// on doesn't reach the other one (→ DECISIONS #130).
			case 'prompt':
				return m.enablePush.perDevice;
			default:
				return null;
		}
	});

	const actionable = $derived(pushState === 'prompt' || pushState === 'subscribed');
</script>

<div class="device">
	<div class="row">
		<span class="label">{m.enablePush.row}</span>
		{#if actionable}
			<Toggle bind:checked disabled={busy} label={m.enablePush.toggle} onchange={apply} />
		{:else}
			<span class="status">{pushState === 'loading' ? '…' : m.enablePush.unavailable}</span>
		{/if}
	</div>
	{#if note}<p class="note" class:error>{note}</p>{/if}
</div>

<style>
	/* Padding matches the grouped rows in [6a]; the caller supplies the white
	   block and the dividers between this and its siblings. */
	.row {
		display: flex;
		align-items: center;
		gap: 13px;
		min-height: 52px;
		padding: 12px 16px;
	}

	.label {
		flex: 1;
		font-size: var(--fs-17);
	}

	.status {
		font-size: var(--fs-16);
		color: var(--text-4);
	}

	.note {
		margin: 0;
		padding: 0 16px 14px;
		font-size: var(--fs-14);
		line-height: 1.45;
		color: var(--text-4);
	}

	.note.error {
		color: var(--danger);
	}
</style>
