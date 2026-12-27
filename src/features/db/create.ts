import { FuzzySuggestModal, Notice, TFolder, normalizePath, stringifyYaml } from 'obsidian';
import type { App, Editor, FuzzyMatch, TFile } from 'obsidian';
import { rowsFromFolder } from '../../shared/data/rows';
import { insertWidget } from '../../shared/insert-block';
import { DB_BLOCK, findDatabase } from './definition';
import { guessFields } from './guess';

/** Asks for the folder whose notes are the rows. A new name makes a new folder. */
class FolderModal extends FuzzySuggestModal<string> {
	constructor(app: App, private onPick: (path: string) => void) {
		super(app);
		this.setPlaceholder('Folder with the rows, or a name for a new one');
	}

	getItems(): string[] {
		return this.app.vault.getAllFolders().map((folder) => folder.path);
	}

	getItemText(path: string): string {
		return path;
	}

	getSuggestions(query: string): FuzzyMatch<string>[] {
		const matches = super.getSuggestions(query);
		const path = normalizePath(query.trim());
		if (!query.trim() || this.getItems().includes(path)) return matches;
		return [...matches, { item: path, match: { score: 0, matches: [] } }];
	}

	renderSuggestion(match: FuzzyMatch<string>, el: HTMLElement): void {
		if (this.app.vault.getAbstractFileByPath(match.item)) super.renderSuggestion(match, el);
		else el.setText(`Create folder "${match.item}"`);
	}

	onChooseItem(path: string): void {
		this.onPick(path);
	}
}

/** Asks for a note that holds a database. */
class DatabaseModal extends FuzzySuggestModal<TFile> {
	constructor(app: App, private notes: TFile[], private onPick: (note: TFile) => void) {
		super(app);
		this.setPlaceholder('Note with the database');
	}

	getItems(): TFile[] {
		return this.notes;
	}

	getItemText(note: TFile): string {
		return note.path.replace(/\.md$/, '');
	}

	onChooseItem(note: TFile): void {
		this.onPick(note);
	}
}

/** Lets the user choose a database. Gives the link to its note, such as `[[Tasks]]`. */
export async function pickDatabase(app: App, sourcePath: string, onPick: (link: string, note: TFile) => void): Promise<void> {
	const notes: TFile[] = [];
	for (const file of app.vault.getMarkdownFiles()) {
		if (!app.metadataCache.getFileCache(file)?.sections?.some((s) => s.type === 'code')) continue;
		if (findDatabase(await app.vault.cachedRead(file))) notes.push(file);
	}
	if (!notes.length) {
		new Notice('There is no database yet. Insert one first.');
		return;
	}
	new DatabaseModal(app, notes, (note) =>
		onPick(`[[${app.metadataCache.fileToLinktext(note, sourcePath)}]]`, note)).open();
}

async function createDatabase(app: App, editor: Editor, folder: string): Promise<void> {
	try {
		if (!(app.vault.getAbstractFileByPath(folder) instanceof TFolder)) await app.vault.createFolder(folder);
	} catch {
		new Notice(`Could not create the folder "${folder}".`);
		return;
	}
	const fields = guessFields(rowsFromFolder(app, { folder, exclude: [] }));
	const settings = stringifyYaml(fields.length ? { source: { folder }, fields } : { source: { folder } });
	insertWidget(app, editor, `\`\`\`${DB_BLOCK}\n${settings.trimEnd()}\n\`\`\``);
}

export function insertDatabase(app: App, editor: Editor): void {
	new FolderModal(app, (folder) => void createDatabase(app, editor, folder)).open();
}

export function insertLinkedDatabase(app: App, editor: Editor): void {
	const sourcePath = app.workspace.getActiveFile()?.path ?? '';
	void pickDatabase(app, sourcePath, (link) =>
		insertWidget(app, editor, `\`\`\`${DB_BLOCK}\n${stringifyYaml({ database: link }).trimEnd()}\n\`\`\``));
}
