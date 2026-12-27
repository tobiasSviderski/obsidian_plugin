import { MarkdownView } from 'obsidian';
import type { App, TFile } from 'obsidian';

/** Writes what was typed in open editors of a note, so changing the file does not lose it. */
export async function saveOpenEditors(app: App, file: TFile): Promise<void> {
	for (const leaf of app.workspace.getLeavesOfType('markdown')) {
		if (leaf.view instanceof MarkdownView && leaf.view.file === file) await leaf.view.save();
	}
}

/** Changes properties of a note. `undefined` removes one, `null` leaves it empty. */
export async function updateProperties(app: App, file: TFile, changes: Record<string, unknown>): Promise<void> {
	await saveOpenEditors(app, file);
	await app.fileManager.processFrontMatter(file, (properties: Record<string, unknown>) => {
		for (const [key, value] of Object.entries(changes)) {
			if (value === undefined) delete properties[key];
			else properties[key] = value;
		}
	});
}
