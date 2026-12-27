/** What a key does in a grid of cells. Simple tables and databases work the same. */

export type CellAction =
	| 'up' | 'down' | 'left' | 'right' | 'next' | 'back'
	| 'enter' | 'edit' | 'clear' | 'type' | 'undo' | 'redo';

const CELL_KEYS: Record<string, CellAction> = {
	ArrowUp: 'up',
	ArrowDown: 'down',
	ArrowLeft: 'left',
	ArrowRight: 'right',
	Enter: 'enter',
	F2: 'edit',
	Delete: 'clear',
	Backspace: 'clear',
};

/** A key on a cell that is selected but not open. Null leaves the key to Obsidian. */
export function cellAction(e: KeyboardEvent): CellAction | null {
	if (e.isComposing) return null;
	if (e.ctrlKey || e.metaKey) {
		const key = e.key.toLowerCase();
		if (key === 'y' || (key === 'z' && e.shiftKey)) return 'redo';
		return key === 'z' ? 'undo' : null;
	}
	if (e.altKey) return null;
	if (e.key === 'Tab') return e.shiftKey ? 'back' : 'next';
	return CELL_KEYS[e.key] ?? (e.key.length === 1 ? 'type' : null);
}

export type EditAction = 'cancel' | 'done' | 'next' | 'back';

/** A key in the open input of a cell. Null is normal typing. */
export function editAction(e: KeyboardEvent): EditAction | null {
	if (e.isComposing) return null;
	if (e.key === 'Escape') return 'cancel';
	if (e.key === 'Enter' && !e.shiftKey) return 'done';
	if (e.key === 'Tab') return e.shiftKey ? 'back' : 'next';
	return null;
}
