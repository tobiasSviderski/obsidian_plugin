import { toText } from '../../shared/data/query';
import type { DataRow, FieldType } from '../../shared/data/query';
import type { FieldDef } from '../../shared/data/settings';
import { parseMarkdownTable } from '../../shared/markdown-table';
import { parseDate, parseNumber } from '../../shared/values';
import { parseSimpleTable } from '../table/model';

export interface TableData {
	rows: DataRow[];
	fields: FieldDef[];
}

/** Bold, code and so on would show as marks in a chart. */
const plain = (cell: string) => cell.replace(/<br\s*\/?>/gi, ' ').replace(/(\*\*|__|~~|==|`)(.+?)\1/g, '$2').trim();

function guessType(cells: string[]): FieldType {
	const filled = cells.filter((cell) => cell);
	const every = (test: (cell: string) => boolean) => filled.length > 0 && filled.every(test);
	if (every((cell) => parseNumber(cell) !== null)) return 'number';
	if (every((cell) => parseDate(cell) !== null)) return 'date';
	if (every((cell) => /^\[[ x]\]$/i.test(cell))) return 'checkbox';
	return 'text';
}

/** Reads a Markdown table as rows, with the types of a simple table when it is one. */
export function readTable(source: string): TableData | null {
	const simple = source.trimStart().startsWith('<!--') ? parseSimpleTable(source) : null;
	const table = simple ? null : parseMarkdownTable(source.split('\n'));
	const header = simple?.columns.map((c) => c.name) ?? table?.header;
	const cells = (simple ?? table)?.rows.map((row) => row.map(plain));
	if (!header || !cells) return null;

	const keys = new Set<string>();
	const fields = header.map((name, c): FieldDef => {
		const label = plain(name) || `Column ${c + 1}`;
		let key = label;
		for (let i = 2; keys.has(key); i++) key = `${label} ${i}`;
		keys.add(key);
		const set = simple?.columns[c]?.type;
		const values = cells.map((r) => r[c] ?? '');
		const type = set && set !== 'text' ? set : guessType(values);
		// A chart shows the names in the order of the table. The colours are not used.
		const names = type === 'text' ? [...new Set(values.filter((v) => v).map(toText))] : [];
		return { key, label: key, type, options: names.map((option) => ({ name: option, color: 'gray' })) };
	});
	const rows = cells
		.filter((row) => row.some((cell) => cell))
		.map((row): DataRow => ({
			name: row[0] ?? '',
			values: Object.fromEntries(fields.map((f, c) => [f.key, row[c] ?? ''])),
		}));
	return { rows, fields };
}
