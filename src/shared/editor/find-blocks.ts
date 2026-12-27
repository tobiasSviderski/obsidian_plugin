import type { Text } from '@codemirror/state';
import { isTableStart } from '../markdown-table';

/** The kind of a Markdown table with a `<!-- dp-table -->` comment above it. */
export const TABLE_BLOCK = '<!-- dp-table -->';

export const TABLE_COMMENT = /^ {0,3}<!--\s*dp-table\b(.*)-->\s*$/;

/** The kind of a `> [!columns]` callout. */
export const COLUMNS_BLOCK = '> [!columns]';

/** Groups: the widths, and a title. */
export const COLUMNS_START = /^ {0,3}>\s*\[!columns(?:\|([^\]]*))?\][+-]?\s*(.*)$/i;

export interface Block {
	from: number; // start of the first line
	to: number; // end of the last line
	kind: string; // a code block language, TABLE_BLOCK or COLUMNS_BLOCK
	source: string; // the text inside a code block, or the whole text of other blocks
	/** The first and last line of a code block, which are not in the source. */
	fence?: { open: string; close: string };
}

/** The text to put in the note for a new source. */
export function blockText(block: Block, source: string): string {
	return block.fence ? `${block.fence.open}\n${source.replace(/\n+$/, '')}\n${block.fence.close}` : source;
}

/** Finds the blocks of the given kinds. Other code blocks are skipped whole. */
export function findBlocks(doc: Text, kinds: Set<string>): Block[] {
	const blocks: Block[] = [];
	const add = (kind: string, from: number, to: number) =>
		blocks.push({ from, to, kind, source: doc.sliceString(from, to) });

	for (let i = 1; i <= doc.lines; i++) {
		const open = doc.line(i);

		const fence = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(open.text);
		const marks = fence?.[1];
		if (marks && !(marks.startsWith('`') && fence[2]?.includes('`'))) {
			const end = findFenceEnd(doc, i + 1, marks);
			if (end === null) break; // never closed: the rest of the note is code
			const close = doc.line(end);
			const kind = /^```([\w-]+)\s*$/.exec(open.text)?.[1];
			if (kind && kinds.has(kind)) {
				const start = open.to + 1;
				const source = doc.sliceString(start, Math.max(start, close.from - 1));
				blocks.push({ from: open.from, to: close.to, kind, source, fence: { open: open.text, close: close.text } });
			}
			i = end;
			continue;
		}

		if (kinds.has(COLUMNS_BLOCK) && COLUMNS_START.test(open.text)) {
			let end = i;
			while (end < doc.lines && /^ {0,3}>/.test(doc.line(end + 1).text)) end++;
			add(COLUMNS_BLOCK, open.from, doc.line(end).to);
			i = end;
			continue;
		}

		if (!kinds.has(TABLE_BLOCK) || !TABLE_COMMENT.test(open.text)) continue;
		if (i + 2 > doc.lines || !isTableStart(doc.line(i + 1).text, doc.line(i + 2).text)) continue;
		let end = i + 2;
		while (end < doc.lines && isTableRow(doc.line(end + 1).text)) end++;
		add(TABLE_BLOCK, open.from, doc.line(end).to);
		i = end;
	}
	return blocks;
}

/** Needs a `|`, so text typed right under a table does not turn into a row. */
function isTableRow(text: string): boolean {
	return text.includes('|') && !/^ {0,3}(#{1,6}\s|>|`{3}|~{3}|<!--|[-*+]\s|\d+[.)]\s)/.test(text);
}

function findFenceEnd(doc: Text, from: number, marks: string): number | null {
	for (let j = from; j <= doc.lines; j++) {
		const text = doc.line(j).text.trim();
		if (text.length >= marks.length && text === marks.charAt(0).repeat(text.length)) return j;
	}
	return null;
}
