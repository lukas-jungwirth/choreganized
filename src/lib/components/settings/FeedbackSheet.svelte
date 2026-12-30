<!--
	Send feedback [6a] (→ SPEC §6, plan 16) — a bug or an idea, in your own
	words, in whatever language you write in.

	The sheet says what travels with the report *before* it is sent, because
	saying so afterwards isn't saying so. What it doesn't promise is a round trip
	to GitHub: the report is saved the moment this returns, and the copy is made
	on the server's own time (→ DECISIONS #136), so "thanks" is true either way.

	There is no `ui/TextArea` — the app's other two are locally styled for the
	same reason (→ DESIGN-SYSTEM). This one borrows `TextField`'s field/label/
	error shape so a sheet with both in it doesn't read as two design systems.
-->
<script lang="ts">
	import { enhance } from '$app/forms';
	import BottomSheet from '$lib/components/ui/BottomSheet.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import FormError from '$lib/components/ui/FormError.svelte';
	import SegmentedControl from '$lib/components/ui/SegmentedControl.svelte';
	import { sheetSubmit } from '$lib/form-submit.svelte';
	import { messages } from '$lib/i18n';
	import { FEEDBACK_BODY_MAX, type FeedbackKind } from '$lib/utils/feedback';

	type Props = {
		/** The build this report will say it came from (→ `server/version.ts`). */
		versionLabel: string;
		onclose: () => void;
	};

	let { versionLabel, onclose }: Props = $props();

	const m = messages();

	let open = $state(true);
	let kind = $state<FeedbackKind>('bug');
	let body = $state('');
	const submit = sheetSubmit({ onsuccess: () => (open = false) });

	const id = $props.id();

	const kinds = $derived([
		{ value: 'bug', label: m.settings.feedback.bug },
		{ value: 'idea', label: m.settings.feedback.idea }
	]);

	/** The prompt follows the switch: the two kinds want different questions. */
	const placeholder = $derived(
		kind === 'bug' ? m.settings.feedback.bugPlaceholder : m.settings.feedback.ideaPlaceholder
	);
</script>

<BottomSheet
	bind:open
	{onclose}
	title={m.settings.feedback.title}
	eyebrow={m.settings.feedback.eyebrow}
>
	<form method="POST" action="?/sendFeedback" use:enhance={submit.enhance}>
		<SegmentedControl options={kinds} bind:value={kind} label={m.settings.feedback.kindLabel} />

		<!-- The control is a pair of `type="button"`s bound to `kind`; it posts
			 nothing of its own, so the value needs a field to travel in. -->
		<input type="hidden" name="kind" value={kind} />

		<div class="field">
			<label class="label" for={id}>{m.settings.feedback.label}</label>
			<textarea
				{id}
				name="body"
				bind:value={body}
				class:invalid={!!submit.error}
				aria-invalid={submit.error ? 'true' : undefined}
				aria-describedby={submit.error ? `${id}-error` : undefined}
				rows="6"
				{placeholder}
				maxlength={FEEDBACK_BODY_MAX}></textarea>
			<FormError message={submit.error} id="{id}-error" />
		</div>

		<p class="note">{m.settings.feedback.attached(versionLabel)}</p>

		<Button type="submit" disabled={submit.busy || !body.trim()}>
			{submit.busy ? m.settings.feedback.sending : m.settings.feedback.send}
		</Button>
	</form>
</BottomSheet>

<style>
	.field {
		display: flex;
		flex-direction: column;
		margin-top: 18px;
	}

	.label {
		margin-bottom: 8px;
		font-size: var(--fs-13);
		font-weight: 700;
		letter-spacing: 0.1em;
		text-transform: uppercase;
		color: var(--text-5);
	}

	textarea {
		width: 100%;
		padding: 13px 16px;
		border: 1.5px solid transparent;
		border-radius: var(--r-input);
		/* White on the paper background; the sheet sets --input-surface to --field. */
		background: var(--input-surface, var(--card));
		font-family: inherit;
		font-size: var(--fs-17);
		line-height: 1.45;
		color: var(--ink);
		resize: none;
	}

	textarea::placeholder {
		color: var(--text-disabled);
	}

	textarea:focus {
		outline: none;
		border-color: var(--sage);
	}

	.invalid {
		border-color: var(--danger-border);
	}

	.note {
		margin: 12px 2px 22px;
		font-size: var(--fs-14);
		line-height: 1.45;
		color: var(--text-4);
	}
</style>
