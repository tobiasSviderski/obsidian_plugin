import { EditorSuggest, Notice, setIcon } from 'obsidian';
import type { App, Editor, EditorPosition, EditorSuggestContext, EditorSuggestTriggerInfo, TFile } from 'obsidian';
import { filterItems } from './items';
import type { SlashItem } from './items';

/** True inside properties, code and math, where a slash is just a slash. */
function isPlainText(editor: Editor, cursor: EditorPosition): boolean {
	const before = editor.getLine(cursor.line).slice(0, cursor.ch);
	if ((before.match(/`/g)?.length ?? 0) % 2 === 1) return true;

	let end = '';
	for (let i = 0; i < cursor.line; i++) {
		const line = editor.getLine(i).trim();
		if (end) {
			// A code block ends at a line with at least as many marks and nothing else.
			const closed = end === '$$' ? line.endsWith('$$') : line.startsWith(end) && !line.replaceAll(end.charAt(0), '');
			if (closed) end = '';
		} else if (i === 0 && line === '---') {
			end = '---';
		} else {
			const fence = /^(?:>\s*)*(`{3,}|~{3,})([^`]*)$/.exec(line)?.[1];
			if (fence) end = fence;
			else if (line.startsWith('$$') && !(line.length > 2 && line.endsWith('$$'))) end = '$$';
		}
	}
	return end !== '';
}

/** The menu that opens when `/` is typed at the start of a word. */
export class SlashMenu extends EditorSuggest<SlashItem> {
	private items: SlashItem[] = [];

	constructor(
		app: App,
		private isEnabled: () => boolean,
		private loadItems: () => Promise<SlashItem[]>,
	) {
		super(app);
	}

	onTrigger(cursor: EditorPosition, editor: Editor): EditorSuggestTriggerInfo | null {
		if (!this.isEnabled()) return null;
		const before = editor.getLine(cursor.line).slice(0, cursor.ch);
		const query = /(?:^|\s)\/((?:[^\s/][^/]*)?)$/.exec(before)?.[1];
		if (query === undefined || query.length > 30 || isPlainText(editor, cursor)) return null;
		return { start: { line: cursor.line, ch: cursor.ch - query.length - 1 }, end: cursor, query };
	}

	async getSuggestions({ query }: EditorSuggestContext): Promise<SlashItem[]> {
		if (!query || !this.items.length) this.items = await this.loadItems();
		return filterItems(this.items, query);
	}

	renderSuggestion(item: SlashItem, el: HTMLElement): void {
		// The name of the group goes above its first item.
		const above = el.previousElementSibling;
		if (above?.getAttribute('data-dp-group') !== item.group) {
			const title = createDiv({ cls: 'dp-slash-group', text: item.group });
			el.before(title);
		}
		el.addClass('dp-slash-item');
		el.setAttribute('data-dp-group', item.group);
		setIcon(el.createDiv({ cls: 'dp-slash-icon' }), item.icon);
		const text = el.createDiv({ cls: 'dp-slash-text' });
		text.createDiv({ text: item.name });
		if (item.description) text.createDiv({ cls: 'dp-slash-description', text: item.description });
	}

	selectSuggestion(item: SlashItem): void {
		if (!this.context) return;
		const { editor, start, end, file } = this.context;
		this.close();
		editor.replaceRange('', start, end);
		editor.setCursor(start);
		void this.run(item, editor, file);
	}

	private async run(item: SlashItem, editor: Editor, file: TFile): Promise<void> {
		try {
			await item.run({ app: this.app, editor, file });
		} catch (e) {
			console.error(e);
			new Notice(`Could not insert "${item.name}".`);
		}
	}
}
