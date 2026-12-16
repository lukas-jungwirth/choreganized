<!--
	Settings [6a] (→ SPEC §6). Six stacked sections in one scroll: who you are,
	what you want to hear about, where it lands, whether you're away, the house
	itself, and the two ways out.

	Every section is a `RowGroup`; the rows are written here rather than as a
	component because their shapes differ (a chevron, a value, a switch, a
	centred action) and each is a handful of elements. The one row that repeats —
	a notification preference — is `PrefRow`.

	Two raccoons, each perched on a card's top edge on the right the way Home's
	sits on its first card (→ DECISIONS #217, #218): one with a wrench on your profile,
	one with a bundle on its stick over the two ways out.
-->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { goto } from '$app/navigation';
	import { signOut } from '$lib/auth-client';
	import { forgetCopies } from '$lib/offline-copies';
	import { cookTimers } from '$lib/cook-timer.svelte';
	import AwayControl from '$lib/components/AwayControl.svelte';
	import EnablePush from '$lib/components/EnablePush.svelte';
	import HomeIcon from '$lib/components/icons/HomeIcon.svelte';
	import AiFeaturesSheet from '$lib/components/settings/AiFeaturesSheet.svelte';
	import FeaturesSheet from '$lib/components/settings/FeaturesSheet.svelte';
	import FeedbackSheet from '$lib/components/settings/FeedbackSheet.svelte';
	import HouseholdNameSheet from '$lib/components/settings/HouseholdNameSheet.svelte';
	import InstallSheet from '$lib/components/settings/InstallSheet.svelte';
	import LanguageSheet from '$lib/components/settings/LanguageSheet.svelte';
	import LeaveModal from '$lib/components/settings/LeaveModal.svelte';
	import ExpenseSettingsSheet from '$lib/components/expenses/ExpenseSettingsSheet.svelte';
	import ReceiptIcon from '$lib/components/icons/ReceiptIcon.svelte';
	import PrefRow from '$lib/components/settings/PrefRow.svelte';
	import ProfileSheet from '$lib/components/settings/ProfileSheet.svelte';
	import StaplesSheet from '$lib/components/settings/StaplesSheet.svelte';
	import StartOverModal from '$lib/components/settings/StartOverModal.svelte';
	import TabOrderSheet from '$lib/components/settings/TabOrderSheet.svelte';
	import TestDataSheet from '$lib/components/settings/TestDataSheet.svelte';
	import ThemeSheet from '$lib/components/settings/ThemeSheet.svelte';
	import UnitsSheet from '$lib/components/settings/UnitsSheet.svelte';
	import SubHeader from '$lib/components/shell/SubHeader.svelte';
	import Avatar from '$lib/components/ui/Avatar.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Mascot from '$lib/components/ui/Mascot.svelte';
	import RowGroup from '$lib/components/ui/RowGroup.svelte';
	import { LOCALE_NAMES, isLocale, messages } from '$lib/i18n';
	import { install } from '$lib/install.svelte';
	import { preloadData } from '$lib/preload';
	import { legalHref } from '$lib/utils/legal';
	import { TAB_KEYS } from '$lib/utils/tabs';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import FlaskConical from '@lucide/svelte/icons/flask-conical';
	import LayoutGrid from '@lucide/svelte/icons/layout-grid';
	import HousePlus from '@lucide/svelte/icons/house-plus';
	import Info from '@lucide/svelte/icons/info';
	import PawPrint from '@lucide/svelte/icons/paw-print';
	import Scale from '@lucide/svelte/icons/scale';
	import CookingPot from '@lucide/svelte/icons/cooking-pot';
	import Lock from '@lucide/svelte/icons/lock';
	import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
	import Ruler from '@lucide/svelte/icons/ruler';
	import LogOut from '@lucide/svelte/icons/log-out';
	import MessageSquareText from '@lucide/svelte/icons/message-square-text';
	import Send from '@lucide/svelte/icons/send';
	import ShieldCheck from '@lucide/svelte/icons/shield-check';
	import ShieldOff from '@lucide/svelte/icons/shield-off';
	import Sparkles from '@lucide/svelte/icons/sparkles';
	import UsersRound from '@lucide/svelte/icons/users-round';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const m = messages();

	let editingProfile = $state(false);
	let choosingLanguage = $state(false);
	let choosingTheme = $state(false);
	let orderingTabs = $state(false);
	let renamingHousehold = $state(false);
	let choosingFeatures = $state(false);
	let editingAi = $state(false);
	let expenseSettings = $state(false);
	let editingUnits = $state(false);
	let editingStaples = $state(false);
	let sendingFeedback = $state(false);
	/** Which steps the install sheet shows, fixed at the tap: an offer may arrive meanwhile. */
	let installSteps = $state<'ios' | 'menu' | null>(null);
	let leaving = $state(false);
	let choosingTestData = $state(false);
	let startingOver = $state(false);
	let sending = $state(false);
	let signingOut = $state(false);
	let signOutFailed = $state(false);

	const me = $derived(data.currentMember);
	const owner = $derived(me.role === 'owner');

	/**
	 * A setting for a tab the household turned off goes with it (→ SPEC §14): a
	 * switch for pushes that can't come, or units for recipes nobody can open,
	 * is a question without an answer.
	 */
	const has = $derived({
		shopping: data.tabs.includes('shopping'),
		cooking: data.tabs.includes('cooking'),
		tasks: data.tabs.includes('tasks'),
		expenses: data.tabs.includes('expenses')
	});

	/** "All on" or "3 of 4": which ones, the tab bar under it already says. */
	const featuresValue = $derived(
		data.tabs.length === TAB_KEYS.length
			? m.settings.features.all
			: m.settings.features.some(data.tabs.length, TAB_KEYS.length)
	);

	/** What is still owed across the household, for the confirm that turns Expenses off. */
	const unsettled = $derived(
		Object.values(data.expenses.balances).reduce((sum, balance) => sum + Math.max(balance, 0), 0)
	);

	/** Everyone else's colours — the picker marks each with its wearer (SPEC §1.5). */
	const takenColors = $derived(
		data.members
			.filter((member) => member.id !== me.id)
			.map((member) => ({ color: member.color, initial: member.displayName.trim().charAt(0) }))
	);

	/**
	 * What the leave confirm has to say [6d]: the last member takes the household
	 * with them, and an owner with housemates has to hand it over first
	 * (→ SPEC §7).
	 */
	const leaveMode: 'leave' | 'last' | 'blocked' = $derived(
		data.members.length === 1 ? 'last' : owner ? 'blocked' : 'leave'
	);

	/**
	 * `form` is a union of every action's result, so the key has to be proven
	 * present before it can be read — the same narrowing `testResult` does below.
	 */
	/** "Gemini · gemini-flash-latest" — which provider and model the house's AI runs on. */
	const aiValue = $derived(
		data.ai.primary
			? m.settings.ai.value(m.ai.providers[data.ai.primary.provider].short, data.ai.primary.model)
			: m.settings.ai.notSet
	);

	const feedbackSent = $derived(!!form && 'feedbackSent' in form && form.feedbackSent);

	const testResult = $derived.by(() => {
		if (!form || !('sent' in form)) return null;
		if (!form.configured) return m.settings.test.notConfigured;
		if (form.sent === 0) return m.settings.test.noDevice;
		return form.sent === 1 ? m.settings.test.sentOne : m.settings.test.sentMany(form.sent);
	});

	/** The row's value: the chosen language by its own name, else "System". */
	const languageValue = $derived(
		isLocale(data.chosenLocale) ? LOCALE_NAMES[data.chosenLocale] : m.settings.language.system
	);

	/**
	 * The same, for appearance. Deliberately *not* "System — Dark": the row states
	 * the setting, and what the device happens to be resolving it to right now is
	 * the sheet's job to say (→ `components/settings/ThemeSheet.svelte`).
	 */
	const themeValue = $derived(
		data.chosenTheme ? m.settings.theme[data.chosenTheme] : m.settings.theme.system
	);

	/** The browser's own dialog where there is one, else the steps to do it by hand. */
	function installApp() {
		if (install.way === 'offer') void install.ask();
		else if (install.way === 'ios' || install.way === 'menu') installSteps = install.way;
	}

	/**
	 * Sign-out is the one action here that isn't a form: Better Auth owns the
	 * session cookie. If the round-trip fails the session is still live, and
	 * `/login` would bounce a signed-in user straight back — so say what happened
	 * and give the button back rather than navigating into a loop.
	 */
	async function endSession() {
		signingOut = true;
		signOutFailed = false;

		try {
			const { error } = await signOut();
			if (error) throw new Error(error.message);
		} catch {
			signOutFailed = true;
			signingOut = false;
			return;
		}

		// The timers are a module singleton, so `invalidateAll` doesn't reach them:
		// signing out is a client-side navigation, and a machine left running would
		// keep ticking on the login screen — and beep there, since a claim against
		// a 401 answers "I own this". Clear them with the rest of the session.
		cookTimers.reset();
		await forgetCopies();

		// `invalidateAll` so nothing of this household is left in the client cache.
		await goto('/login', { invalidateAll: true });
	}

	/**
	 * What the version row says for ~2s instead of the number: "Copied" after a
	 * tap, "Admin mode on" after the seventh.
	 */
	let versionNote = $state<string | null>(null);
	let versionNoteTimer: ReturnType<typeof setTimeout>;

	function noteOnVersion(note: string) {
		versionNote = note;
		clearTimeout(versionNoteTimer);
		versionNoteTimer = setTimeout(() => (versionNote = null), 2000);
	}

	/** Tap the version to copy it — the same shape as `copyLink` in the invite screen. */
	async function copyVersion() {
		try {
			await navigator.clipboard.writeText(data.appVersion);
			noteOnVersion(m.settings.version.copied);
		} catch {
			// Clipboard blocked (insecure context, permission) — nothing to confirm.
		}
	}

	/**
	 * Seven taps in a row, none more than two seconds apart, ask the server for
	 * admin mode (→ plan 34). The server decides: for anyone it doesn't list the
	 * answer is a 404, and this side then does nothing at all, so the taps look
	 * like what they are for everyone else — copying the version.
	 */
	const ADMIN_TAPS = 7;
	let versionTaps = 0;
	let versionTapTimer: ReturnType<typeof setTimeout>;
	let adminForm: HTMLFormElement;

	function tapVersion() {
		copyVersion();
		if (data.adminMode) return;

		clearTimeout(versionTapTimer);
		versionTaps += 1;
		versionTapTimer = setTimeout(() => (versionTaps = 0), 2000);

		if (versionTaps >= ADMIN_TAPS) {
			versionTaps = 0;
			adminForm.requestSubmit();
		}
	}
</script>

<svelte:head>
	<title>{m.common.pageTitle(m.settings.title)}</title>
</svelte:head>

<!-- The title keeps clear of the raccoon by wrapping, never by sliding under it. -->
<div class="top">
	<SubHeader title={m.settings.title} back="/home" backLabel={m.common.backToHome} />
	<Mascot name="settings" height={120} class="perched" />
</div>

<Card radius="md">
	<div class="profile">
		<Avatar name={me.displayName} color={me.color} size={52} />
		<div class="who">
			<p class="name">{me.displayName}</p>
			<p class="email">{data.email}</p>
		</div>
		<button type="button" class="edit" onclick={() => (editingProfile = true)}>
			{m.common.edit}
		</button>
	</div>
</Card>

<!-- The raccoon album (→ plan 35): under the profile, because it is yours. -->
<div class="album-row">
	<RowGroup>
		<a
			class="row album"
			href="/settings/raccoons"
			data-sveltekit-preload-data={preloadData('/settings/raccoons')}
		>
			<span class="tile" aria-hidden="true"><PawPrint size={18} strokeWidth={1.9} /></span>
			<span class="label">{m.album.title}</span>
			<span class="end">
				<span class="value">{m.album.count(data.album.found, data.album.total)}</span>
				<ChevronRight size={15} strokeWidth={2} class="chevron" />
			</span>
		</a>
	</RowGroup>
</div>

<h2 class="section">{m.settings.account}</h2>

<RowGroup>
	<button type="button" class="row" onclick={() => (editingProfile = true)}>
		<span class="label">{m.settings.displayName}</span>
		<span class="end">
			<span class="value">{me.displayName}</span>
			<ChevronRight size={15} strokeWidth={2} class="chevron" />
		</span>
	</button>
	<button type="button" class="row" onclick={() => (editingProfile = true)}>
		<span class="label">{m.ui.yourColour}</span>
		<span class="end">
			<span class="swatch" style:background={me.color} aria-hidden="true"></span>
			<ChevronRight size={15} strokeWidth={2} class="chevron" />
		</span>
	</button>
	<button type="button" class="row" onclick={() => (editingProfile = true)}>
		<span class="label">{m.settings.birthday}</span>
		<span class="end">
			<span class="value">
				{me.birthday ? m.date.birthday(me.birthday) : m.settings.birthdayNotSet}
			</span>
			<ChevronRight size={15} strokeWidth={2} class="chevron" />
		</span>
	</button>
	<!-- Language sits under Account rather than Household: it is about the person
		 reading, not about the house (→ SPEC §6). -->
	<button type="button" class="row" onclick={() => (choosingLanguage = true)}>
		<span class="label">{m.settings.language.row}</span>
		<span class="end">
			<span class="value">{languageValue}</span>
			<ChevronRight size={15} strokeWidth={2} class="chevron" />
		</span>
	</button>
	<!-- Appearance sits beside it for the same reason: it is about the person
		 reading and the screen they read on, not about the house (→ SPEC §6). -->
	<button type="button" class="row" onclick={() => (choosingTheme = true)}>
		<span class="label">{m.settings.theme.row}</span>
		<span class="end">
			<span class="value">{themeValue}</span>
			<ChevronRight size={15} strokeWidth={2} class="chevron" />
		</span>
	</button>
	<!-- Your own bar only; which tabs there are is the household's, below. With
		 one tab there is nothing to put in order. -->
	{#if data.tabs.length > 1}
		<button type="button" class="row" onclick={() => (orderingTabs = true)}>
			<span class="label">{m.settings.tabOrder.row}</span>
			<ChevronRight size={15} strokeWidth={2} class="chevron" />
		</button>
	{/if}
</RowGroup>

<!-- Two groups, not one list (→ DECISIONS #130). What you want to hear
	 about is one answer for the account and follows you between devices; whether
	 push can reach *this* browser is a separate, per-device fact the browser
	 owns. Stacked in one `RowGroup` the first row read as a master switch over
	 the other three, which it never was. Content first, delivery second. -->
<h2 class="section">{m.settings.notifications}</h2>

<RowGroup>
	{#if has.tasks}
		<PrefRow
			pref="notifyTaskReminders"
			label={m.settings.prefs.taskReminders}
			detail={m.settings.prefs.taskRemindersDetail}
			checked={data.prefs.notifyTaskReminders}
		/>
		<PrefRow
			pref="notifyOverdueNudges"
			label={m.settings.prefs.overdueNudges}
			detail={m.settings.prefs.overdueNudgesDetail}
			checked={data.prefs.notifyOverdueNudges}
		/>
	{/if}
	{#if has.shopping}
		<PrefRow
			pref="notifyShoppingUpdates"
			label={m.settings.prefs.shoppingUpdates}
			detail={m.settings.prefs.shoppingUpdatesDetail}
			checked={data.prefs.notifyShoppingUpdates}
		/>
		<PrefRow
			pref="notifyShopClosures"
			label={m.settings.prefs.shopClosures}
			detail={m.settings.prefs.shopClosuresDetail}
			checked={data.prefs.notifyShopClosures}
		/>
	{/if}
	{#if has.expenses}
		<PrefRow
			pref="notifyExpenses"
			label={m.settings.prefs.expenses}
			detail={m.settings.prefs.expensesDetail}
			checked={data.prefs.notifyExpenses}
		/>
	{/if}
	<PrefRow
		pref="notifyBirthdays"
		label={m.settings.prefs.birthdays}
		detail={m.settings.prefs.birthdaysDetail}
		checked={data.prefs.notifyBirthdays}
	/>
</RowGroup>

<p class="note">{m.settings.prefs.note}</p>

<h2 class="section">{m.settings.thisDevice}</h2>

<RowGroup>
	<EnablePush />

	<form
		method="POST"
		action="?/testNotification"
		use:enhance={() => {
			sending = true;
			return async ({ update }) => {
				await update();
				sending = false;
			};
		}}
	>
		<button class="row action" type="submit" disabled={sending}>
			<Send size={17} strokeWidth={1.9} />
			{sending ? m.settings.test.sending : m.settings.test.send}
		</button>
	</form>

	<!-- The way back after Home's card was waved away, and the only one on an
		 iPhone (→ DECISIONS #366). Gone inside the installed app. -->
	{#if install.way && install.way !== 'installed'}
		<button type="button" class="row action" disabled={install.asking} onclick={installApp}>
			<HousePlus size={17} strokeWidth={1.9} />
			{install.asking ? m.install.opening : m.install.row}
		</button>
	{/if}
</RowGroup>

{#if testResult}<p class="result">{testResult}</p>{/if}

<!-- The pause is about chores, so it goes with them. -->
{#if has.tasks}
	<h2 class="section">{m.settings.awayMode}</h2>

	<RowGroup>
		<AwayControl today={data.today} awayUntil={me.awayUntil} surface="row" />
	</RowGroup>
{/if}

<h2 class="section">{m.settings.household}</h2>

<RowGroup>
	{#if owner}
		<button type="button" class="row" onclick={() => (renamingHousehold = true)}>
			<span class="tile" aria-hidden="true"><HomeIcon size={18} strokeWidth={1.9} /></span>
			<span class="label">{data.household.name}</span>
			<ChevronRight size={15} strokeWidth={2} class="chevron" />
		</button>
	{:else}
		<!-- Only the owner renames the house (→ DECISIONS #10), so for everyone
			 else this is a fact, not a control — and it doesn't pretend to be one. -->
		<div class="row">
			<span class="tile" aria-hidden="true"><HomeIcon size={18} strokeWidth={1.9} /></span>
			<span class="label">{data.household.name}</span>
		</div>
	{/if}

	<a class="row" href="/settings/members">
		<span class="tile" aria-hidden="true"><UsersRound size={18} strokeWidth={1.9} /></span>
		<span class="label">{m.settings.members}</span>
		<span class="end">
			<span class="value">{data.members.length}</span>
			<ChevronRight size={15} strokeWidth={2} class="chevron" />
		</span>
	</a>

	<!-- Which tabs the house has (→ SPEC §14): the owner's switches, a plain fact
		 for everyone else, like the name and the AI features. -->
	{#if owner}
		<button type="button" class="row" onclick={() => (choosingFeatures = true)}>
			<span class="tile" aria-hidden="true"><LayoutGrid size={18} strokeWidth={1.9} /></span>
			<span class="label">{m.settings.features.row}</span>
			<span class="value">{featuresValue}</span>
			<ChevronRight size={15} strokeWidth={2} class="chevron" />
		</button>
	{:else}
		<div class="row">
			<span class="tile" aria-hidden="true"><LayoutGrid size={18} strokeWidth={1.9} /></span>
			<span class="label">{m.settings.features.row}</span>
			<span class="value">{featuresValue}</span>
		</div>
	{/if}

	{#if has.cooking}
		<!-- AI features [plan 20] — the owner sets the providers, everyone else sees
			 which one the house runs on (→ SPEC §6). Like the house name, a control for
			 the owner and a plain fact for the rest. -->
		{#if owner}
			<button type="button" class="row" onclick={() => (editingAi = true)}>
				<span class="tile" aria-hidden="true"><Sparkles size={18} strokeWidth={1.9} /></span>
				<span class="label whole">{m.settings.ai.row}</span>
				<span class="value long">{aiValue}</span>
				<ChevronRight size={15} strokeWidth={2} class="chevron" />
			</button>
		{:else}
			<div class="row">
				<span class="tile" aria-hidden="true"><Sparkles size={18} strokeWidth={1.9} /></span>
				<span class="label whole">{m.settings.ai.row}</span>
				<span class="value long">{aiValue}</span>
			</div>
		{/if}
	{/if}

	{#if has.expenses}
		<!-- The currency (owner, before the first expense) and the default split
			 (anyone) — one sheet, shared with the Expenses tab (→ SPEC §11.10). -->
		<button type="button" class="row" onclick={() => (expenseSettings = true)}>
			<span class="tile" aria-hidden="true"><ReceiptIcon size={18} strokeWidth={1.9} /></span>
			<span class="label">{m.expenses.settings.row}</span>
			<span class="end">
				<span class="value">{data.expenses.currency}</span>
				<ChevronRight size={15} strokeWidth={2} class="chevron" />
			</span>
		</button>
	{/if}

	{#if has.cooking}
		<!-- The household's own unit words (→ plan 46): added in a recipe's unit
			 panel, removed here. -->
		<button type="button" class="row" onclick={() => (editingUnits = true)}>
			<span class="tile" aria-hidden="true"><Ruler size={18} strokeWidth={1.9} /></span>
			<span class="label">{m.settings.units.row}</span>
			<span class="end">
				<span class="value">{data.units.length}</span>
				<ChevronRight size={15} strokeWidth={2} class="chevron" />
			</span>
		</button>
	{/if}

	<!-- What a recipe's ingredient picker leaves unticked (→ SPEC §4.8). The picker
		 needs both tabs, so this does too. -->
	{#if has.cooking && has.shopping}
		<button type="button" class="row" onclick={() => (editingStaples = true)}>
			<span class="tile" aria-hidden="true"><CookingPot size={18} strokeWidth={1.9} /></span>
			<span class="label">{m.settings.staples.row}</span>
			<span class="end">
				<span class="value">{data.staples.length}</span>
				<ChevronRight size={15} strokeWidth={2} class="chevron" />
			</span>
		</button>
	{/if}
</RowGroup>

<!-- The app itself, under the house: reporting a bug is not a household
	 setting, and the version is here because a report has to name one
	 (→ SPEC §6, plan 16). -->
<h2 class="section">{m.settings.about}</h2>

<RowGroup>
	<button type="button" class="row" onclick={() => (sendingFeedback = true)}>
		<span class="tile" aria-hidden="true"><MessageSquareText size={18} strokeWidth={1.9} /></span>
		<span class="label">{m.settings.feedback.row}</span>
		<ChevronRight size={15} strokeWidth={2} class="chevron" />
	</button>

	<!-- The operator's legal pages (→ SPEC §13), each only if this deploy has it. -->
	{#if data.legal.privacy}
		<a class="row" href={legalHref('privacy', 'settings')}>
			<span class="tile" aria-hidden="true"><Lock size={18} strokeWidth={1.9} /></span>
			<span class="label">{m.legal.privacy}</span>
			<ChevronRight size={15} strokeWidth={2} class="chevron" />
		</a>
	{/if}
	{#if data.legal.imprint}
		<a class="row" href={legalHref('imprint', 'settings')}>
			<span class="tile" aria-hidden="true"><Scale size={18} strokeWidth={1.9} /></span>
			<span class="label">{m.legal.imprint}</span>
			<ChevronRight size={15} strokeWidth={2} class="chevron" />
		</a>
	{/if}

	<!-- Tappable — copies the build a report would otherwise have to be read off
		 the screen to name (→ #7). -->
	<button type="button" class="row" onclick={tapVersion}>
		<span class="tile" aria-hidden="true"><Info size={18} strokeWidth={1.9} /></span>
		<span class="label">{m.settings.version.row}</span>
		<span class="value">{versionNote ?? data.appVersion}</span>
	</button>

	{#if data.adminMode}
		<a class="row" href="/admin">
			<span class="tile" aria-hidden="true"><ShieldCheck size={18} strokeWidth={1.9} /></span>
			<span class="label">{m.admin.row}</span>
			<ChevronRight size={15} strokeWidth={2} class="chevron" />
		</a>
	{/if}
</RowGroup>

<!-- The seventh tap's request. Only success is acted on: a 404 (not an admin)
	 is swallowed rather than rendered as the error page. -->
<form
	bind:this={adminForm}
	method="POST"
	action="?/enterAdmin"
	hidden
	use:enhance={() =>
		async ({ result, update }) => {
			if (result.type !== 'success') return;
			noteOnVersion(m.admin.entered);
			await update();
		}}
></form>

{#if feedbackSent}<p class="result">{m.settings.feedback.thanks}</p>{/if}

<!-- The test environment's own group (→ SPEC §12, DECISIONS #365): in admin mode,
	 and never on the household's deploy. The server asks both again. -->
{#if data.testTools}
	<h2 class="section">{m.settings.testTools.title}</h2>

	<RowGroup>
		<button type="button" class="row" onclick={() => (choosingTestData = true)}>
			<span class="tile" aria-hidden="true"><FlaskConical size={18} strokeWidth={1.9} /></span>
			<span class="label">{m.settings.testTools.data.row}</span>
			<ChevronRight size={15} strokeWidth={2} class="chevron" />
		</button>
		<button type="button" class="row" onclick={() => (startingOver = true)}>
			<span class="tile" aria-hidden="true"><RotateCcw size={18} strokeWidth={1.9} /></span>
			<span class="label">{m.settings.testTools.startOver.row}</span>
			<ChevronRight size={15} strokeWidth={2} class="chevron" />
		</button>
	</RowGroup>
{/if}

<!-- No section label, like [6a]: the two ways out sit on their own. -->
<div class="exits">
	<div class="perch">
		<Mascot name="move-out" height={104} class="perched" />
	</div>
	<RowGroup>
		<button type="button" class="row action quiet" onclick={endSession} disabled={signingOut}>
			<LogOut size={17} strokeWidth={1.9} />
			{signingOut ? m.settings.signingOut : m.settings.signOut}
		</button>
		<button type="button" class="row action danger" onclick={() => (leaving = true)}>
			<LogOut size={17} strokeWidth={1.9} />
			{m.settings.leave.label}
		</button>
	</RowGroup>

	{#if signOutFailed}
		<p class="result error">{m.settings.signOutFailed}</p>
	{/if}

	<!-- At the very bottom, under the ways out: leaving admin mode is the one
		 thing here that only Lukas ever sees (→ plan 34). -->
	{#if data.adminMode}
		<form method="POST" action="?/leaveAdmin" use:enhance class="leave-admin">
			<RowGroup>
				<button type="submit" class="row action quiet">
					<ShieldOff size={17} strokeWidth={1.9} />
					{m.admin.leave}
				</button>
			</RowGroup>
		</form>
	{/if}
</div>

{#if editingProfile}
	<ProfileSheet
		displayName={me.displayName}
		color={me.color}
		birthday={me.birthday}
		{takenColors}
		onclose={() => (editingProfile = false)}
	/>
{/if}

{#if choosingLanguage}
	<LanguageSheet
		chosen={data.chosenLocale}
		deviceLocale={data.deviceLocale}
		onclose={() => (choosingLanguage = false)}
	/>
{/if}

{#if choosingTheme}
	<ThemeSheet chosen={data.chosenTheme} onclose={() => (choosingTheme = false)} />
{/if}

{#if orderingTabs}
	<TabOrderSheet tabs={data.tabs} onclose={() => (orderingTabs = false)} />
{/if}

{#if choosingFeatures}
	<FeaturesSheet
		tabs={data.tabs}
		contents={data.tabContents}
		unsettled={unsettled > 0 ? m.expenses.money(unsettled, data.expenses.currency) : null}
		repeating={Object.values(data.expenses.series).some((names) => names.length > 0)}
		onclose={() => (choosingFeatures = false)}
	/>
{/if}

{#if renamingHousehold}
	<HouseholdNameSheet
		householdName={data.household.name}
		onclose={() => (renamingHousehold = false)}
	/>
{/if}

{#if editingAi}
	<AiFeaturesSheet status={data.ai} onclose={() => (editingAi = false)} />
{/if}

{#if editingStaples}
	<StaplesSheet
		staples={data.staples}
		names={data.stapleNames}
		onclose={() => (editingStaples = false)}
	/>
{/if}

{#if editingUnits}
	<UnitsSheet units={data.units} onclose={() => (editingUnits = false)} />
{/if}

{#if expenseSettings}
	<ExpenseSettingsSheet
		people={data.expenses.people}
		balances={data.expenses.balances}
		series={data.expenses.series}
		currency={data.expenses.currency}
		currencyLocked={data.expenses.currencyLocked}
		isOwner={owner}
		splitDefault={data.expenses.splitDefault}
		onclose={() => (expenseSettings = false)}
	/>
{/if}

{#if installSteps}
	<InstallSheet way={installSteps} onclose={() => (installSteps = null)} />
{/if}

{#if sendingFeedback}
	<FeedbackSheet versionLabel={data.appVersion} onclose={() => (sendingFeedback = false)} />
{/if}

{#if choosingTestData}
	<TestDataSheet contents={data.tabContents} onclose={() => (choosingTestData = false)} />
{/if}

{#if startingOver && data.testTools}
	<StartOverModal
		household={{ id: data.testTools.householdId, name: data.household.name }}
		hasAiKey={data.ai.primary !== null}
		onclose={() => (startingOver = false)}
	/>
{/if}

{#if leaving}
	<LeaveModal
		householdName={data.household.name}
		mode={leaveMode}
		balanceNote={data.expenses.myBalance === 0
			? null
			: m.expenses.leaveBalance(
					null,
					data.expenses.myBalance < 0,
					m.expenses.money(Math.abs(data.expenses.myBalance), data.expenses.currency)
				)}
		seriesNote={data.expenses.mySeries.length > 0
			? m.expenses.leaveSeries(data.expenses.mySeries)
			: null}
		onclose={() => (leaving = false)}
	/>
{/if}

<style>
	.profile {
		display: flex;
		align-items: center;
		gap: 14px;
		padding: 18px;
	}

	.album-row {
		margin-top: 12px;
	}

	.who {
		flex: 1;
		min-width: 0;
	}

	.name {
		margin: 0;
		font-family: var(--font-display);
		font-size: var(--fs-22);
		font-weight: 600;
		overflow-wrap: anywhere;
	}

	.email {
		margin: 2px 0 0;
		font-size: var(--fs-15);
		color: var(--text-4);
		overflow-wrap: anywhere;
	}

	.edit {
		flex: none;
		align-self: center;
		padding: 6px 4px;
		font-size: var(--fs-15);
		font-weight: 700;
		color: var(--sage);
	}

	.section {
		margin: 22px 4px 8px;
		font-family: var(--font-body);
		font-size: var(--fs-13);
		font-weight: 700;
		letter-spacing: 0.12em;
		text-transform: uppercase;
		color: var(--text-5);
	}

	/* The settings row [6a]: 52px tall, label left, value and chevron right. */
	.row {
		display: flex;
		align-items: center;
		gap: 13px;
		width: 100%;
		min-height: 52px;
		padding: 12px 16px;
		font-size: var(--fs-17);
		text-align: left;
		color: var(--ink);
	}

	.label {
		flex: 1;
		min-width: 0;
		overflow-wrap: anywhere;
	}

	.value {
		flex: none;
		font-size: var(--fs-16);
		color: var(--text-4);
	}

	/* At a large text size "Appearance" and "System" don't fit one line: the
	   value and its chevron drop under the label together, kept to the right,
	   instead of the label breaking mid-word. The label is sized by its text
	   for that to happen. (A `.long` value ellipsizes instead, below.) */
	.row:has(.end) {
		flex-wrap: wrap;
		row-gap: 2px;
	}

	.row:has(.end) .label {
		flex-basis: auto;
	}

	.end {
		display: flex;
		flex: none;
		align-items: center;
		gap: 13px;
		margin-left: auto;
	}

	/* A provider and a model id can outrun a 390px row ("OpenRouter ·
	   meta-llama/llama-4-scout:free"): the value gives way, the label doesn't.
	   The label has to be sized by its text for that: with `flex: 1` its basis
	   is 0, it gets only what the value leaves, and "KI-Funktionen" broke into
	   "KI-" / "Funktione" / "n" (#56). */
	.label.whole {
		flex: 1 0 auto;
	}

	.value.long {
		flex: 0 1 auto;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.row :global(.chevron) {
		flex: none;
		margin-left: -6px;
		color: var(--border-dashed);
	}

	.swatch {
		flex: none;
		width: 20px;
		height: 20px;
		border-radius: 50%;
	}

	.tile {
		display: flex;
		align-items: center;
		justify-content: center;
		flex: none;
		color: var(--sage);
	}

	/* A row that does something rather than leading somewhere: centred, coloured. */
	.action {
		justify-content: center;
		gap: 9px;
		font-weight: 600;
		color: var(--sage);
	}

	.action:disabled {
		opacity: 0.55;
		cursor: default;
	}

	.quiet {
		color: var(--text-4);
	}

	.danger {
		color: var(--danger);
	}

	.result {
		margin: 10px 4px 0;
		font-size: var(--fs-15);
		line-height: 1.45;
		color: var(--text-4);
	}

	/* A caption for the group above it — same voice as a sheet's note, and it
	   takes the gap the next section heading would otherwise open alone. */
	.note {
		margin: 9px 4px 0;
		font-size: var(--fs-14);
		line-height: 1.45;
		color: var(--text-4);
	}

	.result.error {
		color: var(--danger-deep);
	}

	/* The only block with no label above it, so it brings its own gap. */
	/* Each raccoon stands in a box as tall as it is, its flat-cut waist 2px
	   behind the card that follows — which is lifted above it so the cut never
	   shows. Right-aligned, like Home's. */
	.top,
	.perch {
		position: relative;
	}

	.top {
		min-height: 120px;
	}

	.top :global(header) {
		padding-right: 116px;
	}

	.perch {
		height: 104px;
	}

	.top :global(.perched),
	.perch :global(.perched) {
		position: absolute;
		right: 6px;
		bottom: -2px;
	}

	.top + :global(.card),
	.perch + :global(*) {
		position: relative;
		z-index: 1;
	}

	.exits {
		margin-top: 22px;
	}

	.leave-admin {
		margin-top: 12px;
	}
</style>
