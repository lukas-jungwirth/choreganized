<!--
	The celebration [4d], as the sketch's [R2] (design/sketches/task-done-sheet.html,
	→ SPEC §5.4, DECISIONS #349). The raccoon stands on the card's top edge and
	holds up the ticked list; under it: well done, the points, who did it, and
	when the task comes round again (a recurring one hasn't disappeared, it has
	moved). Two ways out, and they are told apart: **Done** closes, **Undo**
	puts the due date, the assignee, the reminder flags and, for a one-off, the
	whole task row back (→ services/tasks.ts).

	No confetti: the design celebrates with words and a raccoon.

	It is also where the credit is corrected (→ DECISIONS #277). The tick
	credited one person; the row of faces says who it really was. Tap a face on
	and the points are shared, tap one off and they are not. Every tap posts
	`?/doers` and the whole modal redraws from the answer, so the points and the
	next turn can't disagree with what was saved.
-->
<script lang="ts">
	import { enhance } from '$app/forms';
	import Avatar from '$lib/components/ui/Avatar.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import CenterModal from '$lib/components/ui/CenterModal.svelte';
	import Mascot from '$lib/components/ui/Mascot.svelte';
	import { messages } from '$lib/i18n';
	import type { HouseholdMember } from '$lib/server/services/household';
	import type { CompletionResult } from '$lib/server/services/tasks';
	import type { SubmitFunction } from '@sveltejs/kit';
	import Calendar from '@lucide/svelte/icons/calendar';
	import Check from '@lucide/svelte/icons/check';
	import Star from '@lucide/svelte/icons/star';
	import Undo2 from '@lucide/svelte/icons/undo-2';

	type Props = {
		/** What the tick logged. The faces can replace it while the modal is up. */
		completion: CompletionResult;
		/** The household, in join order: one face each. */
		members: HouseholdMember[];
		currentMemberId: string;
		onclose: () => void;
	};

	let { completion: logged, members, currentMemberId, onclose }: Props = $props();

	const m = messages();

	let open = $state(true);
	let submitting = $state(false);
	/** The answer to the last change of faces; until then, what the tick logged. */
	let changed = $state<{ completion: CompletionResult } | null>(null);
	const completion = $derived(changed?.completion ?? logged);

	const doerIds = $derived(completion.doers.map((doer) => doer.id));
	const together = $derived(completion.doers.length > 1);

	const title = $derived.by(() => {
		const names = completion.doers.map((doer) => doer.displayName);
		return together
			? m.tasks.done.niceWorkTogether(names, doerIds.includes(currentMemberId))
			: m.tasks.done.niceWork(names[0] ?? '');
	});

	const points = $derived(
		together ? m.tasks.done.pointsEach(completion.points) : m.tasks.done.points(completion.points)
	);

	/** The doers after a tap on `memberId`: in if they were out, out if they were in. */
	function toggled(memberId: string): string[] {
		return doerIds.includes(memberId)
			? doerIds.filter((id) => id !== memberId)
			: [...doerIds, memberId];
	}

	/**
	 * The faces are never `disabled`: that would drop the keyboard's focus out of
	 * the row on every tap, and hide the last face from a screen reader
	 * altogether. They are `aria-disabled` and the tap is refused here instead
	 * (→ DECISIONS #280). With no JavaScript the server refuses the same two.
	 */
	const change: SubmitFunction = ({ formData, cancel }) => {
		// A second tap while the first is on its way, or the last face tapped off.
		if (submitting || formData.getAll('memberId').length === 0) {
			cancel();
			return;
		}
		submitting = true;
		error = undefined;

		return async ({ result, update }) => {
			// The list behind the modal moves too: the next turn may have changed.
			await update({ reset: false });
			submitting = false;

			if (result.type === 'success' && result.data?.completed) {
				changed = result.data.completed as NonNullable<typeof changed>;
				return;
			}
			if (result.type === 'failure') {
				error = typeof result.data?.error === 'string' ? result.data.error : m.tasks.done.whoFailed;
			}
		};
	};
	/** What the last tap was refused with, a face's or Undo's. */
	let error = $state<string | undefined>();

	$effect(() => {
		if (!open) onclose();
	});

	/** "Due again 15 Dec · Lukas": when it comes round, and whose it is then. */
	const due = $derived(
		completion.nextDueDate
			? m.tasks.done.nextDue(m.date.short(completion.nextDueDate), completion.nextAssigneeName)
			: null
	);
</script>

<CenterModal bind:open label={m.tasks.done.label} bare>
	<div class="stage">
		<Mascot name="task-done" height={148} class="raccoon" />

		<div class="card">
			<h2>{title}</h2>
			<p class="what">{completion.taskName}</p>

			<p class="points">
				<Star size={18} strokeWidth={2} aria-hidden="true" />{points}
			</p>

			<!-- A tap on a face redraws the lines above without moving focus, so a
				 screen reader would hear nothing: this says what the tap came to.
				 Empty until then, because opening the dialog already reads it. -->
			<p class="sr-only" role="status">
				{#if changed}
					<span>{title}</span>
					<span>{points}</span>
					{#if due}<span>{due}</span>{/if}
				{/if}
			</p>

			<!-- Who did it. One small form per face: each posts the doers as they
				 would be after that tap, so it works the same with no JavaScript.
				 Alone in the household there is nobody to share with, and no row. -->
			{#if members.length > 1}
				<div class="who" role="group" aria-labelledby="who-label">
					<p class="who-label" id="who-label">{m.tasks.done.who}</p>
					<div class="faces" class:many={members.length > 5}>
						{#each members as member (member.id)}
							{@const on = doerIds.includes(member.id)}
							{@const next = toggled(member.id)}
							<form method="POST" action="?/doers" use:enhance={change}>
								<input type="hidden" name="completionId" value={completion.completionId} />
								<input type="hidden" name="snapshot" value={JSON.stringify(completion.snapshot)} />
								{#each next as id (id)}
									<input type="hidden" name="memberId" value={id} />
								{/each}
								<!-- The last face stays: a completion is always somebody's.
									 Taking it back altogether is what Undo is for, and the
									 face says so. Its name is the word under it ("You" for
									 the reader), so what is heard is what is seen. -->
								<button
									type="submit"
									class="face"
									aria-pressed={on}
									aria-disabled={next.length === 0}
									aria-describedby={next.length === 0 ? 'who-last' : undefined}
								>
									<span class="disc" aria-hidden="true">
										<Avatar name={member.displayName} color={member.color} size={38} />
										<span class="tick"><Check size={11} strokeWidth={3.4} /></span>
									</span>
									<span class="name">
										{member.id === currentMemberId ? m.tasks.done.whoYou : member.displayName}
									</span>
								</button>
							</form>
						{/each}
					</div>
					<p id="who-last" class="sr-only">{m.tasks.done.whoLast}</p>
				</div>
			{/if}

			{#if due}
				<p class="due">
					<Calendar size={15} strokeWidth={2} aria-hidden="true" /><span>{due}</span>
				</p>
			{/if}

			<!-- Either form's rejection, outside both so it belongs to neither. -->
			{#if error}<p class="error" role="alert">{error}</p>{/if}

			<Button type="button" onclick={() => (open = false)}>{m.tasks.done.close}</Button>

			<form
				method="POST"
				action="?/undo"
				use:enhance={() => {
					submitting = true;
					error = undefined;
					return async ({ result, update }) => {
						await update({ reset: false });
						submitting = false;
						// A rejected undo keeps the modal — and the points it is offering
						// to take back — on screen, rather than closing as if it had worked.
						if (result.type === 'failure') {
							error =
								typeof result.data?.error === 'string'
									? result.data.error
									: m.tasks.done.undoFailed;
							return;
						}
						open = false;
					};
				}}
			>
				<input type="hidden" name="completionId" value={completion.completionId} />
				<!-- Everything needed to put the world back, straight from the response
					 that opened this modal (→ services/tasks.ts `TaskSnapshot`). -->
				<input type="hidden" name="snapshot" value={JSON.stringify(completion.snapshot)} />
				<button type="submit" class="undo" disabled={submitting}>
					<Undo2 size={15} strokeWidth={2.2} aria-hidden="true" />{m.tasks.done.undo}
				</button>
			</form>
		</div>
	</div>
</CenterModal>

<style>
	/* The modal is `bare`: the raccoon stands above the card, so the white
	   surface is drawn here and not by the panel, which would clip it. */
	.stage {
		display: flex;
		flex-direction: column;
		align-items: center;
	}

	/* Perched: the card hides its bottom 2px (→ DECISIONS #213). It takes the
	   height the card leaves in the panel's 88dvh, so a shorter phone gets a
	   smaller raccoon rather than a pop-up that scrolls; under 80px it would be
	   a smudge, so a phone that short gets the card alone. */
	.stage :global(.raccoon) {
		width: auto;
		height: clamp(80px, calc(88dvh - 580px), 148px);
		margin-bottom: -2px;
	}

	@media (max-height: 750px) {
		.stage :global(.raccoon) {
			display: none;
		}
	}

	.card {
		position: relative;
		align-self: stretch;
		padding: 26px 22px 12px;
		border-radius: var(--r-sheet);
		background: var(--card);
		box-shadow: var(--shadow-modal);
	}

	h2 {
		margin-bottom: 6px;
		font-size: var(--fs-28);
		overflow-wrap: anywhere;
	}

	.what {
		margin: 0 0 16px;
		font-size: var(--fs-16);
		color: var(--text-4);
		overflow-wrap: anywhere;
	}

	.points {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		margin: 0 0 18px;
		padding: 10px 20px;
		border-radius: var(--r-chip);
		background: var(--sage-tint);
		font-size: var(--fs-20);
		font-weight: 700;
		color: var(--sage-deep);
	}

	.points :global(svg) {
		color: var(--sage);
	}

	/* The row of faces. Up to 76px each, so a name has room in a small household;
	   five still share one line of the 390px modal. */
	.who {
		margin-bottom: 16px;
	}

	.who-label {
		margin: 0 0 10px;
		font-size: var(--fs-14);
		font-weight: 600;
		color: var(--text-4);
	}

	.faces {
		display: flex;
		justify-content: center;
	}

	.faces form {
		flex: 0 1 76px;
		min-width: 0;
	}

	/* Past five, one row squeezed every name to its first letters: rows of
	   four instead, the last one centred. */
	.faces.many {
		flex-wrap: wrap;
		row-gap: 8px;
	}

	.faces.many form {
		flex: 0 0 25%;
	}

	.face {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 5px;
		width: 100%;
		padding: 3px 0;
		border-radius: 12px;
	}

	/* The ring is drawn around the avatar, in the gap the padding leaves. */
	.disc {
		position: relative;
		display: flex;
		padding: 3px;
		border-radius: 50%;
		box-shadow: inset 0 0 0 2px transparent;
		transition: box-shadow 150ms ease-out;
	}

	.disc :global(.avatar) {
		opacity: 0.32;
		transition: opacity 150ms ease-out;
	}

	.tick {
		position: absolute;
		right: -1px;
		bottom: -1px;
		display: flex;
		align-items: center;
		justify-content: center;
		width: 17px;
		height: 17px;
		border-radius: 50%;
		background: var(--sage);
		box-shadow: 0 0 0 2px var(--card);
		color: var(--on-sage);
		transform: scale(0);
		transition: transform 150ms ease-out;
	}

	.name {
		max-width: 100%;
		overflow: hidden;
		font-size: var(--fs-13);
		font-weight: 500;
		text-overflow: ellipsis;
		white-space: nowrap;
		color: var(--text-5);
	}

	.face[aria-disabled='true'] {
		cursor: default;
	}

	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}

	.face[aria-pressed='true'] .disc {
		box-shadow: inset 0 0 0 2px var(--sage);
	}

	.face[aria-pressed='true'] .disc :global(.avatar) {
		opacity: 1;
	}

	.face[aria-pressed='true'] .tick {
		transform: scale(1);
	}

	.face[aria-pressed='true'] .name {
		font-weight: 700;
		color: var(--ink);
	}

	@media (prefers-reduced-motion: reduce) {
		.disc,
		.disc :global(.avatar),
		.tick {
			transition: none;
		}
	}

	.due {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 7px;
		margin: 0 0 16px;
		font-size: var(--fs-15);
		color: var(--text-4);
	}

	.due :global(svg) {
		flex: none;
	}

	.due span {
		min-width: 0;
		overflow-wrap: anywhere;
	}

	.error {
		margin: 0 0 12px;
		font-size: var(--fs-15);
		color: var(--danger-deep);
	}

	.undo {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 7px;
		min-height: 44px;
		margin-top: 4px;
		padding: 0 16px;
		font-size: var(--fs-16);
		font-weight: 600;
		color: var(--text-4);
	}

	.undo:disabled {
		opacity: 0.55;
	}
</style>
