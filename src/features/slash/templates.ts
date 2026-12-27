import { MarkdownView, Notice, TFile, getFrontMatterInfo, moment, normalizePath, parseYaml } from 'obsidian';
import type { App } from 'obsidian';
import type { SlashContext, SlashItem } from './items';

/** Properties of a template that are for this menu, not for the note. */
const MENU_PROPERTIES = new Set(['description', 'inline']);

interface CoreOptions {
	folder?: string;
	dateFormat?: string;
	timeFormat?: string;
}

/** The settings of Obsidian's own Templates plugin. */
async function readCoreOptions(app: App): Promise<CoreOptions> {
	const path = normalizePath(`${app.vault.configDir}/templates.json`);
	try {
		if (!(await app.vault.adapter.exists(path))) return {};
		return JSON.parse(await app.vault.adapter.read(path)) as CoreOptions;
	} catch {
		return {}; // unreadable settings are the same as none
	}
}

/** The templates of the folder in our settings, or else of the one in Obsidian's Templates plugin. */
export async function templateItems(app: App, ownFolder: string): Promise<SlashItem[]> {
	const options = await readCoreOptions(app);
	const folder = ownFolder.trim() || options.folder?.trim();
	if (!folder) return [];
	const prefix = `${normalizePath(folder)}/`;
	return app.vault
		.getMarkdownFiles()
		.filter((file) => file.path.startsWith(prefix))
		.sort((a, b) => a.path.localeCompare(b.path))
		.map((file) => {
			const description: unknown = app.metadataCache.getFileCache(file)?.frontmatter?.description;
			return {
				group: 'Templates',
				name: file.basename,
				description: typeof description === 'string' ? description : undefined,
				icon: 'file-text',
				keywords: 'template',
				run: (context) => insertTemplate(context, file, options),
			};
		});
}

function fillIn(text: string, title: string, options: CoreOptions): string {
	const now = moment();
	return text
		.replace(/{{\s*title\s*}}/gi, () => title)
		.replace(/{{\s*date\s*(?::([^}]+))?}}/gi, (_, format?: string) =>
			now.format(format?.trim() || options.dateFormat || 'YYYY-MM-DD'))
		.replace(/{{\s*time\s*(?::([^}]+))?}}/gi, (_, format?: string) =>
			now.format(format?.trim() || options.timeFormat || 'HH:mm'));
}

async function insertTemplate({ app, editor, file }: SlashContext, template: TFile, options: CoreOptions) {
	const cursor = editor.getCursor();
	const line = editor.getLine(cursor.line);
	const content = fillIn(await app.vault.cachedRead(template), file.basename, options);
	// Reading takes a moment. Do not write in a place that changed.
	if (editor.getLine(cursor.line) !== line) {
		new Notice('The note changed. Insert the template again.');
		return;
	}

	const info = getFrontMatterInfo(content);
	const properties = ((info.exists && parseYaml(info.frontmatter)) || {}) as Record<string, unknown>;
	const inline = properties.inline === true;
	let body = content.slice(info.exists ? info.contentStart : 0).replace(/^\s*\n|\n\s*$/g, '');
	// Text cannot start in the middle of a line, unless the template is meant for that.
	if (!inline && line.slice(0, cursor.ch).trim()) body = `\n\n${body}`;

	const mark = /{{\s*cursor\s*}}/i.exec(body);
	const text = body.replace(/{{\s*cursor\s*}}/gi, '');
	const start = editor.posToOffset(cursor);
	editor.replaceRange(text, cursor);
	editor.setCursor(editor.offsetToPos(start + (mark ? mark.index : text.length)));

	await addProperties(app, file, properties);
}

/** Adds the template's properties to the note. What the note already has stays. */
async function addProperties(app: App, file: TFile, properties: Record<string, unknown>): Promise<void> {
	const added = Object.entries(properties).filter(([key]) => !MENU_PROPERTIES.has(key));
	if (!added.length) return;
	const view = app.workspace.getActiveViewOfType(MarkdownView);
	if (view?.file === file) await view.save();
	await app.fileManager.processFrontMatter(file, (current: Record<string, unknown>) => {
		for (const [key, value] of added) current[key] ??= value;
	});
}
