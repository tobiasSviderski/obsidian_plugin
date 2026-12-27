import { normalizePath } from 'obsidian';
import type { App, TFile } from 'obsidian';
import { readable } from 'svelte/store';
import type { Readable } from 'svelte/store';
import { compareText } from '../values';
import type { DataRow } from './query';

export interface Row extends DataRow {
	file: TFile;
	values: Record<string, unknown>; // the note's properties
}

export interface RowSource {
	folder: string;
	/** Paths inside the folder, without `.md`, of notes that are not rows. */
	exclude: string[];
}

const folderPrefix = (folder: string) => (normalizePath(folder) === '/' ? '' : `${normalizePath(folder)}/`);

/** How a note is named in the `exclude` list. */
export function pathInFolder(folder: string, file: TFile): string {
	return file.path.slice(folderPrefix(folder).length).replace(/\.md$/, '');
}

export function rowsFromFolder(app: App, { folder, exclude }: RowSource): Row[] {
	const prefix = folderPrefix(folder);
	const excluded = new Set(exclude);
	return app.vault
		.getMarkdownFiles()
		.filter((file) => file.path.startsWith(prefix) && !excluded.has(pathInFolder(folder, file)))
		.sort((a, b) => compareText(a.basename, b.basename))
		.map((file) => ({
			file,
			name: file.basename,
			values: app.metadataCache.getFileCache(file)?.frontmatter ?? {},
			created: file.stat.ctime,
			changed: file.stat.mtime,
		}));
}

/** Rows of a folder that stay up to date while something is using them. */
export function rowsStore(app: App, source: RowSource): Readable<Row[]> {
	const prefix = folderPrefix(source.folder);
	const inFolder = (path: string) => path.startsWith(prefix);

	return readable<Row[]>([], (set) => {
		let timer: number | undefined;
		const refresh = () => set(rowsFromFolder(app, source));
		// Many notes can change at once, such as after a sync.
		const refreshSoon = () => {
			window.clearTimeout(timer);
			timer = window.setTimeout(refresh, 10);
		};
		refresh();

		const cacheRefs = [
			app.metadataCache.on('changed', (file) => { if (inFolder(file.path)) refreshSoon(); }),
			app.metadataCache.on('resolved', refreshSoon),
		];
		const vaultRefs = [
			app.vault.on('create', (file) => { if (inFolder(file.path)) refreshSoon(); }),
			app.vault.on('delete', (file) => { if (inFolder(file.path)) refreshSoon(); }),
			app.vault.on('rename', (file, oldPath) => {
				if (inFolder(file.path) || inFolder(oldPath)) refreshSoon();
			}),
		];

		return () => {
			window.clearTimeout(timer);
			cacheRefs.forEach((ref) => app.metadataCache.offref(ref));
			vaultRefs.forEach((ref) => app.vault.offref(ref));
		};
	});
}
