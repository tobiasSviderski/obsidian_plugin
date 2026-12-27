import type { Editor } from 'obsidian';
import { insertBlock } from '../../shared/insert-block';
import type { SlashItem } from './items';

const GROUP = 'Markdown';

/** A heading, list, task or quote mark at the start of a line. */
const LINE_MARK = /^(\s*)(?:#{1,6}\s+|(?:[-*+]|\d+[.)])\s+(?:\[.\]\s+)?|>\s?)?/;

/** Turns the line into another kind, keeping its text. */
function setLineMark(editor: Editor, mark: string, keepIndent: boolean): void {
	const { line, ch } = editor.getCursor();
	const [old = '', indent = ''] = LINE_MARK.exec(editor.getLine(line)) ?? [];
	const next = (keepIndent ? indent : '') + mark;
	editor.replaceRange(next, { line, ch: 0 }, { line, ch: old.length });
	editor.setCursor({ line, ch: Math.max(next.length, ch - old.length + next.length) });
}

/** Inserts text at the cursor and puts the cursor inside it. */
function insertAround(editor: Editor, before: string, after: string): void {
	const { line, ch } = editor.getCursor();
	editor.replaceRange(before + after, { line, ch });
	editor.setCursor({ line, ch: ch + before.length });
}

/** Adds a block and puts the cursor at the end of one of its lines. */
function insertAndEdit(editor: Editor, block: string, lineOfBlock: number): void {
	insertBlock(editor, block);
	// The cursor is now on the line after the block and its empty line.
	const lines = block.split('\n');
	for (let line = editor.getCursor().line; line >= 0; line--) {
		if (editor.getLine(line) !== lines[lines.length - 1]) continue;
		const target = line - lines.length + 1 + lineOfBlock;
		editor.setCursor({ line: target, ch: editor.getLine(target).length });
		return;
	}
}

const heading = (level: number): SlashItem => ({
	group: GROUP,
	name: `Heading ${level}`,
	icon: `heading-${level}`,
	keywords: `h${level} title`,
	run: ({ editor }) => setLineMark(editor, `${'#'.repeat(level)} `, false),
});

export const MARKDOWN_ITEMS: SlashItem[] = [
	heading(1),
	heading(2),
	heading(3),
	{
		group: GROUP, name: 'Bullet list', icon: 'list', keywords: 'ul unordered',
		run: ({ editor }) => setLineMark(editor, '- ', true),
	},
	{
		group: GROUP, name: 'Numbered list', icon: 'list-ordered', keywords: 'ol ordered',
		run: ({ editor }) => setLineMark(editor, '1. ', true),
	},
	{
		group: GROUP, name: 'Task list', icon: 'list-checks', keywords: 'todo to-do checkbox',
		run: ({ editor }) => setLineMark(editor, '- [ ] ', true),
	},
	{
		group: GROUP, name: 'Quote', icon: 'quote', keywords: 'blockquote',
		run: ({ editor }) => setLineMark(editor, '> ', false),
	},
	{
		group: GROUP, name: 'Callout', icon: 'message-square', keywords: 'note info tip warning',
		run: ({ editor }) => insertAndEdit(editor, '> [!note]\n> ', 1),
	},
	{
		group: GROUP, name: 'Table', description: 'Plain Markdown table', icon: 'table',
		run: ({ editor }) => insertBlock(editor, '|     |     |\n| --- | --- |\n|     |     |'),
	},
	{
		group: GROUP, name: 'Divider', icon: 'minus', keywords: 'line hr separator',
		run: ({ editor }) => insertBlock(editor, '---'),
	},
	{
		group: GROUP, name: 'Code block', icon: 'code', keywords: 'fence',
		run: ({ editor }) => insertAndEdit(editor, '```\n\n```', 1),
	},
	{
		group: GROUP, name: 'Link to a note', icon: 'link', keywords: 'wikilink page',
		run: ({ editor }) => insertAround(editor, '[[', ']]'),
	},
	{
		group: GROUP, name: 'Embed', description: 'A note, image or file inside this note', icon: 'file-input',
		keywords: 'image picture file',
		run: ({ editor }) => insertAround(editor, '![[', ']]'),
	},
];
