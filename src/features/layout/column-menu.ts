import { Menu } from 'obsidian';
import { addDangerItem } from '../../shared/menu';
import { deleteColumn, formatColumns, insertColumn, makeEqual, moveColumn } from './columns';
import type { PageColumn } from './columns';

interface Actions {
	/** Saves the columns, then selects one of them. */
	apply: (columns: PageColumn[], focus: number) => void;
	/** Replaces the whole block with other text. */
	replace: (source: string) => void;
	onEditSource?: () => void;
}

export function columnMenu(columns: PageColumn[], col: number, { apply, replace, onEditSource }: Actions): Menu {
	const menu = new Menu();
	const add = (section: string, title: string, icon: string, run: () => void) =>
		menu.addItem((item) => item.setSection(section).setTitle(title).setIcon(icon).onClick(run));

	add('insert', 'Insert column left', 'arrow-left-to-line', () => apply(insertColumn(columns, col), col));
	add('insert', 'Insert column right', 'arrow-right-to-line', () => apply(insertColumn(columns, col + 1), col + 1));
	if (col > 0) add('move', 'Move column left', 'arrow-left', () => apply(moveColumn(columns, col, col - 1), col - 1));
	if (col < columns.length - 1) {
		add('move', 'Move column right', 'arrow-right', () => apply(moveColumn(columns, col, col + 1), col + 1));
	}
	const equal = makeEqual(columns);
	if (formatColumns(equal) !== formatColumns(columns)) {
		add('move', 'Make columns equal', 'columns-2', () => apply(equal, col));
	}
	add('source', 'Remove columns, keep text', 'rows-2', () =>
		replace(columns.map((c) => c.text.trim()).filter(Boolean).join('\n\n')));
	if (onEditSource) add('source', 'Edit source', 'code', onEditSource);
	if (columns.length > 1) {
		addDangerItem(menu, 'Delete column', () => apply(deleteColumn(columns, col), Math.max(0, col - 1)));
	}
	return menu;
}
