import { TABLE_COMMENT } from '../../shared/editor/find-blocks';
import { formatMarkdownTable, parseMarkdownTable } from '../../shared/markdown-table';
import type { Align } from '../../shared/markdown-table';
import { COLUMN_TYPES, compareCells } from '../../shared/values';
import type { ColumnType, Summary } from '../../shared/values';

export interface Column {
	name: string;
	align: Align;
	type: ColumnType;
	summary?: Summary;
}

export interface SimpleTable {
	columns: Column[];
	rows: string[][];
	/** Settings that match no column. Kept as written. */
	unknown: string[];
}

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

// --- The comment: `<!-- dp-table: weight=number, total=weight -->` ---

interface Token {
	text: string;
	quoted: boolean;
}

/** Splits on a character, but not inside "quotes". */
function splitOutsideQuotes(text: string, separator: string): string[] {
	const parts: string[] = [];
	let part = '';
	let quoted = false;
	for (let i = 0; i < text.length; i++) {
		const char = text.charAt(i);
		if (quoted && char === '\\') {
			part += char + text.charAt(++i);
			continue;
		}
		if (char === '"') quoted = !quoted;
		if (char === separator && !quoted) {
			parts.push(part);
			part = '';
		} else {
			part += char;
		}
	}
	return [...parts, part];
}

function readToken(raw: string): Token {
	const inner = /^"(.*)"$/.exec(raw.trim())?.[1];
	return inner === undefined
		? { text: raw.trim(), quoted: false }
		: { text: inner.replace(/\\(.)/g, '$1'), quoted: true };
}

function readSettings(comment: string): { left: Token; right: Token; raw: string }[] {
	const body = (TABLE_COMMENT.exec(comment)?.[1] ?? '').trim().replace(/^:/, '');
	return splitOutsideQuotes(body, ',')
		.map((raw) => raw.trim())
		.filter((raw) => raw !== '')
		.map((raw) => {
			const [left = '', ...right] = splitOutsideQuotes(raw, '=');
			return { left: readToken(left), right: readToken(right.join('=')), raw };
		});
}

function writeName(name: string): string {
	const plain = name !== '' && !/[,="\\]|--/.test(name) && !/^(total|average)$/i.test(name);
	// `\>` keeps a `-->` in a column name from closing the comment.
	return plain ? name : `"${name.replace(/["\\>]/g, '\\$&')}"`;
}

function writeComment(table: SimpleTable): string {
	const settings = new Set([
		...table.columns.filter((c) => c.type !== 'text').map((c) => `${writeName(c.name)}=${c.type}`),
		...table.columns.flatMap((c) => (c.summary ? [`${c.summary}=${writeName(c.name)}`] : [])),
		...table.unknown,
	]);
	return settings.size ? `<!-- dp-table: ${[...settings].join(', ')} -->` : '<!-- dp-table -->';
}

// --- Reading and writing the whole block ---

export function parseSimpleTable(source: string): SimpleTable | null {
	const [comment = '', ...lines] = source.split('\n');
	const table = parseMarkdownTable(lines);
	if (!table) return null;

	const columns = table.header.map<Column>((name, c) => ({ name, align: table.align[c] ?? null, type: 'text' }));
	const unknown: string[] = [];

	for (const { left, right, raw } of readSettings(comment)) {
		const key = left.quoted ? '' : left.text.toLowerCase();
		const summary = key === 'total' || key === 'average' ? key : undefined;
		const type = COLUMN_TYPES.find((t) => t === right.text.toLowerCase());
		const matches = columns.filter((c) => sameName(c.name, summary ? right.text : left.text));

		if (!matches.length || (!summary && !type)) unknown.push(raw);
		for (const column of matches) {
			if (summary) column.summary = summary;
			else if (type) column.type = type;
		}
	}
	return { columns, rows: table.rows, unknown };
}

export function formatSimpleTable(table: SimpleTable): string {
	const markdown = formatMarkdownTable({
		header: table.columns.map((c) => c.name),
		align: table.columns.map((c) => c.align),
		rows: table.rows,
	});
	return `${writeComment(table)}\n${markdown}`;
}

// --- Edits. Each returns a new table. ---

function insertAt<T>(list: T[], index: number, item: T): T[] {
	return [...list.slice(0, index), item, ...list.slice(index)];
}

function removeAt<T>(list: T[], index: number): T[] {
	return list.filter((_, i) => i !== index);
}

function move<T>(list: T[], from: number, to: number): T[] {
	const item = list[from];
	return item === undefined || to < 0 || to >= list.length ? list : insertAt(removeAt(list, from), to, item);
}

export function setCell(table: SimpleTable, row: number, col: number, text: string): SimpleTable {
	const rows = table.rows.map((cells, r) => (r === row ? cells.map((t, c) => (c === col ? text : t)) : cells));
	return { ...table, rows };
}

export function insertRow(table: SimpleTable, index: number): SimpleTable {
	return { ...table, rows: insertAt(table.rows, index, table.columns.map(() => '')) };
}

export function deleteRow(table: SimpleTable, index: number): SimpleTable {
	return { ...table, rows: removeAt(table.rows, index) };
}

export function moveRow(table: SimpleTable, from: number, to: number): SimpleTable {
	return { ...table, rows: move(table.rows, from, to) };
}

export function insertColumn(table: SimpleTable, index: number): SimpleTable {
	let number = table.columns.length + 1;
	while (table.columns.some((c) => sameName(c.name, `Column ${number}`))) number++;
	const column: Column = { name: `Column ${number}`, align: null, type: 'text' };
	return {
		...table,
		columns: insertAt(table.columns, index, column),
		rows: table.rows.map((row) => insertAt(row, index, '')),
	};
}

export function deleteColumn(table: SimpleTable, index: number): SimpleTable {
	return {
		...table,
		columns: removeAt(table.columns, index),
		rows: table.rows.map((row) => removeAt(row, index)),
	};
}

export function moveColumn(table: SimpleTable, from: number, to: number): SimpleTable {
	return {
		...table,
		columns: move(table.columns, from, to),
		rows: table.rows.map((row) => move(row, from, to)),
	};
}

export function updateColumn(table: SimpleTable, index: number, change: Partial<Column>): SimpleTable {
	return { ...table, columns: table.columns.map((c, i) => (i === index ? { ...c, ...change } : c)) };
}

/** Changing the type also drops a summary the new type cannot show. */
export function setColumnType(table: SimpleTable, index: number, type: ColumnType): SimpleTable {
	const column = table.columns[index];
	if (!column || column.type === type) return table;
	const keep = type === 'number' || (type === 'checkbox' && column.summary === 'total');
	const change: Partial<Column> = { type, summary: keep ? column.summary : undefined };
	if (type === 'number') change.align = 'right';
	else if (column.type === 'number' && column.align === 'right') change.align = null;
	return updateColumn(table, index, change);
}

/** Reorders the rows themselves, so the order is the same outside Obsidian. */
export function sortRows(table: SimpleTable, col: number, direction: 'asc' | 'desc'): SimpleTable {
	const type = table.columns[col]?.type ?? 'text';
	const rows = [...table.rows].sort((a, b) => compareCells(a[col] ?? '', b[col] ?? '', type, direction));
	return { ...table, rows };
}
