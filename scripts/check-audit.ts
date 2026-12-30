/**
 * Known vulnerabilities in what production installs (→ docs/TESTING.md "The audit",
 * DECISIONS #374).
 *
 *   npm run check:audit
 *
 * Prints a `::warning::` per high or critical advisory and always exits 0: a new
 * advisory lands on a random day, and must not stop the unrelated fix that is being
 * merged on it. The ones that can't reach this app are in `ACCEPTED`, with the reason;
 * an entry that no longer applies is reported too, so the list can't go stale.
 */
import { spawnSync } from 'node:child_process';

export type Advisory = { name: string; severity: string; title: string; url: string };

/** By GHSA id: why it doesn't reach us, and what takes it away. */
export const ACCEPTED: Record<string, string> = {
	'GHSA-3r8g-jcqq-3p5j': 'remote functions are an experimental flag we do not set; fixed in Kit 3'
};

type Report = {
	vulnerabilities?: Record<string, { via: (string | Partial<Advisory>)[] }>;
};

export function review(report: Report, accepted: Record<string, string>) {
	const found = new Map<string, Advisory>();
	for (const [name, { via }] of Object.entries(report.vulnerabilities ?? {})) {
		for (const cause of via) {
			// A string names another package of the tree, which has its own entry.
			if (typeof cause === 'string' || !/^(high|critical)$/.test(cause.severity ?? '')) continue;
			const url = cause.url ?? '';
			found.set(url.split('/').pop() ?? '', {
				name,
				url,
				severity: cause.severity ?? '',
				title: cause.title ?? ''
			});
		}
	}
	return {
		open: [...found].filter(([id]) => !(id in accepted)).map(([, advisory]) => advisory),
		stale: Object.keys(accepted).filter((id) => !found.has(id))
	};
}

function main() {
	const { stdout } = spawnSync('npm', ['audit', '--omit=dev', '--json'], {
		encoding: 'utf8',
		timeout: 60_000,
		maxBuffer: 64 * 1024 * 1024
	});
	let report: Report | null = null;
	try {
		report = JSON.parse(stdout) as Report;
	} catch {
		// Falls through: the registry answered with nothing we can read.
	}
	if (!report?.vulnerabilities) {
		return console.log('::warning::npm audit gave no answer; nothing was checked.');
	}

	const { open, stale } = review(report, ACCEPTED);
	for (const { name, severity, title, url } of open) {
		console.log(`::warning::${severity}: ${name}: ${title} (${url})`);
	}
	for (const id of stale) {
		console.log(`::warning::${id} no longer applies: take it out of scripts/check-audit.ts`);
	}
	if (!open.length && !stale.length) console.log('No open high or critical advisory.');
}

if (import.meta.url === `file://${process.argv[1]}`) main();
