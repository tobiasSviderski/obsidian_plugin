import { Text } from '@codemirror/state';
import type { App, TFile } from 'obsidian';
import { writable } from 'svelte/store';
import type { Readable } from 'svelte/store';
import { saveOpenEditors } from '../../shared/data/properties';
import { isRaw } from '../../shared/data/settings';
import { findBlocks } from '../../shared/editor/find-blocks';
import type { Block } from '../../shared/editor/find-blocks';
import { saveBlock } from '../../shared/save-block';
import { parseRaw } from './schema';

export const DB_BLOCK = 'dp-db';

/** Where the settings of a database are, and how to save them. */
export interface Definition {
	/** The YAML. Null while it is loading, or when there is no database. */
	source: Readable<string | null>;
	/** The note that holds it. */
	path: () => string;
	save: (source: string) => void;
	destroy: () => void;
}

/** The first database that is set up in a note, not one that only points to another note. */
export function findDatabase(note: string): Block | undefined {
	return findBlocks(Text.of(note.split(/\r?\n/)), new Set([DB_BLOCK])).find((block) => {
		try {
			return isRaw(parseRaw(block.source).source);
		} catch {
			return false;
		}
	});
}

/** The database in another note, for `database: "[[Tasks]]"`. */
export function linkedDefinition(
	app: App,
	link: string,
	fromPath: string,
	onMissing: (missing: boolean) => void,
): Definition {
	const source = writable<string | null>(null);
	let file: TFile | null = null;
	let block: Block | undefined;
	let saving = Promise.resolve();
	let writes = 0;

	const show = (note: string) => {
		if (writes) return; // our own change is on its way to the file
		block = findDatabase(note);
		source.set(block?.source ?? null);
		onMissing(!block);
	};

	const load = async () => {
		file = app.metadataCache.getFirstLinkpathDest(link, fromPath);
		if (file) {
			show(await app.vault.cachedRead(file));
			return;
		}
		block = undefined;
		source.set(null);
		onMissing(true);
	};
	void load();

	const write = async (old: Block, next: string) => {
		try {
			if (file) {
				await saveOpenEditors(app, file);
				await saveBlock(app, file.path, old, next);
			}
		} catch (e) {
			console.error(e);
		}
		writes--;
		// Shows what is really in the note, also when saving failed.
		if (!writes && file) show(await app.vault.read(file));
	};

	const refs = [
		app.metadataCache.on('changed', (changed, data) => { if (changed === file) show(data); }),
		app.metadataCache.on('resolved', () => { if (!block) void load(); }),
	];
	const deleted = app.vault.on('delete', (gone) => { if (gone === file) void load(); });

	return {
		source,
		path: () => file?.path ?? '',
		save: (next) => {
			if (!block) return;
			const old = block;
			block = { ...old, source: next };
			source.set(next);
			writes++;
			saving = saving.then(() => write(old, next));
		},
		destroy: () => {
			refs.forEach((ref) => app.metadataCache.offref(ref));
			app.vault.offref(deleted);
		},
	};
}
