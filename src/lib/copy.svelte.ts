/**
 * Copying to the clipboard, and saying so for two seconds. Create it while the
 * component initialises; `copied` is what the button reads.
 */
import { onDestroy } from 'svelte';

export function copier() {
	let copied = $state(false);
	let timer: ReturnType<typeof setTimeout> | undefined;

	onDestroy(() => clearTimeout(timer));

	return {
		get copied() {
			return copied;
		},
		/** False where the clipboard is blocked (an insecure page, no permission). */
		async copy(text: string): Promise<boolean> {
			clearTimeout(timer);
			try {
				await navigator.clipboard.writeText(text);
			} catch {
				copied = false;
				return false;
			}
			copied = true;
			timer = setTimeout(() => (copied = false), 2000);
			return true;
		}
	};
}
