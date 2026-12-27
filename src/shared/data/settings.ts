import { colorAt, readColor } from '../colors';
import type { Color } from '../colors';
import { FIELD_TYPES, OPERATORS, toList, toText, valueOf } from './query';
import type { DataRow, FieldType, Filter } from './query';

/** Parts of the YAML settings that databases and charts share. */

/** YAML as it is written. Edits change this, so keys we do not know are kept. */
export type Raw = Record<string, unknown>;

export const isRaw = (value: unknown): value is Raw =>
	typeof value === 'object' && value !== null && !Array.isArray(value);

export const text = (value: unknown): string | undefined =>
	typeof value === 'string' && value.trim() ? value : typeof value === 'number' ? String(value) : undefined;

export const list = (value: unknown): unknown[] => (Array.isArray(value) ? (value as unknown[]) : []);

export interface Option {
	name: string;
	color: Color;
}

export interface FieldDef {
	key: string; // the property name in the row notes
	label: string; // the column title
	type: FieldType;
	options: { name: string; color?: Color }[];
}

export function parseFields(value: unknown): FieldDef[] {
	const seen = new Set<string>();
	return list(value).flatMap((raw) => {
		const key = isRaw(raw) ? text(raw.key) : text(raw);
		if (!key || seen.has(key)) return [];
		seen.add(key);
		const field = isRaw(raw) ? raw : {};
		return [{
			key,
			label: text(field.label) ?? key,
			type: FIELD_TYPES.find((t) => t === field.type) ?? 'text',
			options: list(field.options).flatMap((option) => {
				const name = isRaw(option) ? text(option.name) : text(option);
				return name ? [{ name, color: readColor(isRaw(option) ? option.color : undefined) }] : [];
			}),
		}];
	});
}

/** The options of a select field: those in the settings, then others found in the rows. */
export function optionsOf(field: FieldDef, rows: DataRow[]): Option[] {
	const known = new Set(field.options.map((o) => o.name));
	const found = new Set(rows.flatMap((row) => toList(valueOf(row, field.key)).map(toText)));
	const others = [...found].filter((name) => !known.has(name)).sort((a, b) => a.localeCompare(b));
	return [...field.options, ...others.map((name) => ({ name, color: undefined }))]
		.map(({ name, color }, i) => ({ name, color: color ?? colorAt(i) }));
}

// --- Filters ---

/** A filter and its place in the YAML list, where there can also be items we cannot read. */
export interface SavedFilter extends Filter {
	index: number;
}

export function parseFilters(value: unknown): SavedFilter[] {
	return list(value).flatMap((raw, index) => {
		if (!isRaw(raw)) return [];
		const field = text(raw.field);
		const op = OPERATORS.find((o) => o === raw.op);
		return field && op ? [{ field, op, value: raw.value, index }] : [];
	});
}

export type FilterEdit =
	| { add: Filter }
	| { index: number; change: Partial<Filter> }
	| { remove: number };

/** Changes the `filters` of a view or a chart. */
export function editFilters(target: Raw, edit: FilterEdit): void {
	const filters = list(target.filters);
	if ('add' in edit) {
		filters.push({ ...edit.add });
	} else if ('remove' in edit) {
		filters.splice(edit.remove, 1);
	} else {
		const filter = filters[edit.index];
		if (isRaw(filter)) assign(filter, edit.change);
	}
	assign(target, { filters: filters.length ? filters : undefined });
}

/** Like Object.assign, but `undefined` removes the key. */
export function assign(target: Raw, change: object): void {
	for (const [key, value] of Object.entries(change)) {
		if (value === undefined) delete target[key];
		else target[key] = value;
	}
}
