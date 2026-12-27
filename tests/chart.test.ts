import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chartData, chartTitle, parseChart } from '../src/features/chart/model';
import { readTable } from '../src/features/chart/table-source';
import { editText, piecesOf, readValue, toggleItem } from '../src/features/db/cells';
import { tableBefore } from '../src/shared/markdown-table';
import { parseFields } from '../src/shared/data/settings';

const fields = parseFields([
	{ key: 'status', type: 'select', options: [{ name: 'todo', color: 'red' }, { name: 'done' }] },
	{ key: 'due', type: 'date' },
	{ key: 'hours', type: 'number' },
	{ key: 'who' },
]);
const rows = [
	{ name: 'A', values: { status: 'done', due: '2026-07-03', hours: 2, who: 'x' } },
	{ name: 'B', values: { status: 'todo', due: '2026-07-30', hours: 3, who: 'y' } },
	{ name: 'C', values: { status: 'done', due: '2026-10-01', hours: 5 } },
	{ name: 'D', values: { status: 'done' } },
];
const points = (raw: Record<string, unknown>) =>
	chartData(rows, parseChart(raw), fields).points.map((p) => `${p.key}=${p.value}`).join(' ');

test('counts rows by option, in the order of the options', () => {
	assert.equal(points({ group: 'status' }), 'todo=1 done=3');
	assert.equal(points({}), 'todo=1 done=3');
});

test('months without rows stay on the axis', () => {
	assert.equal(points({ group: 'due', value: 'hours' }), '2026-07=5 2026-08=0 2026-09=0 2026-10=5');
	assert.equal(points({ group: 'due', value: 'hours', summary: 'average' }), '2026-07=2.5 2026-08=null 2026-09=null 2026-10=5');
	assert.equal(points({ group: 'due', type: 'pie' }), '2026-07=2 2026-10=1 =1');
});

test('filters', () => {
	assert.equal(points({ group: 'who', filters: [{ field: 'status', op: 'is', value: 'done' }] }), 'x=1 =2');
});

test('small slices are put together', () => {
	const many = Array.from({ length: 12 }, (_, i) => ({ name: `${i}`, values: { who: `p${i}`, hours: 20 - i } }));
	const { points: slices } = chartData(many, parseChart({ type: 'pie', group: 'who', value: 'hours' }), fields);
	assert.equal(slices.length, 8);
	assert.equal(slices[7]?.name, 'Other');
	assert.equal(slices.reduce((sum, p) => sum + (p.value ?? 0), 0), many.reduce((sum, r) => sum + r.values.hours, 0));
});

test('titles', () => {
	assert.equal(chartTitle(parseChart({ group: 'due', value: 'hours' }), fields), 'Sum of hours by month');
	assert.equal(chartTitle(parseChart({ title: 'Mine' }), fields), 'Mine');
});

test('reads the table above', () => {
	const plain = 'Text\n\n| Item | Cost |\n| --- | --: |\n| **Tent** | 2 100 |\n| Stove | 640 |\n\n';
	const table = readTable(tableBefore(plain) ?? '');
	assert.deepEqual(table?.fields.map((f) => `${f.key} ${f.type}`), ['Item text', 'Cost number']);
	assert.equal(table?.rows[0]?.values.Item, 'Tent');
	const data = chartData(table?.rows ?? [], parseChart({ group: 'Item', value: 'Cost' }), table?.fields ?? []);
	assert.deepEqual(data.points.map((p) => p.key), ['Tent', 'Stove']); // the order of the table
	assert.equal(tableBefore(`${plain}More text`), null);
	const simple = readTable(tableBefore('a\n<!-- dp-table: When=date -->\n| When | N |\n|---|---|\n| 1.2.2026 | 3 |\n') ?? '');
	assert.deepEqual(simple?.fields.map((f) => f.type), ['date', 'number']);
});

test('typed text keeps the kind of value', () => {
	assert.equal(readValue('1,5', 'number', null), 1.5);
	assert.equal(readValue('soon', 'number', 2), 'soon');
	assert.equal(readValue('', 'text', 'a'), null);
	assert.deepEqual(readValue('a, b', 'text', ['x']), ['a', 'b']);
	assert.deepEqual(readValue('', 'text', ['x']), []);
	const authors = ['Smith, John', 'Lee'];
	assert.deepEqual(readValue(editText(authors), 'text', authors), authors);
	assert.deepEqual(readValue('[[A, B]], [[C]]', 'text', ['x']), ['[[A, B]]', '[[C]]']);
});

test('options and links are added and taken out', () => {
	assert.equal(toggleItem('a', 'b', false), 'b');
	assert.equal(toggleItem('a', 'a', false), null);
	assert.deepEqual(toggleItem(null, 'a', true), ['a']);
	assert.deepEqual(toggleItem(['[[People/Ben]]', '[[C]]'], '[[Ben]]', true), ['[[C]]']);
});

test('links in a text', () => {
	assert.deepEqual(piecesOf('see [[A/B|b]] or https://x.org/a.'), [
		{ text: 'see ' }, { text: 'b', note: 'A/B' }, { text: ' or ' }, { text: 'x.org/a.', url: 'https://x.org/a.' },
	]);
});
