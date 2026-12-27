import type { FieldType, Sort } from '../../shared/data/query';
import { assign, isRaw, list } from '../../shared/data/settings';
import type { Option, Raw } from '../../shared/data/settings';
import type { DbConfig, ViewDef, ViewType } from './schema';

/** Changes to the YAML of a database. They only touch their own keys. */
export type Edit = (raw: Raw) => void;

// --- Views ---

function viewsOf(raw: Raw): unknown[] {
	const views = list(raw.views);
	if (!views.some(isRaw)) views.unshift({ name: 'Table', type: 'table' }); // what is shown when there are none
	raw.views = views;
	return views;
}

function rawView(raw: Raw, view: ViewDef): Raw {
	const found = viewsOf(raw)[view.index];
	return isRaw(found) ? found : {};
}

/** Changes the YAML of one view. */
export const editView = (view: ViewDef, change: (target: Raw) => void): Edit => (raw) => change(rawView(raw, view));

const assignView = (view: ViewDef, change: object) => editView(view, (target) => assign(target, change));

export const setSort = (view: ViewDef, sort: Sort | undefined) => assignView(view, { sort });
export const setGroup = (view: ViewDef, group: string) => assignView(view, { group });
export const renameView = (view: ViewDef, name: string): Edit => (raw) => {
	if (raw.view === view.name) raw.view = name;
	assign(rawView(raw, view), { name });
};
export const setViewFields = (view: ViewDef, fields: string[]) => assignView(view, { fields });

export const editChart = (view: ViewDef, change: (chart: Raw) => void) => editView(view, (target) => {
	const chart = isRaw(target.chart) ? target.chart : {};
	change(chart);
	target.chart = chart;
});

/** A name that no other view has, because linked blocks find a view by its name. */
export function freeViewName(config: DbConfig, name: string, except?: ViewDef): string {
	const taken = new Set(config.views.filter((v) => v.index !== except?.index).map((v) => v.name));
	let free = name;
	for (let i = 2; taken.has(free); i++) free = `${name} ${i}`;
	return free;
}

export const addView = (name: string, type: ViewType, group?: string): Edit => (raw) => {
	const view: Raw = { name, type };
	if (group && type === 'board') view.group = group;
	if (group && type === 'chart') view.chart = { type: 'bar', group };
	viewsOf(raw).push(view);
};

export const duplicateView = (view: ViewDef, name: string): Edit => (raw) => {
	const copy = JSON.parse(JSON.stringify(rawView(raw, view))) as Raw;
	viewsOf(raw).splice(view.index + 1, 0, { ...copy, name });
};

export const deleteView = (view: ViewDef): Edit => (raw) => {
	viewsOf(raw).splice(view.index, 1);
};

export const swapViews = (a: ViewDef, b: ViewDef): Edit => (raw) => {
	const views = viewsOf(raw);
	[views[a.index], views[b.index]] = [views[b.index], views[a.index]];
};

// --- Fields ---

const keyOf = (field: unknown) => (isRaw(field) ? field.key : field);

/** The YAML of a field. Makes one when there is none. */
function rawField(raw: Raw, key: string): Raw {
	const fields = list(raw.fields);
	const index = fields.findIndex((f) => keyOf(f) === key);
	const found = fields[index];
	if (isRaw(found)) return found;
	const field: Raw = { key };
	if (index === -1) fields.push(field);
	else fields[index] = field;
	raw.fields = fields;
	return field;
}

/** Adds a field to the database, and to the view when that lists its fields. */
export const addField = (view: ViewDef, key: string, type: FieldType): Edit => (raw) => {
	assign(rawField(raw, key), { type });
	if (view.fields && !view.fields.includes(key)) assign(rawView(raw, view), { fields: [...view.fields, key] });
};

export const setLabel = (key: string, label: string): Edit => (raw) =>
	assign(rawField(raw, key), { label: label && label !== key ? label : undefined });

export const setType = (key: string, type: FieldType): Edit => (raw) => assign(rawField(raw, key), { type });

export const setOptions = (key: string, options: Option[]): Edit => (raw) => {
	const field = rawField(raw, key);
	const old = new Map(list(field.options).filter(isRaw).map((o) => [o.name, o]));
	field.options = options.map(({ name, color }) => ({ ...old.get(name), name, color }));
};

/** Takes a field out of the settings. The property stays in the notes. */
export const removeField = (key: string): Edit => (raw) => {
	raw.fields = list(raw.fields).filter((f) => keyOf(f) !== key);
	for (const view of list(raw.views).filter(isRaw)) {
		if (Array.isArray(view.fields)) view.fields = list(view.fields).filter((f) => f !== key);
		if (isRaw(view.sort) && view.sort.field === key) delete view.sort;
		if (view.group === key) delete view.group;
		if (Array.isArray(view.filters)) {
			const filters = list(view.filters).filter((f) => !isRaw(f) || f.field !== key);
			assign(view, { filters: filters.length ? filters : undefined });
		}
	}
};

// --- Rows ---

export const setExcluded = (paths: string[]): Edit => (raw) => {
	if (isRaw(raw.source)) assign(raw.source, { exclude: paths.length ? paths : undefined });
};
