import { Keymap } from 'obsidian';
import { get, writable } from 'svelte/store';
import type { Row } from '../../shared/data/rows';
import { text } from '../../shared/data/settings';
import { mountSvelte } from '../../shared/svelte-block';
import type { BlockContext, BlockHandle } from '../../shared/svelte-block';
import { Feature } from '../feature';
import { FEATURE_GROUP } from '../slash/items';
import type { SlashItem } from '../slash/items';
import DbBlock from './components/DbBlock.svelte';
import { insertDatabase, insertLinkedDatabase } from './create';
import { Database } from './database';
import { DB_BLOCK, linkedDefinition } from './definition';
import type { Definition } from './definition';
import { History } from './history';
import { formatRaw, parseDatabaseLink, parseRaw } from './schema';

function linkOf(source: string): string | null {
	try {
		return parseDatabaseLink(parseRaw(source));
	} catch {
		return null; // the block shows what is wrong with its YAML
	}
}

function viewOf(source: string): string | undefined {
	try {
		return text(parseRaw(source).view);
	} catch {
		return undefined;
	}
}

export class DbFeature extends Feature {
	readonly id = 'db';
	readonly name = 'Databases';
	readonly description = 'Rows as notes, with table and board views, sorting and filters.';

	/** What was done in each database, until Obsidian closes. */
	private histories = new Map<string, History>();
	/** The open tab of each block, for when it is drawn again. */
	private tabs = new Map<string, string>();

	register(): void {
		const { plugin } = this;
		this.registerBlock(DB_BLOCK, (source, el, ctx) => this.render(source, el, ctx));

		plugin.addCommand({
			id: 'insert-database',
			name: 'Insert database',
			editorCheckCallback: (checking, editor) => {
				if (!this.enabled) return false;
				if (!checking) insertDatabase(plugin.app, editor);
				return true;
			},
		});
		plugin.addCommand({
			id: 'insert-linked-database',
			name: 'Insert database from another note',
			editorCheckCallback: (checking, editor) => {
				if (!this.enabled) return false;
				if (!checking) insertLinkedDatabase(plugin.app, editor);
				return true;
			},
		});
	}

	slashItems(): SlashItem[] {
		return [
			{
				group: FEATURE_GROUP,
				name: 'Database',
				description: 'Rows are notes in a folder',
				icon: 'database',
				keywords: 'db table board',
				run: ({ app, editor }) => insertDatabase(app, editor),
			},
			{
				group: FEATURE_GROUP,
				name: 'Existing database',
				description: 'Shows a database from another note',
				icon: 'database-zap',
				keywords: 'db view linked',
				run: ({ app, editor }) => insertLinkedDatabase(app, editor),
			},
		];
	}

	private historyOf(key: string): History {
		const history = this.histories.get(key) ?? new History();
		this.histories.set(key, history);
		return history;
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
				drawn();
				drawn = this.draw(source, link, el, ctx);
			},
			destroy: () => drawn(),
		};
	}

	private draw(
		source: ReturnType<typeof writable<string>>,
		link: string | null,
		el: HTMLElement,
		ctx: BlockContext,
	): () => void {
		const { app, settings } = this.plugin;
		const missing = writable(false);
		const startView = writable<string | undefined>(viewOf(get(source)));
		const stopView = source.subscribe((next) => startView.set(viewOf(next)));
		const definition: Definition = link
			? linkedDefinition(app, link, ctx.sourcePath, (isMissing) => missing.set(isMissing))
			: { source, path: () => ctx.sourcePath, save: (next) => ctx.onChange?.(next), destroy: () => undefined };
		const db = new Database(app, definition, (key) => this.historyOf(key));

		const setStart = (view: string) => {
			const raw = parseRaw(get(source));
			raw.view = view;
			ctx.onChange?.(formatRaw(raw));
		};
		const tab = [ctx.sourcePath, link ?? get(db.settings).config?.folder].join('\n');
		const unmount = mountSvelte(el, DbBlock, {
			db,
			link,
			missing,
			startView,
			shown: this.tabs.get(tab),
			charts: settings.features.chart,
			onShow: (view: string) => this.tabs.set(tab, view),
			onStart: setStart,
			onOpen: (row: Row, newTab: boolean) => void app.workspace.getLeaf(newTab ? 'tab' : false).openFile(row.file),
			onOpenLink: (note: string, row: Row, e: MouseEvent) =>
				void app.workspace.openLinkText(note, row.file.path, Keymap.isModEvent(e)),
			onLeave: ctx.onLeave,
			onEditSource: ctx.onEditSource,
		});
		return () => {
			unmount();
			stopView();
			db.destroy();
		};
	}
}
