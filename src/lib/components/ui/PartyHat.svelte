<!-- A striped party hat with a pompom: what an `Avatar` wears on its birthday. -->
<script lang="ts">
	let { class: className = '' }: { class?: string } = $props();
</script>

<svg class={className} viewBox="0 0 40 44" aria-hidden="true">
	<path d="M20 5 37 40Q20 47 3 40Z" fill="var(--gold)" />
	<path
		d="M15.2 15 27 19.5 30 26 11 23.5ZM7.5 31 33.5 33 37 40Q36 41 34 41.5L5 37Z"
		fill="var(--terracotta)"
	/>
	<circle cx="20" cy="5" r="5" fill="var(--sage)" />
</svg>
