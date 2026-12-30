<!--
	Where `announce()` speaks (→ `$lib/announce.svelte.ts`): heard, never seen. In the
	root layout, and inside every open sheet and modal.
-->
<script lang="ts">
	import { region } from '$lib/announce.svelte';

	const mine = region();
</script>

<!-- `aria-live` and no `role`: always there and mostly empty, it is not a status
	 somebody would look up. -->
<p class="sr-only" aria-live="polite" data-testid="said">{mine.polite}</p>
<p class="sr-only" aria-live="assertive" data-testid="said-now">{mine.urgent}</p>
