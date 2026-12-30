<!--
	A settings row that does something rather than leading somewhere [6a]: an icon
	and what it does, centred and coloured. The one that leads is `SettingsRow`.
-->
<script lang="ts">
	import type { Component } from 'svelte';

	type Props = {
		icon: Component<{ size?: number; strokeWidth?: number }>;
		label: string;
		/** `quiet` is a way out, `danger` one that costs something. */
		tone?: 'sage' | 'quiet' | 'danger';
		type?: 'button' | 'submit';
		disabled?: boolean;
		onclick?: () => void;
	};

	let {
		icon: Icon,
		label,
		tone = 'sage',
		type = 'button',
		disabled = false,
		onclick
	}: Props = $props();
</script>

<button {type} class={tone} {disabled} {onclick}>
	<Icon size={17} strokeWidth={1.9} />
	{label}
</button>

<style>
	button {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 9px;
		width: 100%;
		min-height: 52px;
		padding: 12px 16px;
		font-size: var(--fs-17);
		font-weight: 600;
		text-align: left;
	}

	button:disabled {
		opacity: 0.55;
		cursor: default;
	}

	.sage {
		color: var(--sage);
	}

	.quiet {
		color: var(--text-4);
	}

	.danger {
		color: var(--danger);
	}
</style>
