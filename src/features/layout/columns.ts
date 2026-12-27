import { COLUMNS_START } from '../../shared/editor/find-blocks';

export interface PageColumn {
	text: string;
	/** Share of the width, in percent. */
	width: number;
}

const COLUMN_START = /^ {0,3}>\s*\[!col\][+-]?\s*(.*)$/i;

const unquote = (line: string) => line.replace(/^ {0,3}> ?/, '');

function equalWidths(count: number): number[] {
	return Array.from({ length: count }, () => 100 / count);
}

function readWidths(text: string | undefined, count: number): number[] {
	const widths = (text ?? '').split('-').map(Number);
	const valid = widths.length === count && widths.every((w) => w > 0);
	if (!valid) return equalWidths(count);
	const sum = widths.reduce((a, b) => a + b, 0);
	return widths.map((w) => (w / sum) * 100);
}

/**
 * Reads a `> [!columns|60-40]` callout. Each `> > [!col]` callout inside it is a column.
 * Any other text in it becomes a column too, so nothing is ever hidden or lost.
 */
export function parseColumns(source: string): PageColumn[] {
	const [first = '', ...rest] = source.split('\n');
	const start = COLUMNS_START.exec(first);
	const texts: string[][] = [];
	let kind: 'none' | 'column' | 'loose' = 'none';

	for (const line of [start?.[2] ?? '', ...rest.map(unquote)]) {
		const column = COLUMN_START.exec(line);
		if (column) {
			texts.push(column[1] ? [column[1]] : []);
			kind = 'column';
		} else if (kind === 'column' && line.startsWith('>')) {
			texts[texts.length - 1]?.push(unquote(line));
		} else if (kind === 'loose') {
			texts[texts.length - 1]?.push(line);
		} else if (line.trim()) {
			texts.push([line]);
			kind = 'loose';
		} else {
			kind = 'none';
		}
	}

	if (!texts.length) texts.push([]);
	const widths = readWidths(start?.[1], texts.length);
	return texts.map((lines, i) => ({ text: lines.join('\n'), width: widths[i] ?? 0 }));
}

export function formatColumns(columns: PageColumn[]): string {
	const widths = columns.map((c) => Math.round(c.width));
	const equal = widths.every((w) => Math.abs(w - 100 / columns.length) < 1);
	const body = columns.map(({ text }) => {
		const lines = text === '' ? [] : text.split('\n');
		return ['> > [!col]', ...lines.map((line) => `> > ${line}`.trimEnd())].join('\n');
	});
	return `> [!columns${equal ? '' : `|${widths.join('-')}`}]\n${body.join('\n>\n')}`;
}

export function emptyColumns(count: number): string {
	return formatColumns(equalWidths(count).map((width) => ({ text: '', width })));
}

export function setText(columns: PageColumn[], index: number, text: string): PageColumn[] {
	return columns.map((c, i) => (i === index ? { ...c, text } : c));
}

/** Adds an average-sized column. The others keep their proportions. */
export function insertColumn(columns: PageColumn[], index: number): PageColumn[] {
	const added = 100 / (columns.length + 1);
	const rest = columns.map((c) => ({ ...c, width: (c.width * (100 - added)) / 100 }));
	return [...rest.slice(0, index), { text: '', width: added }, ...rest.slice(index)];
}

export function deleteColumn(columns: PageColumn[], index: number): PageColumn[] {
	const rest = columns.filter((_, i) => i !== index);
	const sum = rest.reduce((total, c) => total + c.width, 0);
	return rest.map((c) => ({ ...c, width: (c.width / sum) * 100 }));
}

export function moveColumn(columns: PageColumn[], from: number, to: number): PageColumn[] {
	const rest = columns.filter((_, i) => i !== from);
	return [...rest.slice(0, to), ...columns.slice(from, from + 1), ...rest.slice(to)];
}

export function makeEqual(columns: PageColumn[]): PageColumn[] {
	return columns.map((c) => ({ ...c, width: 100 / columns.length }));
}

/** Moves the line between a column and the next one. `delta` is in percent of the full width. */
export function resizeColumn(columns: PageColumn[], index: number, delta: number): PageColumn[] {
	const left = columns[index];
	const right = columns[index + 1];
	if (!left || !right) return columns;
	const both = left.width + right.width;
	const smallest = Math.min(10, both / 2);
	const width = Math.min(both - smallest, Math.max(smallest, left.width + delta));
	return columns.map((c, i) => {
		if (i === index) return { ...c, width };
		return i === index + 1 ? { ...c, width: both - width } : c;
	});
}
