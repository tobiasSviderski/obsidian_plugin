import type { App, Editor } from 'obsidian';
import { TABLE_COMMENT } from '../../shared/editor/find-blocks';
import { insertWidget } from '../../shared/insert-block';
import { isTableStart } from '../../shared/markdown-table';

const NEW_TABLE = [
	'<!-- dp-table -->',
	'| Column 1 | Column 2 | Column 3 |',
	'| -------- | -------- | -------- |',
	'|          |          |          |',
	'|          |          |          |',
].join('\n');

export function insertSimpleTable(app: App, editor: Editor): void {
	insertWidget(app, editor, NEW_TABLE);
}

/** The header line of the plain table under the cursor, or null. */
export function plainTableAtCursor(editor: Editor): number | null {
	for (let line = editor.getCursor().line; line >= 0; line--) {
		if (!editor.getLine(line).includes('|')) return null;
		if (line === editor.lastLine() || !isTableStart(editor.getLine(line), editor.getLine(line + 1))) continue;
		return line > 0 && TABLE_COMMENT.test(editor.getLine(line - 1)) ? null : line;
	}
	return null;
}

export function convertToSimpleTable(editor: Editor, headerLine: number): void {
	const gap = headerLine > 0 && editor.getLine(headerLine - 1).trim() ? '\n' : '';
	editor.replaceRange(`${gap}<!-- dp-table -->\n`, { line: headerLine, ch: 0 });
}
