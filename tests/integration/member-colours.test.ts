/**
 * The member palette got darker (→ DECISIONS #398), and the hex is stored: migration
 * 0037 has to move every member, guest and departed housemate to the new shade of
 * the colour they had, or `isMemberColor` stops knowing them.
 */
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import { describe, it } from 'vitest';
import { MEMBER_COLORS } from '$lib/member-colors';

/** The palette before, in the order of `MEMBER_COLORS`. */
const BEFORE = [
	'#5F8D72',
	'#C67C51',
	'#5C7FA3',
	'#D69B4A',
	'#9A6B8F',
	'#478A8C',
	'#6E70A8',
	'#B9666F'
];

describe('migration 0037: member colours', () => {
	it('gives everyone the new shade of their own colour', () => {
		const migrations = readMigrationFiles({ migrationsFolder: 'src/lib/server/db/migrations' });
		const target = migrations.findIndex((migration) =>
			migration.sql.some((statement) => /UPDATE `ledger_people` SET `color`/.test(statement))
		);
		assert.ok(target > 0, 'the migration exists');

		const sqlite = new Database(':memory:');
		sqlite.pragma('foreign_keys = ON');
		const run = (index: number) => {
			for (const statement of migrations[index].sql) if (statement.trim()) sqlite.exec(statement);
		};
		for (let index = 0; index < target; index++) run(index);

		const now = Date.now();
		sqlite
			.prepare('INSERT INTO households (id, name, timezone, created_at) VALUES (?, ?, ?, ?)')
			.run('h', 'Home', 'Europe/Vienna', now);
		const user = sqlite.prepare(
			'INSERT INTO user (id, name, email, email_verified, created_at, updated_at) VALUES (?, ?, ?, 1, ?, ?)'
		);
		const member = sqlite.prepare(
			'INSERT INTO members (id, household_id, user_id, display_name, color, role, joined_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
		);
		const person = sqlite.prepare(
			"INSERT INTO ledger_people (id, household_id, kind, name, color, created_at) VALUES (?, ?, 'guest', ?, ?, ?)"
		);
		BEFORE.forEach((color, index) => {
			user.run(`u${index}`, 'Someone', `${index}@example.com`, now, now);
			member.run(`m${index}`, 'h', `u${index}`, 'Someone', color, 'member', now);
			person.run(`p${index}`, 'h', 'Guest', color, now);
		});
		// However it was once written, and a colour the palette never had.
		person.run('p8', 'h', 'Lower case', '#d69b4a', now);
		person.run('p9', 'h', 'Not ours', '#123456', now);

		run(target);

		const colours = (table: string) =>
			(sqlite.prepare(`SELECT color FROM ${table} ORDER BY id`).all() as { color: string }[]).map(
				(row) => row.color
			);
		const now8 = MEMBER_COLORS.map((color) => color.value);
		assert.deepEqual(colours('members'), now8);
		assert.deepEqual(colours('ledger_people'), [...now8, '#A36B0A', '#123456']);
	});
});
