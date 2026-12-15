/** Each tab's icon, wherever a tab is drawn: the bar, Settings → Features, Tab order. */
import BasketIcon from '$lib/components/icons/BasketIcon.svelte';
import ChecklistIcon from '$lib/components/icons/ChecklistIcon.svelte';
import ChefHatIcon from '$lib/components/icons/ChefHatIcon.svelte';
import ReceiptIcon from '$lib/components/icons/ReceiptIcon.svelte';
import type { TabKey } from '$lib/utils/tabs';
import type { Component } from 'svelte';

export type TabIcon = Component<{ size?: number; strokeWidth?: number; filled?: boolean }>;

export const TAB_ICONS: Record<TabKey, TabIcon> = {
	shopping: BasketIcon,
	cooking: ChefHatIcon,
	tasks: ChecklistIcon,
	expenses: ReceiptIcon
};
