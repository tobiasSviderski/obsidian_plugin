import type { Menu, MenuItem } from 'obsidian';

/** Adds a red item for deleting something. */
export function addDangerItem(menu: Menu, title: string, run: () => void): void {
	menu.addItem((item) => {
		item.setSection('danger').setTitle(title).setIcon('trash-2').onClick(run);
		// Not in every Obsidian version we support. Without it the item is not red.
		(item as Partial<Pick<MenuItem, 'setWarning'>>).setWarning?.(true);
	});
}
