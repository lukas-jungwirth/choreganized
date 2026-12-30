/**
 * One copy of every shared part. Each row is something that had been written out
 * again and again, sheet by sheet: a fix to it then had to be found and made as
 * many times. The pattern is the copy, `use` is the one home.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import { linesMatching, sourceFiles } from '../helpers/source';

type Rule = {
	what: string;
	copy: RegExp;
	/** The home, and where to look for it. */
	use: string;
	/** Files that may still say it, each with its reason. */
	allow?: Record<string, string>;
};

const RULES: Rule[] = [
	{
		what: 'an effect that tells the page a sheet closed',
		copy: /if \(!open\) onclose\(\)/,
		use: 'pass `onclose` to BottomSheet or CenterModal (→ ui/dialog.svelte.ts)'
	},
	{
		what: 'reading the sentence a form was refused with',
		copy: /typeof result\.data\?\.error === 'string'/,
		use: '`sheetSubmit`, or `failureMessage` for a flow of its own (→ lib/form-submit.svelte.ts)'
	},
	{
		what: 'a confirm that only its buttons answer',
		copy: /\bdismissible=\{false\}/,
		use: '`ui/ConfirmModal`: the well, the question, the button, the way back',
		allow: {
			'src/lib/components/ui/ConfirmModal.svelte': 'the home',
			'src/lib/components/settings/FeaturesSheet.svelte': 'drawn larger and calmer on purpose'
		}
	},
	{
		what: 'hiding text from the eye and not from a reader',
		copy: /clip-path: inset\(50%\)/,
		use: 'the class `sr-only` (→ app.css)',
		allow: { 'src/app.css': 'the home' }
	},
	{
		what: 'drawing the bold words of a sentence from the catalog',
		copy: /\bpart\.strong\b/,
		use: '`ui/RichText`',
		allow: { 'src/lib/components/ui/RichText.svelte': 'the home' }
	},
	{
		what: 'remembering that a card was waved away',
		copy: /-dismissed'/,
		use: '`dismiss` and `isDismissed` (→ lib/remembered.ts)',
		allow: { 'src/lib/remembered.ts': 'the home' }
	},
	{
		what: 'a dark pill that says one thing and goes away',
		copy: /var\(--shadow-toast\)/,
		use: '`ui/ToastShell`',
		allow: {
			'src/lib/components/ui/ToastShell.svelte': 'the home',
			'src/lib/components/cooking/CookStepText.svelte': 'an amount beside its word, in cook mode'
		}
	},
	{
		what: 'copying to the clipboard and saying "Copied"',
		copy: /navigator\.clipboard/,
		use: '`copier` (→ lib/copy.svelte.ts), which clears its own timer',
		allow: {
			'src/lib/copy.svelte.ts': 'the home'
		}
	},
	{
		what: 'adding a unit word from the recipe screens',
		copy: /settings\?\/addUnit/,
		use: '`unitSubmit` (→ cooking/unit-word.svelte.ts)',
		allow: { 'src/lib/components/cooking/unit-word.svelte.ts': 'the home' }
	},
	{
		what: "keeping an import's draft in this tab",
		copy: /sessionStorage\.(?:get|set|remove)Item/,
		use: '`keepDraft`, `readDraft` and `dropDraft` (→ lib/import-draft.ts)',
		allow: { 'src/lib/import-draft.ts': 'the home' }
	},
	{
		what: 'a field that finishes a name, wired to its list by hand',
		copy: /\bsuggest\.keydown\(/,
		use: '`shopping/SuggestField`',
		allow: {
			'src/lib/components/shopping/SuggestField.svelte': 'the home',
			'src/lib/components/shopping/QuickAdd.svelte':
				'a pick adds the item, and its list is beside it',
			'src/lib/components/expenses/ExpenseSheet.svelte': 'its suggestions carry a category'
		}
	},
	{
		what: "opening a step's links or its timer from a recipe being edited",
		copy: /<Step(?:Link|Timer)Sheet\b/,
		use: '`cooking/RecipeRowSheets`',
		allow: { 'src/lib/components/cooking/RecipeRowSheets.svelte': 'the home' }
	},
	{
		what: 'the To do / History switch',
		copy: /label: m\.tasks\.view\./,
		use: '`taskViews` (→ utils/tasks.ts)'
	},
	{
		what: 'copy in the service worker, which has the catalogs',
		copy: /^\s*(body: '|<title>)[A-Za-z]/,
		use: '`workerCopy` (→ messages/en.ts)'
	}
];

describe('shared parts', () => {
	const files = sourceFiles('src', ['.svelte', '.ts', '.css']).filter(
		(file) => !file.path.endsWith('.test.ts')
	);

	for (const rule of RULES) {
		it(`${rule.what}: one copy`, () => {
			const hits = files.flatMap((file) => linesMatching(file, rule.copy));
			const strays = hits.filter((hit) => !(hit.split(':')[0] in (rule.allow ?? {})));
			assert.deepEqual(strays, [], rule.use);

			// An entry whose file no longer needs it is a hole in the rule.
			const stale = Object.keys(rule.allow ?? {}).filter(
				(path) => !hits.some((hit) => hit.startsWith(`${path}:`))
			);
			assert.deepEqual(stale, [], 'no longer needs to be on the allow-list');
		});
	}
});
