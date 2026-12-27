import { colorAt, readColor } from '../../shared/colors';
import type { Color } from '../../shared/colors';
import {
	NAME,
	PERIODS,
	SUMMARIES,
	filterRows,
	groupRows,
	periodsBetween,
	summarizeRows,
} from '../../shared/data/query';
import type { DataRow, Period, RowSummary } from '../../shared/data/query';
import { optionsOf, parseFilters, text } from '../../shared/data/settings';
import type { FieldDef, Raw, SavedFilter } from '../../shared/data/settings';

export const CHART_TYPES = ['bar', 'line', 'pie'] as const;
export type ChartType = (typeof CHART_TYPES)[number];

export interface ChartSettings {
	type: ChartType;
	title?: string;
	/** The field that makes the bars, points or slices. */
	group?: string;
	/** How dates are put together. */
	by: Period;
	/** The number field to add up. Without it, rows are counted. */
	value?: string;
	summary: RowSummary;
	color: Color;
	filters: SavedFilter[];
}

export interface Point {
	key: string;
	/** Short text for the axis. */
	label: string;
	/** Full text for the tooltip. */
	name: string;
	value: number | null; // null: no numbers to take an average of
	color?: Color;
}

export interface ChartData {
	points: Point[];
	/** Groups that did not fit. */
	left: number;
}

/** More groups than this cannot be read. */
const MAX_GROUPS = 60;
const MAX_SLICES = 8;

export function parseChart(raw: Raw): ChartSettings {
	const value = text(raw.value);
	const summary = SUMMARIES.find((s) => s === raw.summary);
	return {
		type: CHART_TYPES.find((t) => t === raw.type) ?? 'bar',
		title: text(raw.title),
		group: text(raw.group),
		by: PERIODS.find((p) => p === raw.by) ?? 'month',
		value,
		summary: value ? (summary ?? 'sum') : 'count',
		color: readColor(raw.color) ?? 'purple',
		filters: parseFilters(raw.filters),
	};
}

/** The field to group by when none is chosen: a status, or else a date. */
export function defaultGroup(fields: FieldDef[]): string {
	const field = fields.find((f) => f.type === 'select') ?? fields.find((f) => f.type === 'date')
		?? fields.find((f) => f.type !== 'number') ?? fields[0];
	return field?.key ?? NAME;
}

/** `2026-07` becomes `Jul`, or `Jul 2026`. */
export function periodLabel(key: string, period: Period, withYear: boolean): string {
	if (period === 'year') return key;
	if (period === 'quarter') return withYear ? `${key.slice(5)} ${key.slice(0, 4)}` : key.slice(5);
	return new Date(period === 'month' ? `${key}-01` : key).toLocaleDateString(undefined, {
		timeZone: 'UTC',
		month: 'short',
		day: period === 'month' ? undefined : 'numeric',
		year: withYear ? 'numeric' : undefined,
	});
}

/** The biggest slices, and one for the rest. */
function foldSlices(points: Point[], settings: ChartSettings, rowsOf: (point: Point) => DataRow[]): Point[] {
	const shown = points.filter((p) => p.value !== null && p.value > 0).sort((a, b) => (b.value ?? 0) - (a.value ?? 0));
	const colored = shown.map((p, i) => ({ ...p, color: p.color ?? (p.key ? colorAt(i % MAX_SLICES) : 'gray') }));
	if (colored.length <= MAX_SLICES) return colored;
	const rest = new Set(colored.slice(MAX_SLICES - 1).flatMap(rowsOf));
	return [
		...colored.slice(0, MAX_SLICES - 1),
		{ key: '\0other', label: 'Other', name: 'Other', value: summarizeRows([...rest], settings.summary, settings.value), color: 'gray' },
	];
}

export function chartData(rows: DataRow[], settings: ChartSettings, fields: FieldDef[]): ChartData {
	const field = fields.find((f) => f.key === (settings.group ?? defaultGroup(fields)));
	if (!field) return { points: [], left: 0 };
	const shown = filterRows(rows, settings.filters, (key) => fields.find((f) => f.key === key)?.type);
	const options = field.type === 'select' ? optionsOf(field, rows) : [];
	const groups = groupRows(shown, field.key, field.type, {
		period: settings.by,
		order: (options.length ? options : field.options).map((o) => o.name),
	});
	const byKey = new Map(groups.map((g) => [g.key, g]));

	let keys = groups.map((g) => g.key);
	const isDate = field.type === 'date';
	const dates = keys.filter((key) => key);
	const [first] = dates;
	const last = dates[dates.length - 1];
	if (isDate && settings.type !== 'pie' && first && last) {
		// Months without rows show as a gap. Rows without a date have no place on a time axis.
		const all = periodsBetween(first, last, settings.by);
		keys = all.length ? all : dates;
	}
	const withYear = first?.slice(0, 4) !== last?.slice(0, 4);

	const points = keys.map((key): Point => ({
		key,
		label: !key ? 'None' : isDate ? periodLabel(key, settings.by, withYear) : key,
		name: !key ? `No ${field.label.toLowerCase()}` : isDate ? periodLabel(key, settings.by, true) : key,
		value: summarizeRows(byKey.get(key)?.rows ?? [], settings.summary, settings.value),
		color: options.find((o) => o.name === key)?.color,
	}));

	if (settings.type === 'pie') {
		return { points: foldSlices(points, settings, (p) => byKey.get(p.key)?.rows ?? []), left: 0 };
	}
	if (isDate) return { points, left: 0 };
	return { points: points.slice(0, MAX_GROUPS), left: Math.max(0, points.length - MAX_GROUPS) };
}

/** What the numbers are, such as "Sum of estimate". */
export function valueLabel(settings: ChartSettings, fields: FieldDef[]): string {
	const field = fields.find((f) => f.key === settings.value);
	if (settings.summary === 'count' || !field) return 'Number of rows';
	return `${settings.summary === 'sum' ? 'Sum' : 'Average'} of ${field.label}`;
}

export function chartTitle(settings: ChartSettings, fields: FieldDef[]): string {
	if (settings.title) return settings.title;
	const field = fields.find((f) => f.key === (settings.group ?? defaultGroup(fields)));
	if (!field) return valueLabel(settings, fields);
	return `${valueLabel(settings, fields)} by ${field.type === 'date' ? settings.by : field.label}`;
}
