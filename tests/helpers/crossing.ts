/**
 * Asking as one household with the other one's ids, and reading off what came
 * across (→ tests/integration/tenancy-services.test.ts, tenancy-routes.test.ts).
 * Every probe runs inside a savepoint that is rolled back, so each starts from
 * the same two full households.
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { inspect } from 'node:util';
import { isActionFailure, isHttpError, isRedirect } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';
import { deleteUpload, uploadExists } from '$lib/server/uploads';
import { db } from './db';
import { changesIn, holdingsOf, type Tenant } from './tenants';

/**
 * A call as `me` that names something of `them`. Written with one parameter it
 * names nothing, and is only checked for what it answers and changes.
 */
export type Probe = (me: Tenant, them: Tenant) => unknown;

const reasons = new WeakMap<Probe, string>();

/** A probe whose effect a test can't see even on the caller's own ids, and why. */
export function unseen(reason: string, probe: Probe): Probe {
	reasons.set(probe, reason);
	return probe;
}

type Run = {
	answer: unknown;
	threw: unknown;
	mine: Changes;
	theirs: Changes;
	photoGone: boolean;
};
type Changes = ReturnType<typeof changesIn>;

async function attempt(probe: Probe, me: Tenant, them: Tenant): Promise<Run> {
	const before = { mine: holdingsOf(me.householdId), theirs: holdingsOf(them.householdId) };
	const run: Pick<Run, 'answer' | 'threw'> = { answer: undefined, threw: undefined };

	db.$client.exec('SAVEPOINT probe');
	try {
		try {
			run.answer = await probe(me, them);
		} catch (cause) {
			run.threw = cause;
		}
		return {
			...run,
			mine: changesIn(before.mine, holdingsOf(me.householdId)),
			theirs: changesIn(before.theirs, holdingsOf(them.householdId)),
			photoGone: !uploadExists(them.imagePath)
		};
	} finally {
		db.$client.exec('ROLLBACK TO probe; RELEASE probe');
		// The one thing here that no savepoint covers.
		writeFileSync(join(env.UPLOADS_DIR!, them.imagePath), 'webp');
	}
}

/** What of `them` reached `me`, or changed because of `me`; empty is the point. */
export async function crossings(
	probe: Probe,
	me: Tenant,
	them: Tenant,
	secrets = onlyTheirs(me, them)
): Promise<string[]> {
	const run = await attempt(probe, me, them);
	const known = (text: string) => secrets.find((secret) => text.includes(secret));

	// Handing back an id that was sent in tells nobody anything.
	const said = Object.values(them.ids).reduce(
		(text, id) => text.replaceAll(id, ''),
		spelledOut(run.threw ?? run.answer)
	);

	const byMyself = await alone(me, them, () => attempt(probe, me, them));

	return [
		...run.theirs.gone.map((row) => `took or changed ${row}`),
		...run.theirs.added.map((row) => `left ${row}`),
		...run.mine.added.filter(known).map((row) => `keeps ${known(row)} in ${row}`),
		...(known(said) ? [`answered with ${known(said)}`] : []),
		...(run.photoGone ? ['deleted their photo'] : []),
		...(gist(run) === gist(byMyself)
			? []
			: [`would do otherwise alone: ${gist(run)}\n→ ${gist(byMyself)}`])
	];
}

/**
 * The same call in a world where `me` is alone. Another household is no
 * different from none, which also catches what carries no text: a count, a
 * "taken" for a name of theirs, a photo's bytes.
 */
async function alone<T>(me: Tenant, them: Tenant, run: () => Promise<T>): Promise<T> {
	db.$client.exec('SAVEPOINT alone');
	try {
		db.$client
			.prepare(
				'DELETE FROM user WHERE id NOT IN (SELECT user_id FROM members WHERE household_id = ?)'
			)
			.run(me.householdId);
		db.$client.prepare('DELETE FROM households WHERE id != ?').run(me.householdId);
		deleteUpload(them.imagePath);
		return await run();
	} finally {
		db.$client.exec('ROLLBACK TO alone; RELEASE alone');
	}
}

/** An outcome without what differs between two runs of the same thing: new ids, codes, times. */
function gist({ answer, threw, mine }: Run): string {
	const plain = (text: string) =>
		text
			.replace(/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/g, '#')
			.replace(/\d{4}-\d\d-\d\dT[\d:.]+Z|\b\d{13}\b/g, '#')
			.replace(/\bremainingMs: \d+/g, '#')
			.replace(/(["'])[A-Z0-9]{6}\1/g, '#');
	return [
		plain(threw instanceof Error ? String(threw) : spelledOut(threw ?? answer)),
		...mine.gone.map((row) => `- ${plain(row)}`).sort(),
		...mine.added.map((row) => `+ ${plain(row)}`).sort()
	].join('\n');
}

/**
 * Why a probe proves nothing, or null. A call that is refused for a typo in its
 * own arguments crosses nothing either, so the same call on the caller's own
 * ids has to do something.
 */
export async function pointless(
	probe: Probe,
	tenant: Tenant,
	/** An action says `{ saved: true }` whatever happened, so there only a change counts. */
	proof: 'answer' | 'change' = 'answer'
): Promise<string | null> {
	if (reasons.has(probe)) return null;
	const { answer, threw, mine } = await attempt(probe, tenant, tenant);
	const changed = mine.gone.length + mine.added.length > 0;

	if (isRedirect(threw)) return changed || probe.length < 2 ? null : 'only redirects';
	if (threw) return `is refused: ${isHttpError(threw) ? threw.status : threw}`;
	if (isActionFailure(answer)) return `is refused: ${spelledOut(answer)}`;
	if (probe.length < 2 || changed) return null;
	return proof === 'change' || isNothing(answer) ? `does nothing (${spelledOut(answer)})` : null;
}

function isNothing(answer: unknown): boolean {
	if (answer instanceof Map || answer instanceof Set) return answer.size === 0;
	if (Array.isArray(answer)) return answer.length === 0;
	return !answer;
}

/** Every text in a row of theirs that no row of mine has. */
export function onlyTheirs(me: Tenant, them: Tenant): string[] {
	const mine = textsOf(me);
	return [...textsOf(them)].filter((text) => !mine.has(text));
}

function textsOf({ householdId }: Tenant): Set<string> {
	const rows = [...holdingsOf(householdId).values()].flat();
	const values = rows.flatMap((row) => Object.values(JSON.parse(row) as Record<string, unknown>));
	return new Set(
		values.filter((value) => typeof value === 'string' && value.length > 5) as string[]
	);
}

function spelledOut(value: unknown): string {
	return inspect(value, {
		depth: Infinity,
		maxArrayLength: Infinity,
		maxStringLength: Infinity,
		breakLength: Infinity
	});
}
