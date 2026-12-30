<!--
	A label, a line under it and a switch: one row of a `RowGroup`. Settings' rows
	that save themselves (`PrefRow`) and the onboarding step's, which wait for its
	button, are both this.
-->
<script lang="ts">
	import Toggle from '$lib/components/ui/Toggle.svelte';

	type Props = {
		label: string;
		/** What this one actually does, where the label doesn't say. */
		detail?: string;
		checked: boolean;
		/** Set when the switch posts as part of a form. */
		name?: string;
		disabled?: boolean;
		onchange?: (checked: boolean) => void;
	};

	let { label, detail, checked = $bindable(), name, disabled = false, onchange }: Props = $props();

	const id = $props.id();
</script>

<div class="row">
	<span class="copy">
		<span class="label">{label}</span>
		{#if detail}<span class="detail" id="{id}-detail">{detail}</span>{/if}
	</span>
	<Toggle
		{name}
		bind:checked
		{label}
		describedby={detail ? `${id}-detail` : undefined}
		{disabled}
		{onchange}
	/>
</div>

<style>
	.row {
		display: flex;
		align-items: center;
		gap: 13px;
		min-height: 52px;
		padding: 12px 16px;
	}

	.copy {
		flex: 1;
		min-width: 0;
	}

	.label {
		display: block;
		font-size: var(--fs-17);
	}

	.detail {
		display: block;
		margin-top: 2px;
		font-size: var(--fs-14);
		line-height: 1.4;
		color: var(--text-4);
	}
</style>
