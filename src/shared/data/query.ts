import { compareText, isChecked, parseDate, parseNumber } from '../values';

/** Plain functions to filter, sort and group rows. Tables, boards and charts all use them. */

export const FIELD_TYPES = ['text', 'number', 'date', 'checkbox', 'select', 'link'] as const;
export type FieldType = (typeof FIELD_TYPES)[number];

export interface DataRow {
	name: string;
	values: Record<string, unknown>;
	/** Times in milliseconds, for rows that are notes. */
	created?: number;
	changed?: number;
}

/** Fields that come from the file, not from its properties. */
export const NAME = 'file.name';
export const CREATED = 'file.ctime';
export const CHANGED = 'file.mtime';

// --- Reading values ---

function localDate(time: number | undefined): string | null {
	if (time === undefined) return null;
	const date = new Date(time);
	const two = (n: number) => String(n).padStart(2, '0');
	return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

export function valueOf(row: DataRow, key: string): unknown {
	if (key === NAME) return row.name;
	if (key === CREATED) return localDate(row.created);
	if (key === CHANGED) return localDate(row.changed);
	return row.values[key];
}

export function isEmpty(value: unknown): boolean {
	return value == null || value === '' || (Array.isArray(value) && value.every(isEmpty));
}

/** The separate values of a property, without empty ones. */
export function toList(value: unknown): unknown[] {
	return (Array.isArray(value) ? value : [value]).filter((v) => !isEmpty(v));
}

/** What to show for a link like `[[Folder/Note|Text]]`, or null when it is not a link. */
export function linkLabel(text: string): string | null {
	const [, target, alias] = /^\[\[([^\]|]+)(?:\|([^\]]*))?\]\]$/.exec(text.trim()) ?? [];
	if (target === undefined) return null;
	return alias?.trim() || (target.split('/').pop() ?? target).replace(/\.md$/, '');
}

export function toText(value: unknown): string {
	if (value == null) return '';
	if (Array.isArray(value)) return value.map(toText).join(', ');
	// Nested YAML has no text of its own.
	const text = typeof value === 'string' ? value : JSON.stringify(value);
	return linkLabel(text) ?? text;
}

export function toNumber(value: unknown): number | null {
	if (typeof value === 'number') return Number.isFinite(value) ? value : null;
	return typeof value === 'string' ? parseNumber(value) : null;
}

/** The day as `YYYY-MM-DD`. Reads dates with a time too. */
export function toDate(value: unknown): string | null {
	if (typeof value !== 'string') return null;
	return parseDate(/^(\d{4}-\d{2}-\d{2})[T ]\d/.exec(value.trim())?.[1] ?? value);
}

export function toBoolean(value: unknown): boolean {
	return typeof value === 'boolean' ? value : typeof value === 'string' && isChecked(value);
}

// --- Filters ---

export const OPERATORS = [
	'is', 'is not', 'contains', 'does not contain', '>', '>=', '<', '<=', 'is empty', 'is not empty',
] as const;
export type Operator = (typeof OPERATORS)[number];

export interface Filter {
	field: string;
	op: Operator;
	/** One value, or a list of which any may match. */
	value?: unknown;
}

const OPERATORS_OF: Record<FieldType, Operator[]> = {
	text: ['contains', 'does not contain', 'is', 'is not', 'is empty', 'is not empty'],
	number: ['is', 'is not', '>', '>=', '<', '<=', 'is empty', 'is not empty'],
	date: ['is', '>', '>=', '<', '<=', 'is empty', 'is not empty'],
	checkbox: ['is'],
	select: ['is', 'is not', 'is empty', 'is not empty'],
	link: ['is', 'is not', 'contains', 'is empty', 'is not empty'],
};

export const operatorsOf = (type: FieldType): Operator[] => OPERATORS_OF[type];

export const needsValue = (op: Operator) => op !== 'is empty' && op !== 'is not empty';

/** A value in the form it is compared in. */
function comparable(value: unknown, type: FieldType): string | number | boolean | null {
	if (type === 'checkbox') return toBoolean(value);
	if (isEmpty(value)) return null;
	if (type === 'number') return toNumber(value);
	if (type === 'date') return toDate(value);
	return toText(value).trim().toLowerCase();
}

function passes(row: DataRow, { field, op, value }: Filter, type: FieldType): boolean {
	const actual = valueOf(row, field);
	if (op === 'is empty') return isEmpty(actual);
	if (op === 'is not empty') return !isEmpty(actual);
	if (isEmpty(value)) return true; // not filled in yet

	if (op === 'is' || op === 'is not') {
		const wanted = toList(value).map((v) => comparable(v, type));
		const found = (type === 'checkbox' ? [actual] : toList(actual)).some((v) => {
			const item = comparable(v, type);
			return item !== null && wanted.includes(item);
		});
		return found === (op === 'is');
	}
	if (op === 'contains' || op === 'does not contain') {
		const found = toText(actual).toLowerCase().includes(toText(value).trim().toLowerCase());
		return found === (op === 'contains');
	}

	const a = comparable(actual, type);
	const b = comparable(value, type);
	if (a === null || b === null) return false;
	if (op === '>') return a > b;
	if (op === '>=') return a >= b;
	return op === '<' ? a < b : a <= b;
}

/** The rows that pass every filter. Filters on fields that do not exist are left out. */
export function filterRows<R extends DataRow>(rows: R[], filters: Filter[], typeOf: (key: string) => FieldType | undefined): R[] {
	const active = filters.flatMap((filter) => {
		const type = typeOf(filter.field);
		return type ? [{ filter, type }] : [];
	});
	return active.length ? rows.filter((row) => active.every(({ filter, type }) => passes(row, filter, type))) : rows;
}

// --- Sorting ---

export type Direction = 'asc' | 'desc';

export interface Sort {
	field: string;
	direction: Direction;
}

/** Rows without a value go last in both directions. `order` is the order of a select field's options. */
export function sortRows<R extends DataRow>(rows: R[], sort: Sort, type: FieldType, order: string[] = []): R[] {
	const position = new Map(order.map((name, i) => [name, i]));
	const read = (row: R) => {
		const value = valueOf(row, sort.field);
		if (type !== 'select') return comparable(value, type);
		return isEmpty(value) ? null : (position.get(toText(toList(value)[0])) ?? order.length);
	};
	const sign = sort.direction === 'asc' ? 1 : -1;
	return rows
		.map((row) => ({ row, value: read(row) }))
		.sort((a, b) => {
			if (a.value === null || b.value === null) {
				if (a.value !== b.value) return a.value === null ? 1 : -1;
			} else {
				const result = typeof a.value === 'string'
					? compareText(a.value, String(b.value))
					: Number(a.value) - Number(b.value);
				if (result) return result * sign;
			}
			return compareText(a.row.name, b.row.name);
		})
		.map(({ row }) => row);
}

// --- Groups ---

export const PERIODS = ['day', 'week', 'month', 'quarter', 'year'] as const;
export type Period = (typeof PERIODS)[number];

export interface Group<R extends DataRow> {
	/** Text of the value, or the period such as `2026-07`. Empty for rows without a value. */
	key: string;
	/** The value as it is in the first row. */
	value: unknown;
	rows: R[];
}

const isoDay = (date: Date) => date.toISOString().slice(0, 10);

function addDays(day: string, days: number): string {
	const date = new Date(day);
	date.setUTCDate(date.getUTCDate() + days);
	return isoDay(date);
}

export function periodOf(day: string, period: Period): string {
	if (period === 'day') return day;
	if (period === 'month') return day.slice(0, 7);
	if (period === 'year') return day.slice(0, 4);
	if (period === 'quarter') return `${day.slice(0, 4)}-Q${Math.ceil(Number(day.slice(5, 7)) / 3)}`;
	return addDays(day, -((new Date(day).getUTCDay() + 6) % 7)); // the Monday
}

function nextPeriod(key: string, period: Period): string {
	if (period === 'day') return addDays(key, 1);
	if (period === 'week') return addDays(key, 7);
	const year = Number(key.slice(0, 4));
	if (period === 'year') return String(year + 1).padStart(4, '0');
	const part = Number(key.slice(period === 'quarter' ? 6 : 5)) + 1;
	if (period === 'quarter') return part > 4 ? `${year + 1}-Q1` : `${year}-Q${part}`;
	return part > 12 ? `${year + 1}-01` : `${year}-${String(part).padStart(2, '0')}`;
}

/** Every period from the first to the last, so months without rows are not skipped. */
export function periodsBetween(first: string, last: string, period: Period, limit = 400): string[] {
	const keys: string[] = [];
	for (let key = first; key <= last; key = nextPeriod(key, period)) {
		if (keys.length >= limit) return [];
		keys.push(key);
	}
	return keys;
}

/** Puts rows with the same value together. A row with a list is in several groups. */
export function groupRows<R extends DataRow>(
	rows: R[],
	field: string,
	type: FieldType,
	{ period = 'month', order = [] }: { period?: Period; order?: string[] } = {},
): Group<R>[] {
	const groups = new Map<string, Group<R>>();
	const add = (key: string, value: unknown, row: R) => {
		const group = groups.get(key) ?? { key, value, rows: [] };
		if (!group.rows.includes(row)) group.rows.push(row);
		groups.set(key, group);
	};

	for (const row of rows) {
		const value = valueOf(row, field);
		if (type === 'checkbox') {
			add(toBoolean(value) ? 'Yes' : 'No', toBoolean(value), row);
			continue;
		}
		const list = toList(value);
		if (!list.length) add('', null, row);
		for (const item of list) {
			const day = type === 'date' ? toDate(item) : null;
			if (type === 'date') add(day ? periodOf(day, period) : '', item, row);
			else add(toText(item), item, row);
		}
	}

	const position = new Map(order.map((name, i) => [name, i]));
	return [...groups.values()].sort((a, b) => {
		if (!a.key || !b.key) return a.key ? -1 : 1;
		const byOrder = (position.get(a.key) ?? order.length) - (position.get(b.key) ?? order.length);
		return byOrder || (type === 'date' ? (a.key < b.key ? -1 : 1) : compareText(a.key, b.key));
	});
}

// --- Totals ---

export const SUMMARIES = ['count', 'sum', 'average'] as const;
export type RowSummary = (typeof SUMMARIES)[number];

/** Null when there are no numbers to take the average of. */
export function summarizeRows(rows: DataRow[], summary: RowSummary, field?: string): number | null {
	if (summary === 'count' || !field) return rows.length;
	const numbers = rows.flatMap((row) => toList(valueOf(row, field)).map(toNumber)).filter((n) => n !== null);
	const sum = numbers.reduce((a, b) => a + b, 0);
	if (summary === 'sum') return Number(sum.toPrecision(12)); // no 0.30000000000000004
	return numbers.length ? sum / numbers.length : null;
}
