<!--
	"Elisabeth got **Tomatoes**" — a housemate changed the list while you were
	looking at it (→ SPEC §3.1, DECISIONS #135).

	The row has already ticked itself off where it stood, in their colour, which
	is the better signal because it is in the walking order you were reading. This
	is for when that isn't enough: the row is below the fold, or it went into a
	folded-up "{n} bought", or the change was an *add* and there was no row
	of yours to animate at all.

	Deliberately not `UndoBar`, though it has the same shell (→ ui/ToastShell).
	That bar is a way back out of
	something *you* did and it holds a button; this one is somebody else's news
	and there is nothing to press. So: their avatar where the sage circle sits, no
	action, and the page gives the undo bar the slot whenever both want it.
-->
<script lang="ts">
	import Avatar from '$lib/components/ui/Avatar.svelte';
	import ToastShell from '$lib/components/ui/ToastShell.svelte';
	import { messages } from '$lib/i18n';
	import type { LiveNoticeState } from '$lib/live-shopping.svelte';

	type Props = {
		notice: LiveNoticeState;
	};

	let { notice }: Props = $props();

	const m = messages();

	/**
	 * One name reads better than a number, so it is used whenever there is
	 * exactly one thing to name — a second event from the same person while this
	 * is still up rolls both into a count instead (→ `live-shopping.svelte.ts`).
	 */
	const parts = $derived.by(() => {
		const { kind, actor, name, count } = notice;
		if (kind === 'added') {
			return name && count === 1
				? m.shopping.live.added(actor.displayName, name)
				: m.shopping.live.addedMany(actor.displayName, count);
		}
		return name && count === 1
			? m.shopping.live.checked(actor.displayName, name)
			: m.shopping.live.checkedMany(actor.displayName, count);
	});
</script>

<!-- Mounted per notice (the page keys it), so this announces once and says the
	 whole thing. -->
<ToastShell message={parts}>
	{#snippet icon()}
		<Avatar name={notice.actor.displayName} color={notice.actor.color} size={20} />
	{/snippet}
</ToastShell>
