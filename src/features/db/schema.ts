import { parseYaml, stringifyYaml } from 'obsidian';
import { CHANGED, CREATED, NAME } from '../../shared/data/query';
import type { FieldType, Sort } from '../../shared/data/query';
import { isRaw, list, parseFields, parseFilters, text } from '../../shared/data/settings';
import type { FieldDef, Raw, SavedFilter } from '../../shared/data/settings';

export type { FieldDef } from '../../shared/data/settings';
export type { FieldType } from '../../shared/data/query';

export const VIEW_TYPES = ['table', 'board', 'chart'] as const;
export type ViewType = (typeof VIEW_TYPES)[number];

export interface ViewDef {
	name: string;
	type: ViewType;
	/** Its place in the YAML list. */
	index: number;
	/** Keys of the fields to show, in order. Without it, all of them. */
	fields?: string[];
	sort?: Sort;
	filters: SavedFilter[];
	/** Board: the field of the lanes. */
	group?: string;
	/** Chart: the same settings as in a chart block. */
	chart: Raw;
}

export interface DbConfig {
	folder: string;
	/** Notes in the folder that are not rows. */
	exclude: string[];
	fields: FieldDef[];
	views: ViewDef[];
}

/** Dates that come from the file and cannot be edited. */
export const FILE_DATES = [CREATED, CHANGED];

const FILE_LABELS: Record<string, string> = { [NAME]: 'Name', [CREATED]: 'Created', [CHANGED]: 'Last changed' };

/** The definition of a field, also for those that come from the file. */
export function fieldOf(fields: FieldDef[], key: string): FieldDef | undefined {
	const own = fields.find((f) => f.key === key);
	const label = FILE_LABELS[key];
	if (!label) return own;
	const type = key === NAME ? 'text' : 'date';
	return { key, label: own && own.label !== key ? own.label : label, type, options: [] };
}

export const typeOf = (fields: FieldDef[]) => (key: string): FieldType | undefined => fieldOf(fields, key)?.type;

export function parseRaw(source: string): Raw {
	const raw: unknown = parseYaml(source);
	return isRaw(raw) ? raw : {};
}

export function formatRaw(raw: Raw): string {
	return stringifyYaml(raw).trimEnd();
}

/** The note of `database: "[[Tasks]]"`. Without quotes YAML reads it as a list in a list. */
export function parseDatabaseLink(raw: Raw): string | null {
	const value = list(raw.database).flat()[0] ?? raw.database;
	return text(value)?.replace(/^\[\[|\]\]$/g, '').replace(/\|.*$/, '').trim() || null;
}

function parseView(raw: unknown, index: number): ViewDef[] {
	if (!isRaw(raw)) return [];
	const type = VIEW_TYPES.find((t) => t === raw.type) ?? 'table';
	const sort = isRaw(raw.sort) ? raw.sort : {};
	const sortField = text(sort.field);
	return [{
		name: text(raw.name) ?? type.charAt(0).toUpperCase() + type.slice(1),
		type,
		index,
		fields: Array.isArray(raw.fields) ? list(raw.fields).flatMap((key) => text(key) ?? []) : undefined,
		sort: sortField ? { field: sortField, direction: sort.direction === 'desc' ? 'desc' : 'asc' } : undefined,
		filters: parseFilters(raw.filters),
		group: text(raw.group),
		chart: isRaw(raw.chart) ? raw.chart : {},
	}];
}

export function parseDbConfig(source: string): DbConfig {
	const raw = parseRaw(source);
	const from = isRaw(raw.source) ? raw.source : {};
	const folder = text(from.folder);
	if (!folder) throw new Error('This database has no "source: folder:" yet.');
	// Future idea of using tags or other means as the source for the data rows?

	const views = list(raw.views).flatMap(parseView);
	return {
		folder,
		exclude: list(from.exclude).flatMap((path) => text(path) ?? []),
		fields: parseFields(raw.fields),
		views: views.length ? views : parseView({ name: 'Table' }, 0),
	};
}

/** The fields a view shows, in its order. The name is always there, so it is not in the list. */
export function fieldsOfView(config: DbConfig, view: ViewDef): FieldDef[] {
	const keys = view.fields ?? config.fields.map((f) => f.key);
	return keys.flatMap((key) => (key === NAME ? [] : (fieldOf(config.fields, key) ?? [])));
}
