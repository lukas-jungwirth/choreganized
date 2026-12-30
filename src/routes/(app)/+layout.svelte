<!--
	The phone shell every tab sits in: one column, max 480px, tab-bar-aware
	bottom padding (→ DESIGN-SYSTEM.md "Layout rules").

	Cook mode is the one route inside `(app)` that opts out — it's full-bleed,
	dark and hands-free, so it gets the viewport to itself and no tab bar. It is
	also the one route with no timer dock, because there the ring is right there.
-->
<script lang="ts">
	import { beforeNavigate } from '$app/navigation';
	import { navigating, page } from '$app/state';
	import { env } from '$env/dynamic/public';
	import TimerDock from '$lib/components/cooking/TimerDock.svelte';
	import OfflineBar from '$lib/components/shell/OfflineBar.svelte';
	import OfflineNotice from '$lib/components/shell/OfflineNotice.svelte';
	import TabBar from '$lib/components/shell/TabBar.svelte';
	import { connection } from '$lib/connection.svelte';
	import { cookTimers } from '$lib/cook-timer.svelte';
	import { messages } from '$lib/i18n';
	import { keepCopies } from '$lib/offline-copies';
	import { claimDevice } from '$lib/push-client';
	import { refetchOnFocus } from '$lib/refetch';
	import { untrack } from 'svelte';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();

	// A recipe that is gone has no cook mode: its error page keeps the tab bar.
	const cookMode = $derived(!page.error && (page.route.id?.endsWith('/cook') ?? false));

	// The timers are a module singleton, so on a server they are shared between
	// requests: `ready` is a no-op outside the browser, and `sync` only ever runs
	// from an effect, which never runs during SSR (→ DECISIONS #103).
	cookTimers.ready(messages());

	// `untrack` is load-bearing: `sync` reads `phase` and `remainingMs`, both of
	// which the 200ms ticker writes. Tracked, this effect would re-run five times
	// a second against a stale `data.timers` and drop live timers on the floor.
	//
	// A copy's list is as old as the copy: a timer stopped since would come back
	// and ring. Until newer data is in, the phone's own note of what was running
	// counts. Told by the data itself, not by whether we are back online.
	const copiedAt = untrack(() => (connection.fromCopy ? data.timersFetchedAt : null));

	$effect(() => {
		const timers = data.timers;
		const fetchedAt = data.timersFetchedAt;
		untrack(() =>
			fetchedAt === copiedAt ? cookTimers.recall() : cookTimers.sync(timers, fetchedAt)
		);
	});

	// Freshness without SSE: a housemate's changes are on screen by the time you
	// look at the phone again (→ docs/ARCHITECTURE.md).
	$effect(refetchOnFocus);

	$effect(() => connection.start());

	// Notifications on this device go to whoever is signed in on it. Once per
	// start, and again after one without a connection (→ `claimDevice`).
	$effect(() => {
		if (!connection.offline) {
			void claimDevice(env.PUBLIC_VAPID_PUBLIC_KEY ?? '', data.currentMember.id);
		}
	});

	// `app.css` fades what can't be done now by this attribute.
	$effect(() => {
		document.documentElement.toggleAttribute('data-offline', connection.offline);
		return () => document.documentElement.removeAttribute('data-offline');
	});

	// Whatever has just come from the server is the copy for later: the screen
	// opened, the same one after a change, everything after a refetch.
	$effect(() => {
		page.data;
		const screen = page.url;
		if (connection.offline || connection.fromCopy) return;
		untrack(() => {
			connection.loaded();
			keepCopies(screen, data.tabs);
		});
	});

	/**
	 * Offline a link opens a copy, which is a document, or says there is none
	 * rather than leaving the screen for a dead end. Back and forward have moved
	 * on already by now; they load the page, and the worker answers the same way.
	 */
	beforeNavigate(({ to, type, willUnload, cancel }) => {
		if (!connection.holdsLinks || willUnload || type === 'popstate' || !to) return;
		cancel();
		void connection.open(to.url);
	});

	$effect(() => {
		// Back and forward have their address already; anything else that isn't a
		// tap to another screen (a filter, a search) has no copy.
		if (navigating.to) return connection.impatient(navigating.to.url);
	});
</script>

{#if cookMode}
	{@render children()}
{:else}
	<!-- <main>, like Screen.svelte outside the group: every screen in the app
		 should expose the same landmark to assistive tech.

		 The dock is fixed, so the shell has to make room for it: a bar that covers
		 the last row of a list is worse than no bar. The FAB is rendered inside
		 the page, so it inherits the same variable through the DOM. -->
	<main
		class="app-shell"
		style:--timer-dock-h={cookTimers.any ? 'var(--timer-dock-open-h)' : '0px'}
	>
		<OfflineBar timezone={data.household.timezone} />
		{@render children()}
	</main>
	<TimerDock />
	<TabBar tabs={data.tabs} overdueCount={data.overdue.length} />
{/if}
<OfflineNotice />

<style>
	.app-shell {
		max-width: 480px;
		min-height: 100dvh;
		margin: 0 auto;
		/* Installed as a PWA there's a status bar above us, hence the inset. */
		padding: calc(8px + env(safe-area-inset-top)) var(--page-pad)
			calc(var(--tabbar-h) + var(--timer-dock-h) + 24px + env(safe-area-inset-bottom));
	}

	/* A page whose swipe area should reach the tab bar (`SwipeViews fill`) gets a
	   column to grow in; every other page keeps plain block flow. */
	.app-shell:has(> :global([data-swipe-fill])) {
		display: flex;
		flex-direction: column;
	}
</style>
