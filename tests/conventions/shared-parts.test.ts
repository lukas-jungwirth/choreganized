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
		use: 'pass `onclose` to BottomSheet or CenterModal (→ ui/dialog.svelte.ts)',
		allow: {
			'src/lib/components/settings/ManageMemberSheet.svelte': 'converted after fix/security-*',
			'src/lib/components/expenses/GuestSheet.svelte': 'converted after fix/security-*'
		}
	},
	{
		what: 'reading the sentence a form was refused with',
		copy: /typeof result\.data\?\.error === 'string'/,
		use: '`sheetSubmit`, or `failureMessage` for a flow of its own (→ lib/form-submit.svelte.ts)',
		allow: {
			'src/lib/components/settings/ManageMemberSheet.svelte': 'converted after fix/security-*',
			'src/lib/components/expenses/GuestSheet.svelte': 'converted after fix/security-*'
		}
	},
	{
		what: 'a confirm that only its buttons answer',
		copy: /\bdismissible=\{false\}/,
		use: '`ui/ConfirmModal`: the well, the question, the button, the way back',
		allow: {
			'src/lib/components/ui/ConfirmModal.svelte': 'the home',
			'src/lib/components/settings/FeaturesSheet.svelte': 'drawn larger and calmer on purpose',
			'src/lib/components/settings/ManageMemberSheet.svelte': 'converted after fix/security-*',
			'src/lib/components/expenses/GuestSheet.svelte': 'converted after fix/security-*'
		}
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
