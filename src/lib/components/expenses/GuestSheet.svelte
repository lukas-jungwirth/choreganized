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
	import { announceWhen } from '$lib/announce.svelte';
	import Copy from '@lucide/svelte/icons/copy';
	import Link2Off from '@lucide/svelte/icons/link-2-off';
	import Share from '@lucide/svelte/icons/share';
	import UserRoundX from '@lucide/svelte/icons/user-round-x';
	import BottomSheet from '$lib/components/ui/BottomSheet.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import ConfirmModal from '$lib/components/ui/ConfirmModal.svelte';
	import FormError from '$lib/components/ui/FormError.svelte';
	import TextField from '$lib/components/ui/TextField.svelte';
	import Toggle from '$lib/components/ui/Toggle.svelte';
	import { connection } from '$lib/connection.svelte';
	import { copier } from '$lib/copy.svelte';
	import { failureMessage, sheetSubmit } from '$lib/form-submit.svelte';
	import { messages } from '$lib/i18n';
	import type { ExpensePerson } from '$lib/server/services/expenses';
	import { DISPLAY_NAME_MAX } from '$lib/utils/household';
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
	let includeForm: HTMLFormElement | undefined = $state();
	/** The link's token; null until the server has answered. */
	let token = $state<string | null>(null);
	let loadingLink = $state(false);
	/** Why there is no link yet; a button to ask again stands in for the two. */
	let linkError = $state<string | null>(null);
	/** Said under the buttons until the link is used again. */
	let linkStatus = $state<'copied' | 'renewed' | null>(null);
	const linkSaid = $derived(
		linkStatus &&
			(linkStatus === 'copied' ? m.expenses.guests.link.copied : m.expenses.guests.link.renewed)
	);
	announceWhen(() => linkSaid);
	const clipboard = copier();
	/** Neither share nor copy was allowed: the link, to copy by hand. */
	let manual = $state<string | null>(null);
	let renewOpen = $state(false);
	let sharing = $state(false);

	// Have the link ready before anyone taps Share link (see the top comment).
	$effect(() => void untrack(loadLink));

	const amount = $derived(m.expenses.money(Math.abs(balance), currency));
	const renamed = $derived(name.trim() !== '' && name.trim() !== guest.name);
	const settled = $derived(balance === 0);

	const saving = sheetSubmit({ said: m.said.saved });
	const renewing = sheetSubmit({
		said: null,
		onsuccess: (data) => {
			if (typeof data.token !== 'string') return;
			token = data.token;
			manual = null;
			linkStatus = 'renewed';
			renewOpen = false;
		}
	});
	const removing = sheetSubmit({
		said: () => m.said.removed(guest.name),
		onsuccess: () => {
			confirmOpen = false;
			open = false;
		}
	});

	// The switch shows what is stored, not what failed to be.
	$effect(() => {
		if (saving.error) includeInNew = untrack(() => guest.includeInNew);
	});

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
			return { error: failureMessage(result, m.expenses.guests.link.failed) };
		} catch {
			// No connection. Said like everything else that went wrong.
			return { error: m.expenses.guests.link.failed };
		}
	}

	async function copyLink() {
		if (!token) return;
		manual = null;
		linkStatus = null;
		if (await clipboard.copy(address(token))) linkStatus = 'copied';
		// A browser that doesn't allow it: the link is there to copy by hand.
		else manual = address(token);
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
</script>

<BottomSheet
	bind:open
	{onclose}
	title={guest.name}
	subtitle={m.expenses.guests.subtitle(balance, amount)}
>
	<form method="POST" action="?/updateGuest" class="name" use:enhance={saving.enhance}>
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
			<Button type="submit" variant="secondary" disabled={saving.busy}>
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
		use:enhance={saving.enhance}
	>
		<input type="hidden" name="guestId" value={guest.id} />
		<input type="hidden" name="includeInNew" value={includeInNew ? 'on' : 'off'} />
		<span class="row-text">
			<span class="row-label">{m.expenses.guests.includeInNew}</span>
			<span class="row-detail" id="{guest.id}-include">
				{equalDefault ? m.expenses.guests.includeInNewDetail : m.expenses.guests.includeOnlyEqual}
			</span>
		</span>
		<Toggle
			label={m.expenses.guests.includeInNew}
			describedby="{guest.id}-include"
			bind:checked={includeInNew}
			disabled={!equalDefault || saving.busy}
			onchange={saveInclude}
		/>
	</form>

	<section class="link" aria-labelledby="{guest.id}-link">
		<h3 class="link-title" id="{guest.id}-link">{m.expenses.guests.page(guest.name)}</h3>
		<p class="link-about">{m.expenses.guests.link.about}</p>
		{#if linkError}
			<FormError message={linkError} margin="0 0 12px" />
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
		{#if linkSaid}<p class="link-status">{linkSaid}</p>{/if}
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
					renewing.clear();
					renewOpen = true;
				}}
			>
				{m.expenses.guests.link.renew}
			</button>
		{/if}
	</section>

	<FormError message={saving.error} margin="12px 0 0" />

	<button
		type="button"
		class="remove"
		disabled={!settled}
		onclick={() => {
			removing.clear();
			confirmOpen = true;
		}}
	>
		{m.expenses.guests.remove}
	</button>
	{#if !settled}
		<p class="caption">{m.expenses.guests.removeWhenSettled(guest.name)}</p>
	{/if}

	<ConfirmModal
		bind:open={renewOpen}
		label={m.expenses.guests.link.renew}
		title={m.expenses.guests.link.renewConfirm}
		copy={m.expenses.guests.link.renewCopy}
		tone="calm"
		confirm={m.expenses.guests.link.renew}
		action="?/renewGuestLink"
		fields={{ guestId: guest.id }}
		enhance={renewing.enhance}
		busy={renewing.busy}
		error={renewing.error}
	>
		{#snippet icon()}<Link2Off size={26} strokeWidth={1.9} />{/snippet}
	</ConfirmModal>

	<ConfirmModal
		bind:open={confirmOpen}
		label={m.expenses.guests.remove}
		title={m.expenses.guests.removeConfirm(guest.name)}
		copy={m.expenses.guests.removeCopy}
		confirm={m.expenses.guests.remove}
		action="?/removeGuest"
		fields={{ guestId: guest.id }}
		enhance={removing.enhance}
		busy={removing.busy}
		error={removing.error}
	>
		{#snippet icon()}<UserRoundX size={26} strokeWidth={1.9} />{/snippet}
		{#if series.length > 0}<p class="series">{m.expenses.leaveSeries(series)}</p>{/if}
	</ConfirmModal>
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

	.series {
		margin: -6px 0 16px;
		font-size: var(--fs-15);
		line-height: 1.45;
		text-align: center;
		color: var(--text-3);
	}
</style>
