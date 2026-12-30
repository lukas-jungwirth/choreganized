<!--
	Why a form was refused, in one line, said aloud as it appears. Draws nothing
	while there is no message, so it can stand in the markup without an `{#if}`.
	Tied to one field? Give it an `id` and the field an `aria-describedby`.
-->
<script lang="ts">
	type Props = {
		message: string | null | undefined;
		id?: string;
		/** A CSS margin: the gap belongs to the place it stands in. */
		margin?: string;
		/** On a tint of its own, where it stands between large blocks. */
		box?: boolean;
	};

	let { message, id, margin = '8px 0 0', box = false }: Props = $props();
</script>

{#if message}
	<p class="error" class:box {id} role="alert" style:margin>{message}</p>
{/if}

<style>
	.error {
		font-size: var(--fs-15);
		color: var(--danger-deep);
	}

	.box {
		padding: 10px 14px;
		border-radius: var(--r-input);
		background: var(--danger-tint);
		color: var(--danger);
	}
</style>
