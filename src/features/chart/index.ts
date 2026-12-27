import { stringifyYaml } from 'obsidian';
import type { App, Editor } from 'obsidian';
import { derived, get, writable } from 'svelte/store';
import type { Writable } from 'svelte/store';
import { assign } from '../../shared/data/settings';
import type { FieldDef, Raw } from '../../shared/data/settings';
import { insertWidget } from '../../shared/insert-block';
import { tableBefore } from '../../shared/markdown-table';
import { mountSvelte } from '../../shared/svelte-block';
import type { BlockContext, BlockHandle } from '../../shared/svelte-block';
import { pickDatabase } from '../db/create';
import { findDatabase } from '../db/definition';
import { allFields } from '../db/menus';
import { formatRaw, parseDatabaseLink, parseDbConfig, parseRaw } from '../db/schema';
import { Feature } from '../feature';
import { FEATURE_GROUP } from '../slash/items';
import type { SlashItem } from '../slash/items';
import ChartBlock from './components/ChartBlock.svelte';
import { defaultGroup } from './model';
import { databaseSource, tableSource } from './source';
import { readTable } from './table-source';

const CHART_BLOCK = 'dp-chart';

function read(source: string): { raw: Raw; error: string | null } {
	try {
		return { raw: parseRaw(source), error: null };
	} catch (e) {
		return { raw: {}, error: (e as Error).message };
	}
}

const linkOf = (source: string) => parseDatabaseLink(read(source).raw);

/** Settings that make sense for these fields: a bar for each status, or the first number of a table. */
function firstSettings(fields: FieldDef[], useNumber: boolean): Raw {
	const value = useNumber ? fields.find((f) => f.type === 'number') : undefined;
	const settings: Raw = { type: 'bar', group: defaultGroup(fields) };
	if (value) assign(settings, { value: value.key, summary: 'sum' });
	return settings;
}

function insertChart(app: App, editor: Editor): void {
	const insert = (raw: Raw) =>
		insertWidget(app, editor, `\`\`\`${CHART_BLOCK}\n${stringifyYaml(raw).trimEnd()}\n\`\`\``);
	const { line } = editor.getCursor();
	const above = tableBefore(editor.getRange({ line: 0, ch: 0 }, { line, ch: editor.getLine(line).length }));
	const table = above && readTable(above);
	if (table) {
		insert(firstSettings(table.fields, true));
		return;
	}
	void pickDatabase(app, app.workspace.getActiveFile()?.path ?? '', (link, note) => {
		void app.vault.cachedRead(note).then((data) => {
			const block = findDatabase(data);
			insert({ database: link, ...firstSettings(block ? allFields(parseDbConfig(block.source)) : [], false) });
		});
	});
}

export class ChartFeature extends Feature {
	readonly id = 'chart';
	readonly name = 'Charts';
	readonly description = 'Bar, line and pie charts that read from a database or a table.';

	register(): void {
		const { plugin } = this;
		this.registerBlock(CHART_BLOCK, (source, el, ctx) => this.render(source, el, ctx));
		plugin.addCommand({
			id: 'insert-chart',
			name: 'Insert chart',
			editorCheckCallback: (checking, editor) => {
				if (!this.enabled) return false;
				if (!checking) insertChart(plugin.app, editor);
				return true;
			},
		});
	}

	slashItems(): SlashItem[] {
		return [{
			group: FEATURE_GROUP,
			name: 'Chart',
			description: 'Bar, line or pie from a database or table',
			icon: 'bar-chart-2',
			keywords: 'graph bar line pie',
			run: ({ app, editor }) => insertChart(app, editor),
		}];
	}

	private render(first: string, el: HTMLElement, ctx: BlockContext): BlockHandle {
		let link = linkOf(first);
		const source = writable(first);
		let drawn = this.draw(source, link, el, ctx);
		return {
			update: (next) => {
				source.set(next);
				if (linkOf(next) === link) return;
				link = linkOf(next);
				drawn.destroy();
				drawn = this.draw(source, link, el, ctx);
			},
			noteChanged: () => drawn.noteChanged?.(),
			destroy: () => drawn.destroy(),
		};
	}

	private draw(source: Writable<string>, link: string | null, el: HTMLElement, ctx: BlockContext): BlockHandle {
		const { app } = this.plugin;
		const data = link
			? databaseSource(app, link, ctx.sourcePath)
			: tableSource(() => ctx.tableAbove?.() ?? null);

		const change = (edit: (raw: Raw) => void) => {
			const raw = parseRaw(get(source));
			edit(raw);
			ctx.onChange?.(formatRaw(raw));
		};
		const pickSource = () => void pickDatabase(app, ctx.sourcePath, (database) => change((raw) =>
			// The fields of the old source are not in the new one.
			assign(raw, { database, group: undefined, value: undefined, summary: undefined, filters: undefined })));

		const unmount = mountSvelte(el, ChartBlock, {
			config: derived(source, read),
			source: data,
			isLinked: link !== null,
			onChange: ctx.onChange && change,
			onPickSource: ctx.onChange && pickSource,
			onLeave: ctx.onLeave,
			onEditSource: ctx.onEditSource,
			onUndo: ctx.onUndo,
			onRedo: ctx.onRedo,
		});
		return {
			noteChanged: data.refresh,
			destroy: () => {
				unmount();
				data.destroy();
			},
		};
	}
}
