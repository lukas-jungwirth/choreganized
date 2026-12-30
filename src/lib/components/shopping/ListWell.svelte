<!--
	A list's icon in its small tinted square, as the add field and its menu draw it.
	A checklist's is terracotta, as on the overview (plan 36). Decorative, like the
	icon in it: the list's name is always beside it.
-->
<script lang="ts">
	import type { ListKind } from '$lib/utils/lists';
	import ListIcon from './ListIcon.svelte';

	type Props = { icon: string | null | undefined; kind?: ListKind };

	let { icon, kind = 'buy' }: Props = $props();
</script>

<span class="well" class:check={kind === 'checklist'} aria-hidden="true"
	><ListIcon {icon} size={17} /></span
>

<style>
	.well {
		display: grid;
		flex: none;
		place-items: center;
		width: 32px;
		height: 32px;
		border-radius: 11px;
		background: var(--sage-tint);
		color: var(--sage-deep);
	}

	.check {
		background: var(--terracotta-tint);
		color: var(--terracotta-deep);
	}
</style>
