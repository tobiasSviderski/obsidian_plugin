import { MarkdownView } from 'obsidian';
import type { App, Editor } from 'obsidian';

/** An empty line, or one with only a list or quote mark. */
const EMPTY_LINE = /^\s*(?:(?:[-*+]|\d+[.)])(?:\s+\[.\])?|>)?\s*$/;

/** Adds a block below the current line, with blank lines around it, and puts the cursor under it. */
export function insertBlock(editor: Editor, block: string): void {
	const { line } = editor.getCursor('to');
	const text = editor.getLine(line);
	const empty = EMPTY_LINE.test(text);
	const above = !empty ? '\n\n' : line > 0 && editor.getLine(line - 1).trim() ? '\n' : '';
	const below = line === editor.lastLine() || editor.getLine(line + 1).trim() ? '\n\n' : '\n';
	const inserted = above + block + below;
	editor.replaceRange(inserted, { line, ch: empty ? 0 : text.length }, { line, ch: text.length });
	editor.setCursor({ line: line + inserted.split('\n').length - 1, ch: 0 });
}

/** Adds a block that is drawn as a widget, and moves the focus into it. */
export function insertWidget(app: App, editor: Editor, block: string): void {
	const view = app.workspace.getActiveViewOfType(MarkdownView);
	const widgets = () => Array.from(view?.contentEl.querySelectorAll<HTMLElement>('.cm-content > .dp-solid-block') ?? []);
	const before = new Set(widgets());
	insertBlock(editor, block);
	// The editor draws the widget at once, but Svelte fills it a moment later.
	window.setTimeout(() => {
		const added = widgets().find((el) => !before.has(el));
		added?.querySelector<HTMLElement>('[data-dp-first], [data-dp-nav]')?.focus();
	}, 20);
}
