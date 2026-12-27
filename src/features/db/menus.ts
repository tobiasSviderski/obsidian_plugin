import { Menu } from 'obsidian';
import { cssColor } from '../../shared/colors';
import { CHANGED, CREATED, FIELD_TYPES, NAME, toText } from '../../shared/data/query';
import type { DataRow, Direction } from '../../shared/data/query';
import type { Row } from '../../shared/data/rows';
import { optionsOf } from '../../shared/data/settings';
import type { FieldDef, Option } from '../../shared/data/settings';
import { addDangerItem } from '../../shared/menu';
import { toggleItem } from './cells';
import type { Database } from './database';
import {
	addField,
	addView,
	deleteView,
	duplicateView,
	freeViewName,
	removeField,
	renameView,
	setGroup,
	setOptions,
	setSort,
	setType,
	setViewFields,
	swapViews,
} from './edits';
import { guessType, unusedProperties } from './guess';
import { FieldModal, OptionsModal, TYPE_NAMES, TextModal } from './modals';
import { FILE_DATES, fieldOf, fieldsOfView } from './schema';
import type { DbConfig, ViewDef, ViewType } from './schema';

/** What the menus work on. */
export interface Target {
	db: Database;
	config: DbConfig;
	view: ViewDef;
	/** All rows, not only those that pass the filters. */
	rows: Row[];
}

type Add = (section: string, title: string, icon: string | null, run: () => void, checked?: boolean) => void;

function newMenu(): { menu: Menu; add: Add; addDanger: (title: string, run: () => void) => void } {
	const menu = new Menu();
	return {
		menu,
		add: (section, title, icon, run, checked) => {
			menu.addItem((item) => {
				item.setSection(section).setTitle(title).onClick(run);
				if (icon) item.setIcon(icon);
				if (checked !== undefined) item.setChecked(checked);
			});
		},
		addDanger: (title, run) => {
			addDangerItem(menu, title, run);
		},
	};
}

export function showBelow(menu: Menu, el: HTMLElement): void {
	const { left, bottom } = el.getBoundingClientRect();
	menu.showAtPosition({ x: left, y: bottom }, el.ownerDocument);
}

// --- Fields ---

/** The fields that can be sorted and filtered by. */
export function allFields(config: DbConfig): FieldDef[] {
	return [NAME, ...config.fields.map((f) => f.key).filter((key) => key !== NAME)]
		.flatMap((key) => fieldOf(config.fields, key) ?? []);
}

function directionWords({ type }: FieldDef): Record<Direction, string> {
	if (type === 'number') return { asc: 'low to high', desc: 'high to low' };
	if (type === 'date') return { asc: 'old to new', desc: 'new to old' };
	if (type === 'checkbox') return { asc: 'not ticked first', desc: 'ticked first' };
	if (type === 'select') return { asc: 'first option first', desc: 'last option first' };
	return { asc: 'A to Z', desc: 'Z to A' };
}

function addSorts(add: Add, { db, view }: Target, field: FieldDef, prefix: string): void {
	const words = directionWords(field);
	for (const direction of ['asc', 'desc'] as const) {
		const on = view.sort?.field === field.key && view.sort.direction === direction;
		add('sort', `${prefix} ${words[direction]}`, direction === 'asc' ? 'arrow-up-narrow-wide' : 'arrow-down-wide-narrow',
			() => db.change(setSort(view, on ? undefined : { field: field.key, direction })), on);
	}
}

export function sortMenu(target: Target): Menu {
	const { menu, add } = newMenu();
	const { db, config, view } = target;
	for (const field of allFields(config)) {
		const { direction } = view.sort?.field === field.key ? view.sort : {};
		// Pick a field to sort by it. Pick it again to turn the order around.
		add('fields', direction ? `${field.label}: ${directionWords(field)[direction]}` : field.label, null,
			() => db.change(setSort(view, { field: field.key, direction: direction === 'asc' ? 'desc' : 'asc' })), !!direction);
	}
	if (view.sort) add('remove', 'Remove sort', 'x', () => db.change(setSort(view, undefined)));
	return menu;
}

export function editOptions({ db, rows }: Target, field: FieldDef): void {
	new OptionsModal(db.app, field.label, optionsOf(field, rows), (options) => {
		const renamed = new Map(options.flatMap((o) => (o.was && o.was !== o.name ? [[o.was, o.name] as const] : [])));
		const rename = (value: unknown): unknown =>
			(Array.isArray(value) ? value.map(rename) : (renamed.get(toText(value)) ?? value));
		const changes = renamed.size
			? rows.map((row) => ({ row, key: field.key, value: rename(row.values[field.key]) }))
			: [];
		void db.setValues(changes, setOptions(field.key, options), (raw) => renameInFilters(raw, field.key, rename));
	}).open();
}

/** Filters that name a renamed option must follow it. */
function renameInFilters(raw: Record<string, unknown>, key: string, rename: (value: unknown) => unknown): void {
	for (const view of (Array.isArray(raw.views) ? raw.views : []) as { filters?: unknown }[]) {
		if (!Array.isArray(view?.filters)) continue;
		for (const filter of view.filters as { field?: unknown; value?: unknown }[]) {
			if (filter?.field === key && filter.value !== undefined) filter.value = rename(filter.value);
		}
	}
}

export function fieldMenu(target: Target, field: FieldDef, onRename: () => void, onEditSource?: () => void): Menu {
	const { menu, add, addDanger } = newMenu();
	const { db, config, view } = target;
	addSorts(add, target, field, 'Sort');
	if (field.key === NAME) {
		if (onEditSource) add('source', 'Edit source', 'code', onEditSource);
		return menu;
	}

	add('edit', 'Rename column', 'pencil', onRename);
	if (field.type === 'select') add('edit', 'Edit options', 'palette', () => editOptions(target, field));
	if (!FILE_DATES.includes(field.key)) {
		for (const type of FIELD_TYPES) {
			add('type', `Type: ${TYPE_NAMES[type].toLowerCase()}`, null, () => db.change(setType(field.key, type)), field.type === type);
		}
	}

	const keys = fieldsOfView(config, view).map((f) => f.key);
	const at = keys.indexOf(field.key);
	const move = (to: number) => {
		const next = keys.filter((key) => key !== field.key);
		next.splice(to, 0, field.key);
		db.change(setViewFields(view, next));
	};
	if (at > 0) add('place', 'Move left', 'arrow-left', () => move(at - 1));
	if (at < keys.length - 1) add('place', 'Move right', 'arrow-right', () => move(at + 1));
	add('place', 'Hide in this view', 'eye-off', () => db.change(setViewFields(view, keys.filter((key) => key !== field.key))));
	if (onEditSource) add('source', 'Edit source', 'code', onEditSource);
	addDanger('Remove field, keep it in the notes', () => db.change(removeField(field.key)));
	return menu;
}

/** The menu of the + at the end of the header. */
export function addFieldMenu({ db, config, view, rows }: Target): Menu {
	const { menu, add } = newMenu();
	add('new', 'New field', 'plus', () =>
		new FieldModal(db.app, config.fields.map((f) => f.key), (key, type) => db.change(addField(view, key, type))).open());

	const shown = new Set(fieldsOfView(config, view).map((f) => f.key));
	for (const { key } of config.fields) {
		const field = fieldOf(config.fields, key);
		if (!field || shown.has(key) || key === NAME) continue;
		add('hidden', `Show ${field.label}`, 'eye', () => db.change(setViewFields(view, [...shown, key])));
	}
	for (const [key, values] of unusedProperties(rows, config.fields)) {
		add('found', `Property: ${key}`, 'list', () => db.change(addField(view, key, guessType(values))));
	}
	for (const [key, label] of [[CREATED, 'Created'], [CHANGED, 'Last changed']] as const) {
		if (!config.fields.some((f) => f.key === key)) add('file', label, 'clock', () => db.change(addField(view, key, 'date')));
	}
	return menu;
}

// --- Cells ---

function chip(option: Option): DocumentFragment {
	const fragment = createFragment();
	const el = fragment.createSpan({ cls: 'dp-chip', text: option.name });
	el.setCssProps({ '--dp-chip': cssColor(option.color) });
	return fragment;
}

/** True when a field holds lists, going by the value or else by the other rows. */
export function isListField(value: unknown, rows: DataRow[], key: string): boolean {
	if (value != null && value !== '') return Array.isArray(value);
	return rows.some((row) => Array.isArray(row.values[key]));
}

/** The options of a select cell. */
export function optionMenu(target: Target, field: FieldDef, row: Row): Menu {
	const { db, rows } = target;
	const { menu, add } = newMenu();
	const value = row.values[field.key];
	const asList = isListField(value, rows, field.key);
	const options = optionsOf(field, rows);
	const chosen = new Set((Array.isArray(value) ? (value as unknown[]) : [value]).map(toText));
	const pick = (name: string) => void db.setValues([{ row, key: field.key, value: toggleItem(value, name, asList) }]);

	for (const option of options) {
		menu.addItem((item) => item
			.setSection('options')
			.setTitle(chip(option))
			.setChecked(chosen.has(option.name))
			.onClick(() => pick(option.name)));
	}
	add('edit', 'New option', 'plus', () =>
		new TextModal(db.app, `New option of ${field.label}`, '', 'Add option', (name) => {
			const next = options.some((o) => o.name === name) ? [] : [setOptions(field.key, [...options, newOption(name, options)])];
			void db.setValues([{ row, key: field.key, value: chosen.has(name) ? value : toggleItem(value, name, asList) }], ...next);
		}).open());
	add('edit', 'Edit options', 'palette', () => editOptions(target, field));
	return menu;
}

/** A new option gets a colour that no other has, as long as there are any. */
function newOption(name: string, options: Option[]): Option {
	const all = optionsOf({ key: '', label: '', type: 'select', options: [...options, { name }] }, []);
	const color = all[all.length - 1]?.color ?? 'gray';
	return { name, color };
}

// --- Rows ---

export function rowMenu(target: Target, row: Row, onOpen: (row: Row, newTab: boolean) => void, lanes?: FieldDef): Menu {
	const { db, rows } = target;
	const { menu, add, addDanger } = newMenu();
	add('open', 'Open note', 'file-text', () => onOpen(row, false));
	add('open', 'Open in a new tab', 'file-plus', () => onOpen(row, true));
	if (lanes?.type === 'select') {
		const value = row.values[lanes.key];
		for (const option of optionsOf(lanes, rows)) {
			if (toText(value) === option.name || Array.isArray(value)) continue;
			add('move', `Move to ${option.name}`, 'arrow-right', () => void db.setValues([{ row, key: lanes.key, value: option.name }]));
		}
	}
	add('remove', 'Remove from the database, keep the note', 'unlink', () => db.removeRow(row));
	addDanger('Move the note to the trash', () => void db.trashRow(row));
	return menu;
}

// --- Views ---

const VIEW_ICONS: Record<ViewType, string> = { table: 'table', board: 'columns-3', chart: 'bar-chart-2' };
const VIEW_NAMES: Record<ViewType, string> = { table: 'Table', board: 'Board', chart: 'Chart' };

export function addViewMenu({ db, config }: Target, types: ViewType[], onAdded: (name: string) => void): Menu {
	const { menu, add } = newMenu();
	for (const type of types) {
		add('views', VIEW_NAMES[type], VIEW_ICONS[type], () => {
			const name = freeViewName(config, VIEW_NAMES[type]);
			db.change(addView(name, type, config.fields.find((f) => f.type === 'select')?.key));
			onAdded(name);
		});
	}
	return menu;
}

export function viewMenu({ db, config, view }: Target, onShow: (name: string) => void, onStart?: () => void): Menu {
	const { menu, add, addDanger } = newMenu();
	add('edit', 'Rename view', 'pencil', () =>
		new TextModal(db.app, 'Rename view', view.name, 'Rename', (name) => {
			const free = freeViewName(config, name, view);
			db.change(renameView(view, free));
			onShow(free);
		}).open());
	add('edit', 'Duplicate view', 'copy', () => {
		const name = freeViewName(config, view.name);
		db.change(duplicateView(view, name));
		onShow(name);
	});
	const at = config.views.findIndex((v) => v.index === view.index);
	const before = config.views[at - 1];
	const after = config.views[at + 1];
	if (before) add('place', 'Move left', 'arrow-left', () => db.change(swapViews(view, before)));
	if (after) add('place', 'Move right', 'arrow-right', () => db.change(swapViews(view, after)));
	if (onStart) add('place', 'Open this note on this view', 'pin', onStart);
	if (config.views.length > 1) addDanger('Delete view', () => db.change(deleteView(view)));
	return menu;
}

/** The menu with everything that has no button of its own. */
export function moreMenu(target: Target, onEditSource?: () => void): Menu {
	const { db, config, view } = target;
	const { menu, add } = newMenu();
	const shown = fieldsOfView(config, view).map((f) => f.key);
	if (view.type !== 'chart') {
		for (const { key } of config.fields) {
			const field = fieldOf(config.fields, key);
			if (!field || key === NAME) continue;
			const on = shown.includes(key);
			add('fields', `Show ${field.label}`, null,
				() => db.change(setViewFields(view, on ? shown.filter((k) => k !== key) : [...shown, key])), on);
		}
	}
	if (view.type === 'board') {
		for (const field of config.fields.filter((f) => f.type !== 'date' && f.type !== 'number')) {
			add('group', `Lanes by ${field.label}`, null, () => db.change(setGroup(view, field.key)), view.group === field.key);
		}
	}
	add('undo', 'Undo', 'undo-2', () => void db.undo());
	add('undo', 'Redo', 'redo-2', () => void db.redo());
	for (const row of db.removedRows().slice(0, 15)) {
		add('removed', `Put back ${row.name}`, 'rotate-ccw', () => db.restoreRow(row));
	}
	if (onEditSource) add('source', 'Edit source', 'code', onEditSource);
	return menu;
}
