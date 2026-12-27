import { Menu } from 'obsidian';
import {
	deleteColumn,
	deleteRow,
	insertColumn,
	insertRow,
	moveColumn,
	moveRow,
	setColumnType,
	sortRows,
	updateColumn,
} from './model';
import type { SimpleTable } from './model';
import { addDangerItem } from '../../shared/menu';
import { COLUMN_TYPES } from '../../shared/values';
import type { Summary } from '../../shared/values';

/** Saves the table, then moves the focus. Row -1 is the header. */
type Apply = (table: SimpleTable, row: number, col: number) => void;

function adder(menu: Menu) {
	return (section: string, title: string, icon: string, run: () => void) =>
		menu.addItem((item) => item.setSection(section).setTitle(title).setIcon(icon).onClick(run));
}

export function columnMenu(
	table: SimpleTable,
	col: number,
	apply: Apply,
	onRename: () => void,
	onEditSource?: () => void,
): Menu {
	const menu = new Menu();
	const column = table.columns[col];
	if (!column) return menu;
	const add = adder(menu);

	add('sort', 'Sort ascending', 'arrow-up-narrow-wide', () => apply(sortRows(table, col, 'asc'), -1, col));
	add('sort', 'Sort descending', 'arrow-down-wide-narrow', () => apply(sortRows(table, col, 'desc'), -1, col));
	add('sort', 'Rename column', 'pencil', onRename);

	for (const type of COLUMN_TYPES) {
		menu.addItem((item) => item
			.setSection('type')
			.setTitle(`Type: ${type}`)
			.setChecked(column.type === type)
			.onClick(() => apply(setColumnType(table, col, type), -1, col)));
	}

	const addSummary = (summary: Summary, title: string) => {
		const on = column.summary === summary;
		menu.addItem((item) => item
			.setSection('summary')
			.setTitle(title)
			.setChecked(on)
			.onClick(() => apply(updateColumn(table, col, { summary: on ? undefined : summary }), -1, col)));
	};
	if (column.type === 'number') {
		addSummary('total', 'Show total');
		addSummary('average', 'Show average');
	} else if (column.type === 'checkbox') {
		addSummary('total', 'Show count');
	}

	add('columns', 'Insert column left', 'arrow-left-to-line', () => apply(insertColumn(table, col), -1, col));
	add('columns', 'Insert column right', 'arrow-right-to-line', () => apply(insertColumn(table, col + 1), -1, col + 1));
	if (col > 0) {
		add('columns', 'Move column left', 'arrow-left', () => apply(moveColumn(table, col, col - 1), -1, col - 1));
	}
	if (col < table.columns.length - 1) {
		add('columns', 'Move column right', 'arrow-right', () => apply(moveColumn(table, col, col + 1), -1, col + 1));
	}
	if (onEditSource) add('source', 'Edit source', 'code', onEditSource);
	if (table.columns.length > 1) {
		addDangerItem(menu, 'Delete column', () => apply(deleteColumn(table, col), -1, Math.max(0, col - 1)));
	}
	return menu;
}

export function rowMenu(table: SimpleTable, row: number, col: number, apply: Apply): Menu {
	const menu = new Menu();
	const add = adder(menu);

	add('rows', 'Insert row above', 'arrow-up-to-line', () => apply(insertRow(table, row), row, col));
	add('rows', 'Insert row below', 'arrow-down-to-line', () => apply(insertRow(table, row + 1), row + 1, col));
	if (row > 0) add('rows', 'Move row up', 'arrow-up', () => apply(moveRow(table, row, row - 1), row - 1, col));
	if (row < table.rows.length - 1) {
		add('rows', 'Move row down', 'arrow-down', () => apply(moveRow(table, row, row + 1), row + 1, col));
	}
	addDangerItem(menu, 'Delete row', () => apply(deleteRow(table, row), Math.min(row, table.rows.length - 2), col));
	return menu;
}
