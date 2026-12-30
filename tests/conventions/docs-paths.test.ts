/**
 * The docs are what the next session knows, so what they name has to be there:
 * every file, every folder of the repo, every component written with its folder
 * and every `npm run`. DECISIONS.md and docs/plans are history and may name what
 * is gone.
 */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { it } from 'vitest';

const DOCS = [
	'CLAUDE.md',
	'README.md',
	'.env.example',
	'docs/ARCHITECTURE.md',
	'docs/BACKUP.md',
	'docs/DATA-MODEL.md',
	'docs/DESIGN-SYSTEM.md',
	'docs/SPEC.md',
	'docs/TESTING.md'
];

/** Named on purpose, though no file of ours. */
const NOT_OURS: Record<string, string> = {
	'build/index.js': 'the production build makes it',
	'error-context.md': 'Playwright writes it beside a failure',
	'index.html': "Playwright's report",
	'ui/TextArea': 'the sentence says there is none'
};

const FILES = [
	...['src', 'tests', 'scripts', 'docs', 'static', 'artwork', 'design', '.github'].flatMap((dir) =>
		(readdirSync(dir, { recursive: true }) as string[]).map((path) => `/${dir}/${path}`)
	),
	// Not recursive: .claude/ can hold whole worktrees.
	...['.', '.claude', '.claude/agents'].flatMap((dir) =>
		readdirSync(dir).map((path) => `/${dir}/${path}`.replace('/./', '/'))
	)
];

/** A whole path, or the end of one: `services/tasks.ts`, `ui/Mascot`, `tests/e2e/`. */
function exists(named: string): boolean {
	const path = '/' + named.replace(/^(\$|\.\.?\/)+/, '').replace(/\/$/, '');
	return ['', '.svelte', '.svelte.ts', '.ts'].some((extension) =>
		FILES.some((file) => file.endsWith(path + extension))
	);
}

/** What a line names: a file, a folder of the repo, or a component with its folder. */
function pathsIn(line: string): string[] {
	return line
		.replace(/\]\(/g, ' ')
		.split(/[\s`"'|,;]+/)
		.map((word) =>
			word
				.replace(/^[([_]+(?!\w+[)\]]\/)/, '')
				.replace(/#.*$/, '')
				.replace(/[).:]+$/, '')
		)
		.filter((word) => !/[<>*{}…=:]|^[/~-]|^\.\w+\.ts$/.test(word))
		.filter(
			(word) =>
				/\w\.(ts|js|svelte|css|html|json|sh|yml|md|sql|webmanifest)$/.test(word) ||
				/^(src|tests|scripts|docs|static|artwork|design|\.github|\.claude|lib|\$lib)\/./.test(
					word
				) ||
				/^([a-z]+\/)+[A-Z]\w*[a-z]\w*$/.test(word)
		);
}

it('every path and every command in the docs exists', () => {
	const { scripts } = JSON.parse(readFileSync('package.json', 'utf8'));
	const gone = DOCS.flatMap((doc) =>
		readFileSync(doc, 'utf8')
			.split('\n')
			.flatMap((line, index) => {
				const paths = pathsIn(line).filter((path) => !(path in NOT_OURS) && !exists(path));
				const commands = [...line.matchAll(/npm run ([\w:-]+)/g)]
					.map(([, name]) => name)
					.filter((name) => !(name in scripts))
					.map((name) => `npm run ${name}`);
				return [...new Set([...paths, ...commands])].map((name) => `${doc}:${index + 1}  ${name}`);
			})
	);
	assert.deepEqual(gone, []);
});

it('every component DESIGN-SYSTEM.md presents exists, and all of ui/ is in it', () => {
	const text = readFileSync('docs/DESIGN-SYSTEM.md', 'utf8');
	// Its components are the bold names: **Card · AvatarStack**, **`UnitPanel`**.
	const bold = [...text.matchAll(/\*\*([^*]+)\*\*/g)].flatMap(([, words]) =>
		[...words.matchAll(/(?<![\w-])[A-Z][a-z]+(?:[A-Z][a-z]+)+(?!\w)/g)].map(([name]) => name)
	);
	assert.ok(bold.length > 30, 'the pattern no longer finds the names');
	assert.deepEqual(
		[...new Set(bold)].filter((name) => !FILES.some((file) => file.endsWith(`/${name}.svelte`))),
		[]
	);

	const primitives = readdirSync('src/lib/components/ui')
		.filter((file) => file.endsWith('.svelte'))
		.map((file) => file.replace('.svelte', ''));
	assert.deepEqual(
		primitives.filter((name) => !new RegExp(`\\b${name}\\b`).test(text)),
		[]
	);
});
