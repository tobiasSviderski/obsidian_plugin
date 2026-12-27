export type Align = 'left' | 'center' | 'right' | null;

export interface MarkdownTable {
	header: string[];
	align: Align[];
	rows: string[][];
}

/** Splits `| a | b |` into cells. An escaped `\|` stays inside its cell. */
export function splitRow(line: string): string[] {
	const text = line.trim();
	const cells: string[] = [];
	let cell = '';
	for (let i = text.startsWith('|') ? 1 : 0; i < text.length; i++) {
		if (text[i] === '\\' && text[i + 1] === '|') {
			cell += '|';
			i++;
		} else if (text[i] === '|') {
			cells.push(cell.trim());
			cell = '';
			if (i === text.length - 1) return cells;
		} else {
			cell += text[i];
		}
	}
	cells.push(cell.trim());
	return cells;
}

/** True when two lines are the header and the `| --- |` line of a table. */
export function isTableStart(header: string, delimiter: string): boolean {
	if (!header.includes('|') || !delimiter.includes('|')) return false;
	const cells = splitRow(delimiter);
	return cells.every((c) => /^:?-+:?$/.test(c)) && cells.length === splitRow(header).length;
}

function parseAlign(cell: string): Align {
	const left = cell.startsWith(':');
	const right = cell.endsWith(':');
	if (left && right) return 'center';
	if (right) return 'right';
	return left ? 'left' : null;
}

export function parseMarkdownTable(lines: string[]): MarkdownTable | null {
	const [first, second, ...rest] = lines;
	if (first === undefined || second === undefined || !isTableStart(first, second)) return null;

	const header = splitRow(first);
	const align = splitRow(second).map(parseAlign);
	const rows = rest.map(splitRow);

	// A row with too many cells gets extra columns, so saving never drops text.
	const width = Math.max(header.length, ...rows.map((r) => r.length));
	while (header.length < width) {
		header.push('');
		align.push(null);
	}
	for (const row of rows) while (row.length < width) row.push('');
	return { header, align, rows };
}

function escapeCell(text: string): string {
	return text.trim().replace(/\r?\n/g, '<br>').replace(/\|/g, '\\|');
}

/** Writes the table with padded cells, so the raw text is easy to read. */
export function formatMarkdownTable({ header, align, rows }: MarkdownTable): string {
	const cells = [header, ...rows].map((row) => row.map(escapeCell));
	const widths = header.map((_, c) => Math.max(3, ...cells.map((row) => row[c]?.length ?? 0)));
	const line = (row: string[]) => `| ${row.join(' | ')} |`;

	const [head = '', ...body] = cells.map((row) =>
		line(row.map((text, c) => {
			const width = widths[c] ?? 3;
			return align[c] === 'right' ? text.padStart(width) : text.padEnd(width);
		})),
	);
	const delimiter = line(widths.map((width, c) => {
		const a = align[c];
		const start = a === 'left' || a === 'center' ? ':' : '-';
		const end = a === 'right' || a === 'center' ? ':' : '-';
		return start + '-'.repeat(width - 2) + end;
	}));
	return [head, delimiter, ...body].join('\n');
}

/** The table that ends a text, with the comment above it, or null. Blank lines after it are allowed. */
export function tableBefore(text: string): string | null {
	const lines = text.replace(/\s+$/, '').split(/\r?\n/);
	let start = lines.length;
	while (start > 0 && lines[start - 1]?.includes('|')) start--;
	const [header, delimiter] = lines.slice(start);
	if (header === undefined || delimiter === undefined || !isTableStart(header, delimiter)) return null;
	if (/^ {0,3}<!--\s*dp-table\b/.test(lines[start - 1] ?? '')) start--;
	return lines.slice(start).join('\n');
}
