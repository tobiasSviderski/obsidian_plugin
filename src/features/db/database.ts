import { Notice, TFile, normalizePath, stringifyYaml } from 'obsidian';
import type { App } from 'obsidian';
import { derived, get, readable, writable } from 'svelte/store';
import type { Readable } from 'svelte/store';
import { updateProperties } from '../../shared/data/properties';
import { NAME, isEmpty } from '../../shared/data/query';
import { pathInFolder, rowsFromFolder, rowsStore } from '../../shared/data/rows';
import type { Row } from '../../shared/data/rows';
import type { Definition } from './definition';
import { setExcluded } from './edits';
import type { Edit } from './edits';
import type { History, Step, ValueChange } from './history';
import { FILE_DATES, formatRaw, parseDbConfig, parseRaw } from './schema';
import type { DbConfig, ViewDef } from './schema';

export interface Loaded {
	config: DbConfig | null;
	error: string | null;
}

export interface NewValue {
	row: Row;
	key: string;
	value: unknown;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** Characters that Obsidian does not allow in names, or that break links. */
const BAD_NAME = /[\\/:*?"<>|#^[\]]/;

/** A database that is on screen: its settings, its rows, and everything that changes them. */
export class Database {
	readonly settings: Readable<Loaded>;
	readonly rows: Readable<Row[]>;
	/** Values that are being saved, shown until Obsidian has read the note again. */
	private pending = writable(new Map<string, Record<string, unknown>>());
	private writing = new Map<string, number>();

	constructor(readonly app: App, private definition: Definition, private historyOf: (key: string) => History) {
		this.settings = derived(definition.source, (source): Loaded => {
			if (source === null) return { config: null, error: null };
			try {
				return { config: parseDbConfig(source), error: null };
			} catch (e) {
				return { config: null, error: (e as Error).message };
			}
		});
		this.rows = derived([this.savedRows(), this.pending], ([rows, pending]) =>
			rows.map((row) => {
				const values = pending.get(row.file.path);
				return values ? { ...row, values: { ...row.values, ...values } } : row;
			}));
	}

	destroy(): void {
		this.definition.destroy();
	}

	get path(): string {
		return this.definition.path();
	}

	private get config(): DbConfig | null {
		return get(this.settings).config;
	}

	/** The rows as Obsidian knows them. Starts again when the folder changes. */
	private savedRows(): Readable<Row[]> {
		return readable<Row[]>([], (set) => {
			let key: string | undefined;
			let stop: (() => void) | undefined;
			// Notes that Obsidian has read again. Their pending values go only after the rows are
			// renewed, or a row could miss its values for a moment and drop out of a filter.
			const read = new Set<string>();
			const show = (rows: Row[]) => {
				set(rows);
				for (const path of read) if (!this.writing.get(path)) this.forget(path);
				read.clear();
			};
			const stopSettings = this.settings.subscribe(({ config }) => {
				// A note that holds the database is not one of its rows.
				const own = config ? this.file(this.path) : null;
				const source = config && {
					folder: config.folder,
					exclude: own ? [...config.exclude, pathInFolder(config.folder, own)] : config.exclude,
				};
				const next = JSON.stringify(source);
				if (next === key) return;
				key = next;
				stop?.();
				stop = source ? rowsStore(this.app, source).subscribe(show) : undefined;
				if (!source) set([]);
			});
			const changed = this.app.metadataCache.on('changed', (file) => read.add(file.path));
			return () => {
				stopSettings();
				stop?.();
				this.app.metadataCache.offref(changed);
			};
		});
	}

	private forget(path: string): void {
		if (!get(this.pending).has(path)) return;
		this.pending.update((map) => {
			const next = new Map(map);
			next.delete(path);
			return next;
		});
	}

	private get history(): History {
		return this.historyOf([this.path, this.config?.folder].join('\n'));
	}

	private file(path: string): TFile | null {
		const file = this.app.vault.getAbstractFileByPath(path);
		return file instanceof TFile ? file : null;
	}

	/** Runs something that writes files. Shows a message when it fails. */
	private async attempt(what: string, run: () => Promise<unknown>): Promise<boolean> {
		try {
			await run();
			return true;
		} catch (e) {
			console.error(e);
			new Notice(`Could not ${what}. ${(e as Error).message}`);
			return false;
		}
	}

	// --- Settings and values ---

	/** Changes the YAML. Keys the edits do not touch stay as they are. */
	change(...edits: Edit[]): void {
		const settings = this.saveSettings(edits);
		if (settings) this.history.add({ settings });
	}

	private saveSettings(edits: Edit[]): Step['settings'] {
		const before = get(this.definition.source);
		if (before === null) return undefined;
		const raw = parseRaw(before);
		const old = formatRaw(raw);
		for (const edit of edits) edit(raw);
		const after = formatRaw(raw);
		if (after === old) return undefined;
		this.definition.save(after);
		return { before, after };
	}

	/** Changes properties of the row notes, and settings that belong to it, as one step to undo. */
	async setValues(changes: NewValue[], ...edits: Edit[]): Promise<void> {
		const settings = edits.length ? this.saveSettings(edits) : undefined;
		const values = changes
			.map(({ row, key, value }): ValueChange => ({ path: row.file.path, key, before: row.values[key], after: value }))
			.filter(({ before, after }) => !same(before, after));
		if (settings || values.length) this.history.add({ values, settings });
		await this.writeValues(values.map(({ path, key, after }) => ({ path, key, value: after })));
	}

	private async writeValues(changes: { path: string; key: string; value: unknown }[]): Promise<void> {
		const byPath = new Map<string, Record<string, unknown>>();
		for (const { path, key, value } of changes) byPath.set(path, { ...byPath.get(path), [key]: value });
		if (!byPath.size) return;
		this.pending.update((map) => {
			const next = new Map(map);
			for (const [path, values] of byPath) next.set(path, { ...next.get(path), ...values });
			return next;
		});

		for (const [path, values] of byPath) {
			this.writing.set(path, (this.writing.get(path) ?? 0) + 1);
			const saved = await this.attempt(`save "${path}"`, async () => {
				const file = this.file(path);
				if (!file) throw new Error('The note is gone.');
				await updateProperties(this.app, file, values);
			});
			this.writing.set(path, (this.writing.get(path) ?? 1) - 1);
			if (!saved) this.forget(path);
		}
	}

	// --- Rows ---

	/** The properties of a new row. A filter such as "status is todo" fills in its value. */
	private newValues(config: DbConfig, view: ViewDef): Record<string, unknown> {
		const values: Record<string, unknown> = {};
		for (const { key } of config.fields) if (key !== NAME && !FILE_DATES.includes(key)) values[key] = null;
		for (const { field, op, value } of view.filters) {
			const wanted: unknown = Array.isArray(value) && value.length === 1 ? value[0] : value;
			if (op === 'is' && field in values && !Array.isArray(wanted) && !isEmpty(wanted)) values[field] = wanted;
		}
		return values;
	}

	private isGoodName(name: string): boolean {
		if (!BAD_NAME.test(name) && !name.startsWith('.')) return true;
		new Notice('A name cannot start with a dot or contain \\ / : * ? " < > | # ^ [ ]');
		return false;
	}

	/** Adds a note to the folder. Returns its path. */
	async addRow(view: ViewDef, extra: Record<string, unknown> = {}, name = 'Untitled'): Promise<string | undefined> {
		const { config } = this;
		if (!config || !this.isGoodName(name)) return undefined;
		const folder = normalizePath(config.folder);
		let path = normalizePath(`${folder}/${name}.md`);
		for (let i = 2; this.app.vault.getAbstractFileByPath(path); i++) path = normalizePath(`${folder}/${name} ${i}.md`);

		const values = { ...this.newValues(config, view), ...extra };
		const yaml = Object.keys(values).length ? stringifyYaml(values).replace(/: null$/gm, ':').trimEnd() : '';
		const content = yaml ? `---\n${yaml}\n---\n` : '';
		const added = await this.attempt('add a row', async () => {
			if (!this.app.vault.getAbstractFileByPath(folder)) await this.app.vault.createFolder(folder);
			// Obsidian needs a moment to read the new note, so show the values already.
			this.pending.update((map) => new Map(map).set(path, values));
			await this.app.vault.create(path, content);
		});
		if (!added) return undefined;
		this.history.add({ created: { path, content } });
		return path;
	}

	/** Gives the note of a row another name. Returns its path. */
	async rename(row: Row, name: string): Promise<string> {
		const from = row.file.path;
		if (!name || name === row.name || !this.isGoodName(name)) return from;
		const to = normalizePath(`${row.file.parent?.path ?? ''}/${name}.md`);
		const other = this.app.vault.getAbstractFileByPath(to);
		if (other && other !== row.file) {
			new Notice(`There is already a note called "${name}".`);
			return from;
		}
		const renamed = await this.attempt('rename the note', () => this.app.fileManager.renameFile(row.file, to));
		if (!renamed) return from;
		this.forget(from);
		this.history.add({ rename: { from, to } });
		return to;
	}

	/** Takes a row out of the database. Its note stays. */
	removeRow(row: Row): void {
		const { config } = this;
		if (config) this.change(setExcluded([...config.exclude, pathInFolder(config.folder, row.file)]));
	}

	/** The notes that were taken out and still exist. */
	removedRows(): Row[] {
		const { config } = this;
		if (!config) return [];
		return rowsFromFolder(this.app, { folder: config.folder, exclude: [] })
			.filter((row) => config.exclude.includes(pathInFolder(config.folder, row.file)));
	}

	restoreRow(row: Row): void {
		const { config } = this;
		if (!config) return;
		const restored = pathInFolder(config.folder, row.file);
		this.change(setExcluded(config.exclude.filter((path) => path !== restored)));
	}

	async trashRow(row: Row): Promise<void> {
		await this.attempt('move the note to the trash', () => this.app.fileManager.trashFile(row.file));
	}

	// --- Undo ---

	async undo(): Promise<void> {
		const step = this.history.takeUndo();
		if (step) await this.apply(step, true);
	}

	async redo(): Promise<void> {
		const step = this.history.takeRedo();
		if (step) await this.apply(step, false);
	}

	/** Does a step again, or takes it back. Leaves alone what has changed since. */
	private async apply({ values, settings, rename, created }: Step, back: boolean): Promise<void> {
		let complete = true;

		if (settings) {
			const [from, to] = back ? [settings.after, settings.before] : [settings.before, settings.after];
			const now = get(this.definition.source);
			if (now === from) this.definition.save(to);
			else complete = now === to; // the editor's own undo can be first
		}
		if (values) {
			const changes = values.map(({ path, key, before, after }) => ({
				path, key, from: back ? after : before, value: back ? before : after,
			}));
			const fresh = changes.filter(({ path, key, from }) => {
				const file = this.file(path);
				if (!file) return false;
				const saved = this.app.metadataCache.getFileCache(file)?.frontmatter;
				const current: Record<string, unknown> = { ...saved, ...get(this.pending).get(path) };
				return same(current[key], from);
			});
			complete &&= fresh.length === changes.length;
			await this.writeValues(fresh);
		}
		if (rename) {
			const [from, to] = back ? [rename.to, rename.from] : [rename.from, rename.to];
			const file = this.file(from);
			if (!file || this.file(to)) complete = false;
			else await this.attempt('rename the note', () => this.app.fileManager.renameFile(file, to));
		}
		if (created) {
			const file = this.file(created.path);
			if (!back) {
				if (file) complete = false;
				else await this.attempt('add the row', () => this.app.vault.create(created.path, created.content));
			} else if (!file || (await this.app.vault.read(file)).trim() !== created.content.trim()) {
				complete = false; // never throw away something that was written in it
			} else {
				await this.attempt('remove the row', () => this.app.fileManager.trashFile(file));
			}
		}
		if (!complete) new Notice('Part of this could not be undone or redone, because it has changed since.');
	}
}
