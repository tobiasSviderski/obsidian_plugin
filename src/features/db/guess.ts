import type { DataRow, FieldType } from '../../shared/data/query';

const MAX_FIELDS = 6;

/** Properties that Obsidian or this plugin use for the look of a note. */
const NOT_FIELDS = new Set(['position', 'aliases', 'cssclasses', 'cover', 'cover-position', 'icon']);

export function guessType(values: unknown[]): FieldType {
	const all = values.flat();
	const every = (test: (v: unknown) => boolean) => all.length > 0 && all.every(test);
	const isText = (pattern: RegExp) => (v: unknown) => typeof v === 'string' && pattern.test(v);

	if (every((v) => typeof v === 'number')) return 'number';
	if (every((v) => typeof v === 'boolean')) return 'checkbox';
	if (every(isText(/^\d{4}-\d{2}-\d{2}/))) return 'date';
	if (every(isText(/^\[\[.+\]\]$/))) return 'link';
	// A few short texts used again and again look like options.
	const different = new Set(all).size;
	return every(isText(/^.{1,24}$/)) && different <= 8 && all.length >= different * 2 ? 'select' : 'text';
}

/** The properties of the rows and their values, without empty ones. */
function propertiesOf(rows: DataRow[]): Map<string, unknown[]> {
	const found = new Map<string, unknown[]>();
	for (const row of rows) {
		for (const [key, value] of Object.entries(row.values)) {
			if (NOT_FIELDS.has(key) || value === null || value === '') continue;
			const values = found.get(key);
			if (values) values.push(value);
			else found.set(key, [value]);
		}
	}
	return found;
}

/** Properties in the notes that are not fields yet. */
export function unusedProperties(rows: DataRow[], fields: { key: string }[]): Map<string, unknown[]> {
	const found = propertiesOf(rows);
	for (const { key } of fields) found.delete(key);
	return found;
}

/** The properties that most rows have, in the order they are written. */
export function guessFields(rows: DataRow[]): { key: string; type: FieldType }[] {
	const found = [...propertiesOf(rows)];
	const useful = ([key, values]: [string, unknown[]]) => {
		if (key === 'name' || key === 'title') return false; // the note's own name is a column already
		const same = values.every((v) => v === values[0]);
		return !(same && rows.length > 2 && values.length === rows.length); // like `type: task` in every note
	};
	const most = new Set(
		found.filter(useful).sort((a, b) => b[1].length - a[1].length).slice(0, MAX_FIELDS).map(([key]) => key));
	return found.filter(([key]) => most.has(key)).map(([key, values]) => ({ key, type: guessType(values) }));
}
