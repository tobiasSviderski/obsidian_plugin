import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addField, addView, deleteView, duplicateView, removeField, setExcluded, setLabel, setOptions, setSort } from '../src/features/db/edits';
import type { Edit } from '../src/features/db/edits';
import { fieldsOfView, formatRaw, parseDatabaseLink, parseDbConfig, parseRaw } from '../src/features/db/schema';
import { editFilters, optionsOf } from '../src/shared/data/settings';
import type { Raw } from '../src/shared/data/settings';

const SOURCE = `
source:
  folder: Data/Tasks
  later: kept
color: mine
fields:
  - key: status
    type: select
    options:
      - name: todo
        color: green
        note: kept
      - done
  - due
  - key: hours
    type: number
    width: 80
views:
  - just text
  - name: All
    zoom: 3
    filters:
      - unknown: kept
      - field: status
        op: is
        value: todo
  - name: By status
    type: board
    group: status
    fields: [hours, gone, file.mtime]
`;

function edit(...edits: Edit[]) {
	const raw = parseRaw(SOURCE);
	edits.forEach((e) => e(raw));
	const next = formatRaw(raw);
	return { raw: parseRaw(next), config: parseDbConfig(next) };
}
const { views, fields } = parseDbConfig(SOURCE);
const [all, board] = views;
assert.ok(all && board);

test('reads fields and views', () => {
	assert.deepEqual(fields.map((f) => `${f.key} ${f.type}`), ['status select', 'due text', 'hours number']);
	assert.deepEqual(views.map((v) => `${v.name} ${v.type} ${v.index}`), ['All table 1', 'By status board 2']);
	assert.deepEqual(fieldsOfView(parseDbConfig(SOURCE), board).map((f) => f.label), ['hours', 'Last changed']);
	assert.equal(all.filters[0]?.index, 1);
	assert.throws(() => parseDbConfig('fields: []'));
	assert.equal(parseDbConfig('source: {folder: A}').views[0]?.name, 'Table');
});

test('a change keeps keys the plugin does not know', () => {
	const { raw } = edit(setSort(all, { field: 'due', direction: 'desc' }), setLabel('hours', 'Hours'));
	assert.equal(raw.color, 'mine');
	assert.deepEqual(raw.source, { folder: 'Data/Tasks', later: 'kept' });
	assert.deepEqual((raw.fields as Raw[])[2], { key: 'hours', type: 'number', width: 80, label: 'Hours' });
	const [first, view] = raw.views as Raw[];
	assert.equal(first, 'just text');
	assert.equal(view?.zoom, 3);
	assert.deepEqual(view?.sort, { field: 'due', direction: 'desc' });
});

test('filters are edited in place', () => {
	const target: Raw = { filters: [{ unknown: 1 }, { field: 'a', op: 'is', extra: 1 }] };
	editFilters(target, { index: 1, change: { value: ['x'] } });
	assert.deepEqual(target.filters, [{ unknown: 1 }, { field: 'a', op: 'is', extra: 1, value: ['x'] }]);
	editFilters(target, { remove: 1 });
	editFilters(target, { remove: 0 });
	assert.deepEqual(target, {});
});

test('views', () => {
	assert.deepEqual(edit(duplicateView(all, 'Copy')).config.views.map((v) => v.name), ['All', 'Copy', 'By status']);
	assert.deepEqual(edit(deleteView(all)).config.views.map((v) => v.name), ['By status']);
	const raw = parseRaw('source: {folder: A}');
	addView('Board', 'board', 'status')(raw);
	assert.deepEqual(parseDbConfig(formatRaw(raw)).views.map((v) => v.name), ['Table', 'Board']);
});

test('fields', () => {
	const added = edit(addField(board, 'size', 'number')).config;
	assert.deepEqual(added.views[1]?.fields, ['hours', 'gone', 'file.mtime', 'size']);
	assert.equal(added.fields[3]?.type, 'number');
	const removed = edit(removeField('status')).config;
	assert.deepEqual(removed.fields.map((f) => f.key), ['due', 'hours']);
	assert.equal(removed.views[0]?.filters.length, 0);
	assert.equal(removed.views[1]?.group, undefined);
});

test('options', () => {
	const [status] = fields;
	assert.ok(status);
	const rows = ['later', 'todo'].map((value) => ({ name: '', values: { status: value } }));
	const options = optionsOf(status, rows);
	assert.deepEqual(options.map((o) => `${o.name} ${o.color}`), ['todo green', 'done orange', 'later teal']);
	const [field] = edit(setOptions('status', options)).raw.fields as { options: Raw[] }[];
	assert.deepEqual(field?.options[0], { name: 'todo', color: 'green', note: 'kept' });
});

test('removed rows', () => {
	const { config, raw } = edit(setExcluded(['Sub/A']));
	assert.deepEqual(config.exclude, ['Sub/A']);
	assert.equal((raw.source as Raw).later, 'kept');
});

test('a link to a database works with and without quotes', () => {
	assert.equal(parseDatabaseLink(parseRaw('database: "[[Tasks]]"')), 'Tasks');
	assert.equal(parseDatabaseLink(parseRaw('database: [[Tasks]]')), 'Tasks');
	assert.equal(parseDatabaseLink(parseRaw('database: Folder/Tasks')), 'Folder/Tasks');
	assert.equal(parseDatabaseLink(parseRaw('view: x')), null);
});
