import type { App } from 'obsidian';
import { derived, writable } from 'svelte/store';
import type { Readable } from 'svelte/store';
import type { DataRow } from '../../shared/data/query';
import type { FieldDef } from '../../shared/data/settings';
import { Database } from '../db/database';
import { linkedDefinition } from '../db/definition';
import { History } from '../db/history';
import { allFields } from '../db/menus';
import { readTable } from './table-source';

export interface ChartInput {
	state: 'loading' | 'ready' | 'none';
	rows: DataRow[];
	fields: FieldDef[];
}

/** The rows a chart is drawn from. */
export interface ChartSource {
	name: string;
	input: Readable<ChartInput>;
	/** Reads the table above the chart again. */
	refresh: () => void;
	destroy: () => void;
}

const empty = (state: 'loading' | 'none'): ChartInput => ({ state, rows: [], fields: [] });

export function databaseSource(app: App, link: string, sourcePath: string): ChartSource {
	const missing = writable(false);
	const definition = linkedDefinition(app, link, sourcePath, (isMissing) => missing.set(isMissing));
	const db = new Database(app, definition, () => new History());
	return {
		name: link,
		input: derived([db.settings, db.rows, missing], ([{ config, error }, rows, isMissing]): ChartInput =>
			(config ? { state: 'ready', rows, fields: allFields(config) } : empty(isMissing || error ? 'none' : 'loading'))),
		refresh: () => undefined,
		destroy: () => db.destroy(),
	};
}

export function tableSource(read: () => string | null | Promise<string | null>): ChartSource {
	const input = writable(empty('loading'));
	let last: string | null | undefined;
	let stopped = false;

	const refresh = async () => {
		const source = await read();
		if (stopped || source === last) return;
		last = source;
		const table = source === null ? null : readTable(source);
		input.set(table ? { state: 'ready', ...table } : empty('none'));
	};
	void refresh();

	return {
		name: 'The table above',
		input,
		refresh: () => void refresh(),
		destroy: () => {
			stopped = true;
		},
	};
}
