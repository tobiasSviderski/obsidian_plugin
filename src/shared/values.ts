export const COLUMN_TYPES = ['text', 'number', 'checkbox', 'date'] as const;
export type ColumnType = (typeof COLUMN_TYPES)[number];

/** `total` adds up numbers and counts ticked checkboxes. */
export type Summary = 'total' | 'average';

/** Orders text as people do: `Task 2` before `Task 10`. Shared, because making a collator is slow. */
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
export const compareText = (a: string, b: string): number => collator.compare(a, b);

// --- Numbers ---

/** Reads `2 100`, `1,500.25`, `1.500,25` and `2,5`. Anything else is not a number. */
export function parseNumber(text: string): number | null {
	let t = text.replace(/\s/g, '').replace(/^\u2212/, '-');
	if (/^[+-]?[1-9]\d{0,2}(,\d{3})+(\.\d+)?$/.test(t)) t = t.replace(/,/g, '');
	else if (/^[+-]?[1-9]\d{0,2}(\.\d{3})+,\d+$/.test(t)) t = t.replace(/\./g, '').replace(',', '.');
	else t = t.replace(/^([+-]?\d*),(\d+)$/, '$1.$2');
	return /^[+-]?(\d+\.?\d*|\.\d+)$/.test(t) ? Number(t) : null;
}

/** How many decimals to show: `1.50` keeps its zero, `1,500` has none. */
function decimalsOf(text: string): number {
	const value = parseNumber(text);
	if (value === null) return 0;
	const needed = /\.(\d+)$/.exec(String(value))?.[1]?.length ?? 0;
	const written = /[.,](\d+)$/.exec(text.trim())?.[1]?.length ?? 0;
	return written === 3 ? needed : Math.max(written, needed);
}

function formatWith(value: number, decimals: number): string {
	const digits = Math.min(decimals, 20);
	return value.toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

/** The number in the reader's own format, or null when the text is not a number. */
export function formatNumber(text: string): string | null {
	const value = parseNumber(text);
	return value === null ? null : formatWith(value, decimalsOf(text));
}

/** A number as people write it. Years stay `2026`, without a separator. */
export function showNumber(value: number): string {
	return value.toLocaleString(undefined, { maximumFractionDigits: 10, useGrouping: Math.abs(value) >= 10000 });
}

// --- Checkboxes ---

export function isChecked(text: string): boolean {
	return /^(\[x\]|x|✓|✔|✅|yes|true)$/i.test(text.trim());
}

export function toggleChecked(text: string): string {
	return isChecked(text) ? '[ ]' : '[x]';
}

// --- Dates ---

/** Reads `2026-12-18` and `18.12.2026`. Returns `YYYY-MM-DD`, or null. */
export function parseDate(text: string): string | null {
	const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text.trim());
	const dotted = /^(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})$/.exec(text.trim());
	const parts = iso ? iso.slice(1) : (dotted?.slice(1).reverse() ?? []);
	const [year, month, day] = parts.map(Number);
	if (!year || !month || !day) return null;

	const date = new Date(Date.UTC(year, month - 1, day));
	const real = date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
	return real ? date.toISOString().slice(0, 10) : null;
}

export function formatDate(text: string): string | null {
	const iso = parseDate(text);
	if (!iso) return null;
	return new Date(iso).toLocaleDateString(undefined, {
		day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
	});
}

// --- Sorting and totals ---

function sortValue(text: string, type: ColumnType): number | string | null {
	if (type === 'checkbox') return isChecked(text) ? 1 : 0;
	if (type === 'number') return parseNumber(text);
	if (type === 'date') return parseDate(text);
	return text.trim() || null;
}

/** Cells without a usable value go last in both directions. */
export function compareCells(a: string, b: string, type: ColumnType, direction: 'asc' | 'desc'): number {
	const x = sortValue(a, type);
	const y = sortValue(b, type);
	if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
	const order =
		typeof x === 'number' && typeof y === 'number'
			? x - y
			: compareText(String(x), String(y));
	return direction === 'asc' ? order : -order;
}

/** The text under a column in the totals row. */
export function summarize(column: { type: ColumnType; summary?: Summary }, cells: string[]): string {
	if (!column.summary) return '';
	if (column.type === 'checkbox') return `${cells.filter(isChecked).length} of ${cells.length}`;
	if (column.type !== 'number') return '';

	const values = cells.map(parseNumber).filter((v) => v !== null);
	const decimals = Math.max(0, ...cells.map(decimalsOf));
	const sum = values.reduce((a, b) => a + b, 0);
	if (column.summary === 'total') return formatWith(sum, decimals);
	if (!values.length) return '';
	const average = sum / values.length;
	return formatWith(average, Math.max(decimals, Number.isInteger(average) ? 0 : 2));
}
