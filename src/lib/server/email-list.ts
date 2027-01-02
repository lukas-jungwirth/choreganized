/**
 * A variable that lists email addresses (`ADMIN_EMAILS`, `ALLOWED_EMAILS`) as a
 * set: comma-separated, case and spaces ignored, blanks dropped.
 */
export function emailList(value: string | undefined): Set<string> {
	return new Set(
		(value ?? '')
			.split(',')
			.map((email) => email.trim().toLowerCase())
			.filter(Boolean)
	);
}
