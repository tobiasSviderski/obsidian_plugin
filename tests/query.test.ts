import assert from 'node:assert/strict';
import { test } from 'node:test';
import { filterRows, groupRows, linkLabel, periodOf, periodsBetween, sortRows, summarizeRows, toText } from '../src/shared/data/query';
import type { DataRow, FieldType, Filter } from '../src/shared/data/query';

const TYPES: Record<string, FieldType> = {
	'file.name': 'text', status: 'select', due: 'date', done: 'checkbox', hours: 'number', who: 'link', tags: 'select',
};
const row = (name: string, values: Record<string, unknown>): DataRow => ({ name, values });
const rows = [
	row('A', { status: 'todo', due: '2026-01-31', done: true, hours: 2, who: '[[People/Ben|Benny]]', tags: ['x', 'y'] }),
	row('B', { status: 'done', due: '2026-03-01T10:00', done: false, hours: 10, who: '[[Dana]]', tags: ['x'] }),
	row('C', { status: 'todo', due: null, hours: '1,5' }),
	row('D', { status: '', due: '2025-12-29', hours: 'n/a', tags: [] }),
];
const names = (list: DataRow[]) => list.map((r) => r.name).join('');
const where = (...filters: Filter[]) => names(filterRows(rows, filters, (key) => TYPES[key]));

test('links are shown by their alias or note name', () => {
	assert.equal(linkLabel('[[People/Ben|Benny]]'), 'Benny');
	assert.equal(linkLabel('[[People/Ben Carter]]'), 'Ben Carter');
	assert.equal(linkLabel('see [[Ben]]'), null);
	assert.equal(toText(['[[Ben]]', 3]), 'Ben, 3');
});

test('filters', () => {
	assert.equal(where({ field: 'status', op: 'is', value: 'Todo' }), 'AC');
	assert.equal(where({ field: 'status', op: 'is', value: ['todo', 'done'] }), 'ABC');
	assert.equal(where({ field: 'status', op: 'is not', value: ['todo'] }), 'BD');
	assert.equal(where({ field: 'status', op: 'is empty' }), 'D');
	assert.equal(where({ field: 'tags', op: 'is', value: 'x' }), 'AB');
	assert.equal(where({ field: 'tags', op: 'is empty' }), 'CD');
	assert.equal(where({ field: 'done', op: 'is', value: true }), 'A');
	assert.equal(where({ field: 'done', op: 'is', value: false }), 'BCD');
	assert.equal(where({ field: 'hours', op: '>=', value: 2 }), 'AB');
	assert.equal(where({ field: 'hours', op: '<', value: '2' }), 'C');
	assert.equal(where({ field: 'due', op: '>', value: '2026-01-31' }), 'B');
	assert.equal(where({ field: 'due', op: 'is', value: '2026-03-01' }), 'B');
	assert.equal(where({ field: 'who', op: 'is', value: '[[Dana]]' }), 'B');
	assert.equal(where({ field: 'who', op: 'contains', value: 'ben' }), 'A');
	assert.equal(where({ field: 'file.name', op: 'does not contain', value: 'a' }), 'BCD');
	assert.equal(where({ field: 'hours', op: '>', value: 1 }, { field: 'status', op: 'is', value: 'todo' }), 'AC');
});

test('filters that are not filled in, or on unknown fields, hide nothing', () => {
	assert.equal(where({ field: 'status', op: 'is' }), 'ABCD');
	assert.equal(where({ field: 'status', op: 'is', value: [] }), 'ABCD');
	assert.equal(where({ field: 'gone', op: 'is', value: 'x' }), 'ABCD');
});

test('sorting puts empty values last in both directions', () => {
	const sorted = (field: string, direction: 'asc' | 'desc', order?: string[]) =>
		names(sortRows(rows, { field, direction }, TYPES[field] ?? 'text', order));
	assert.equal(sorted('hours', 'asc'), 'CABD');
	assert.equal(sorted('hours', 'desc'), 'BACD');
	assert.equal(sorted('due', 'asc'), 'DABC');
	assert.equal(sorted('due', 'desc'), 'BADC');
	assert.equal(sorted('status', 'asc', ['todo', 'done']), 'ACBD');
	assert.equal(sorted('status', 'desc', ['todo', 'done']), 'BACD');
	assert.equal(sorted('done', 'desc'), 'ABCD');
	assert.equal(sorted('file.name', 'desc'), 'DCBA');
});

test('groups', () => {
	const groups = (field: string, options = {}) =>
		groupRows(rows, field, TYPES[field] ?? 'text', options).map((g) => `${g.key}:${names(g.rows)}`).join(' ');
	assert.equal(groups('status', { order: ['todo', 'done'] }), 'todo:AC done:B :D');
	assert.equal(groups('tags'), 'x:AB y:A :CD');
	assert.equal(groups('due'), '2025-12:D 2026-01:A 2026-03:B :C');
	assert.equal(groups('due', { period: 'week' }), '2025-12-29:D 2026-01-26:A 2026-02-23:B :C');
	assert.equal(groups('done'), 'No:BCD Yes:A');
});

test('periods', () => {
	assert.equal(periodOf('2026-05-03', 'week'), '2026-04-27');
	assert.equal(periodOf('2026-05-03', 'quarter'), '2026-Q2');
	assert.deepEqual(periodsBetween('2025-11', '2026-02', 'month'), ['2025-11', '2025-12', '2026-01', '2026-02']);
	assert.deepEqual(periodsBetween('2025-Q4', '2026-Q1', 'quarter'), ['2025-Q4', '2026-Q1']);
	assert.deepEqual(periodsBetween('2026-02-27', '2026-03-01', 'day'), ['2026-02-27', '2026-02-28', '2026-03-01']);
	assert.deepEqual(periodsBetween('0001-01-01', '2026-01-01', 'day'), []);
});

test('totals', () => {
	assert.equal(summarizeRows(rows, 'count'), 4);
	assert.equal(summarizeRows(rows, 'sum', 'hours'), 13.5);
	assert.equal(summarizeRows(rows, 'average', 'hours'), 4.5);
	assert.equal(summarizeRows([], 'average', 'hours'), null);
	assert.equal(summarizeRows([row('', { n: 0.1 }), row('', { n: 0.2 })], 'sum', 'n'), 0.3);
});
