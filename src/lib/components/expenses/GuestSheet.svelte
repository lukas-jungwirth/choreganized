<!--
	One guest [G5] (→ SPEC §11.15): where they stand, their name, "Include in
	new expenses", and removing them once they are settled. Opened from the
	Guests group in Expense settings [G4] and by tapping a guest on the balance
	card [G3].

	The link box: the guest's read-only page, `/g/<token>` (→ SPEC §11.15). The
	sheet asks for the token as it opens, because no other screen carries it, and
	Share link and Copy wait for it, disabled: Safari drops the tap's permission
	to share or copy across a round trip, so a tap may never be what fetches it.
	"Make a new link" replaces it behind one confirm. Share link uses the system
	share sheet where the browser has one, else it copies.

	Each part is a form of its own, posting to `?/updateGuest` or
	`?/removeGuest` on whichever page mounted the sheet. The switch saves as it
	flips; the name saves with its own button, which shows once it changed.
-->
<script lang="ts">
	import { deserialize, enhance } from '$app/forms';
	import Copy from '@lucide/svelte/icons/copy';
	import Link2Off from '@lucide/svelte/icons/link-2-off';
	import Share from '@lucide/svelte/icons/share';
	import UserRoundX from '@lucide/svelte/icons/user-round-x';
	import BottomSheet from '$lib/components/ui/BottomSheet.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import CenterModal from '$lib/components/ui/CenterModal.svelte';
	import TextField from '$lib/components/ui/TextField.svelte';
	import Toggle from '$lib/components/ui/Toggle.svelte';
	import { connection } from '$lib/connection.svelte';
	import { messages } from '$lib/i18n';
	import type { ExpensePerson } from '$lib/server/services/expenses';
	import { DISPLAY_NAME_MAX } from '$lib/utils/household';
	import type { SubmitFunction } from '@sveltejs/kit';
	import { tick, untrack } from 'svelte';

	type Props = {
		guest: ExpensePerson;
		/** Their balance; positive = owed. */
		balance: number;
		currency: string;
		/** "Include in new expenses" only means something under an equal default. */
		equalDefault: boolean;
		/** The running series removing them would stop. */
		series: string[];
		onclose: () => void;
	};

	let { guest, balance, currency, equalDefault, series, onclose }: Props = $props();

	const m = messages();

	let open = $state(true);
	let name = $state(untrack(() => guest.name));
	let includeInNew = $state(untrack(() => guest.includeInNew));
	let confirmOpen = $state(false);
	let submitting = $state(false);
	let error = $state<string | undefined>();
	let includeForm: HTMLFormElement | undefined = $state();
	/** The link's token; null until the server has answered. */
	let token = $state<string | null>(null);
	let loadingLink = $state(false);
	/** Why there is no link yet; a button to ask again stands in for the two. */
	let linkError = $state<string | null>(null);
	/** What the last Share / Copy / new link did, said under the buttons. */
	let linkStatus = $state<'copied' | 'renewed' | null>(null);
	/** Neither share nor copy was allowed: the link, to copy by hand. */
	let manual = $state<string | null>(null);
	let renewOpen = $state(false);
	let sharing = $state(false);

	$effect(() => {
		if (!open) onclose();
	});

	// Have the link ready before anyone taps Share link (see the top comment).
	$effect(() => void untrack(loadLink));

	const amount = $derived(m.expenses.money(Math.abs(balance), currency));
	const renamed = $derived(name.trim() !== '' && name.trim() !== guest.name);
	const settled = $derived(balance === 0);

	const saving: SubmitFunction = () => {
		submitting = true;
		error = undefined;
		return async ({ result, update }) => {
			await update({ reset: false });
			submitting = false;
			if (result.type === 'failure') {
				error = typeof result.data?.error === 'string' ? result.data.error : undefined;
				// The switch shows what is stored, not what failed to be.
				includeInNew = guest.includeInNew;
			}
		};
	};

	/** After `tick` the hidden field says what the switch does. */
	async function saveInclude() {
		await tick();
		if (connection.refuses()) includeInNew = guest.includeInNew;
		else includeForm?.requestSubmit();
	}

	const address = (value: string) => `${location.origin}/g/${value}`;

	async function loadLink() {
		loadingLink = true;
		const answer = await askForToken();
		loadingLink = false;
		token = answer.token ?? null;
		linkError = answer.error ?? null;
	}

	async function askForToken(): Promise<{ token?: string; error?: string }> {
		const body = new FormData();
		body.set('guestId', guest.id);
		try {
			const response = await fetch('?/guestLink', {
				method: 'POST',
				body,
				headers: { 'x-sveltekit-action': 'true' }
			});
			const result = deserialize(await response.text());
			if (result.type === 'success' && typeof result.data?.token === 'string') {
				return { token: result.data.token };
			}
			if (result.type === 'failure' && typeof result.data?.error === 'string') {
				return { error: result.data.error };
			}
		} catch {
			// No connection. Said like everything else that went wrong.
		}
		return { error: m.expenses.guests.link.failed };
	}

	async function copyLink() {
		if (!token) return;
		manual = null;
		linkStatus = null;
		try {
			await navigator.clipboard.writeText(address(token));
			linkStatus = 'copied';
		} catch {
			// A browser that doesn't allow it: the link is there to copy by hand.
			manual = address(token);
		}
	}

	async function shareLink() {
		if (!token) return;
		if (typeof navigator.share !== 'function') return copyLink();
		manual = null;
		linkStatus = null;
		// Busy until the system sheet is gone: a second tap while it is up would
		// be refused and wrongly fall back to "Link copied".
		sharing = true;
		try {
			// Nothing awaited before this: it has to happen inside the tap.
			await navigator.share({ text: m.expenses.guests.link.shareText, url: address(token) });
		} catch (cause) {
			// Closing the share sheet is no failure; anything else falls back to copying.
			if ((cause as Error)?.name !== 'AbortError') await copyLink();
		} finally {
			sharing = false;
		}
	}

	const renewing: SubmitFunction = () => {
		submitting = true;
		error = undefined;
		return async ({ result, update }) => {
			await update({ reset: false });
			submitting = false;
			if (result.type === 'failure') {
				error = typeof result.data?.error === 'string' ? result.data.error : undefined;
				return;
			}
			if (result.type === 'success' && typeof result.data?.token === 'string') {
				token = result.data.token;
				manual = null;
				linkStatus = 'renewed';
				renewOpen = false;
			}
		};
	};

	const removing: SubmitFunction = () => {
		submitting = true;
		error = undefined;
		return async ({ result, update }) => {
			await update({ reset: false });
			submitting = false;
			if (result.type === 'failure') {
				error = typeof result.data?.error === 'string' ? result.data.error : undefined;
				return;
			}
			if (result.type === 'success') {
				confirmOpen = false;
				open = false;
			}
		};
	};
</script>

<BottomSheet bind:open title={guest.name} subtitle={m.expenses.guests.subtitle(balance, amount)}>
	<form method="POST" action="?/updateGuest" class="name" use:enhance={saving}>
		<input type="hidden" name="guestId" value={guest.id} />
		<TextField
			label={m.expenses.guests.name}
			name="name"
			bind:value={name}
			maxlength={DISPLAY_NAME_MAX}
			autocomplete="off"
			autocapitalize="words"
			required
		/>
		{#if renamed}
			<Button type="submit" variant="secondary" disabled={submitting}>
				{m.expenses.guests.saveName}
			</Button>
		{/if}
	</form>

	<form
		method="POST"
		action="?/updateGuest"
		class="row"
		class:disabled={!equalDefault}
		bind:this={includeForm}
		use:enhance={saving}
	>
		<input type="hidden" name="guestId" value={guest.id} />
		<input type="hidden" name="includeInNew" value={includeInNew ? 'on' : 'off'} />
		<span class="row-text">
			<span class="row-label">{m.expenses.guests.includeInNew}</span>
			<span class="row-detail">
				{equalDefault ? m.expenses.guests.includeInNewDetail : m.expenses.guests.includeOnlyEqual}
			</span>
		</span>
		<Toggle
			label={m.expenses.guests.includeInNew}
			bind:checked={includeInNew}
			disabled={!equalDefault || submitting}
			onchange={saveInclude}
		/>
	</form>

	<section class="link" aria-labelledby="{guest.id}-link">
		<h3 class="link-title" id="{guest.id}-link">{m.expenses.guests.page(guest.name)}</h3>
		<p class="link-about">{m.expenses.guests.link.about}</p>
		{#if linkError}
			<p class="link-error" role="alert">{linkError}</p>
			<Button
				type="button"
				variant="secondary"
				data-online-only
				disabled={loadingLink}
				onclick={loadLink}
			>
				{m.expenses.guests.link.retry}
			</Button>
		{:else}
			<div class="pair" aria-busy={loadingLink}>
				<Button type="button" data-online-only disabled={!token || sharing} onclick={shareLink}>
					<Share size={18} strokeWidth={2} aria-hidden="true" />
					{m.expenses.guests.link.share}
				</Button>
				<Button
					type="button"
					variant="secondary"
					data-online-only
					disabled={!token || sharing}
					onclick={copyLink}
				>
					<Copy size={18} strokeWidth={2} aria-hidden="true" />
					{m.expenses.guests.link.copy}
				</Button>
			</div>
		{/if}
		{#if linkStatus}
			<p class="link-status" role="status">
				{linkStatus === 'copied' ? m.expenses.guests.link.copied : m.expenses.guests.link.renewed}
			</p>
		{/if}
		{#if manual}
			<label class="manual">
				<span>{m.expenses.guests.link.manual}</span>
				<input readonly value={manual} onfocus={(event) => event.currentTarget.select()} />
			</label>
		{/if}
		{#if !linkError}
			<button
				type="button"
				class="renew"
				disabled={!token}
				onclick={() => {
					error = undefined;
					renewOpen = true;
				}}
			>
				{m.expenses.guests.link.renew}
			</button>
		{/if}
	</section>

	{#if error && !confirmOpen && !renewOpen}<p class="error" role="alert">{error}</p>{/if}

	<button
		type="button"
		class="remove"
		disabled={!settled}
		onclick={() => {
			error = undefined;
			confirmOpen = true;
		}}
	>
		{m.expenses.guests.remove}
	</button>
	{#if !settled}
		<p class="caption">{m.expenses.guests.removeWhenSettled(guest.name)}</p>
	{/if}

	<CenterModal bind:open={renewOpen} label={m.expenses.guests.link.renew} dismissible={false}>
		<div class="well calm" aria-hidden="true"><Link2Off size={26} strokeWidth={1.9} /></div>
		<h3>{m.expenses.guests.link.renewConfirm}</h3>
		<p class="copy">{m.expenses.guests.link.renewCopy}</p>
		{#if error}<p class="error">{error}</p>{/if}
		<form method="POST" action="?/renewGuestLink" use:enhance={renewing}>
			<input type="hidden" name="guestId" value={guest.id} />
			<Button type="submit" disabled={submitting}>{m.expenses.guests.link.renew}</Button>
		</form>
		<button type="button" class="plain-cancel" onclick={() => (renewOpen = false)}>
			{m.common.cancel}
		</button>
	</CenterModal>

	<CenterModal bind:open={confirmOpen} label={m.expenses.guests.remove} dismissible={false}>
		<div class="well" aria-hidden="true"><UserRoundX size={26} strokeWidth={1.9} /></div>
		<h3>{m.expenses.guests.removeConfirm(guest.name)}</h3>
		<p class="copy">{m.expenses.guests.removeCopy}</p>
		{#if series.length > 0}<p class="series">{m.expenses.leaveSeries(series)}</p>{/if}
		{#if error}<p class="error">{error}</p>{/if}
		<form method="POST" action="?/removeGuest" use:enhance={removing}>
			<input type="hidden" name="guestId" value={guest.id} />
			<Button type="submit" variant="danger" disabled={submitting}>
				{m.expenses.guests.remove}
			</Button>
		</form>
		<button type="button" class="plain-cancel" onclick={() => (confirmOpen = false)}>
			{m.common.cancel}
		</button>
	</CenterModal>
</BottomSheet>

<style>
	.name {
		display: flex;
		flex-direction: column;
		gap: 10px;
		--input-surface: var(--field);
	}

	.row {
		display: flex;
		align-items: center;
		gap: 12px;
		margin-top: 14px;
		padding: 14px 16px;
		border: 1px solid var(--border);
		border-radius: var(--r-block);
	}

	.row-text {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}

	.row-label {
		font-size: var(--fs-16);
		font-weight: 600;
		color: var(--ink);
	}

	.row-detail {
		font-size: var(--fs-15);
		color: var(--text-4);
	}

	.disabled .row-label {
		color: var(--text-4);
	}

	/* The link box [G5]: the guest's page, on the field colour. */
	.link {
		margin-top: 18px;
		padding: 14px 16px;
		border-radius: var(--r-block);
		background: var(--field);
	}

	.link-title {
		margin: 0;
		font-family: var(--font-body);
		font-size: var(--fs-16);
		font-weight: 600;
		color: var(--ink);
	}

	.link-about {
		margin: 2px 0 12px;
		font-size: var(--fs-15);
		line-height: 1.4;
		color: var(--text-4);
	}

	.pair {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}

	/* Side by side [G5], Share the wide one; at a large text size Copy wraps under it. */
	.link .pair > :global(*) {
		width: auto;
	}

	.link .pair > :global(:first-child) {
		flex: 1 1 auto;
	}

	.link .pair > :global(:last-child) {
		flex: 1 0 auto;
		max-width: max-content;
		padding-inline: 18px;
	}

	.link-status {
		margin: 10px 0 0;
		font-size: var(--fs-15);
		font-weight: 600;
		color: var(--sage-deep);
	}

	.manual {
		display: flex;
		flex-direction: column;
		gap: 6px;
		margin-top: 10px;
		font-size: var(--fs-14);
		color: var(--text-4);
	}

	.manual input {
		width: 100%;
		padding: 10px 12px;
		border: 1px solid var(--border);
		border-radius: var(--r-input);
		background: var(--card);
		font-size: var(--fs-16);
		color: var(--ink);
	}

	.renew {
		display: block;
		margin-top: 18px;
		padding: 4px 0;
		font-size: var(--fs-15);
		font-weight: 600;
		color: var(--text-3);
	}

	.renew:disabled {
		color: var(--text-disabled);
	}

	.link-error {
		margin: 0 0 12px;
		font-size: var(--fs-15);
		line-height: 1.4;
		color: var(--danger-deep);
	}

	.well.calm {
		background: var(--sage-tint);
		color: var(--sage);
	}

	.remove {
		display: block;
		width: 100%;
		margin-top: 18px;
		padding: 10px 6px;
		font-size: var(--fs-16);
		font-weight: 600;
		text-align: center;
		color: var(--danger);
	}

	.remove:disabled {
		color: var(--text-disabled);
		cursor: default;
	}

	.caption {
		margin: 0 4px;
		font-size: var(--fs-14);
		line-height: 1.45;
		text-align: center;
		color: var(--text-4);
	}

	.error {
		margin: 12px 0 0;
		font-size: var(--fs-15);
		color: var(--danger);
	}

	.well {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 60px;
		height: 60px;
		margin: 0 auto 18px;
		border-radius: 50%;
		background: var(--danger-tint);
		color: var(--danger);
	}

	h3 {
		margin-bottom: 10px;
		font-size: var(--fs-24);
		overflow-wrap: anywhere;
	}

	.copy {
		margin: 0 0 20px;
		font-size: var(--fs-16);
		line-height: 1.5;
		color: var(--text-4);
	}

	.series {
		margin: -6px 0 16px;
		font-size: var(--fs-15);
		line-height: 1.45;
		text-align: center;
		color: var(--text-3);
	}

	.plain-cancel {
		width: 100%;
		padding: 13px;
		font-size: var(--fs-17);
		font-weight: 700;
		color: var(--text-2);
	}
</style>
