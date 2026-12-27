import { MarkdownView, TFile } from 'obsidian';
import type { MarkdownPostProcessorContext } from 'obsidian';
import { writable } from 'svelte/store';
import { COLUMNS_BLOCK } from '../../shared/editor/find-blocks';
import { insertWidget } from '../../shared/insert-block';
import { blockOfSection, saveBlock } from '../../shared/save-block';
import { BlockChild, mountSvelte } from '../../shared/svelte-block';
import type { BlockContext, BlockHandle } from '../../shared/svelte-block';
import type DynamicPagesPlugin from '../../main';
import { Feature } from '../feature';
import { FEATURE_GROUP } from '../slash/items';
import type { SlashItem } from '../slash/items';
import { ColumnContent } from './column-content';
import type { ContentOptions } from './column-content';
import { emptyColumns } from './columns';
import Columns from './components/Columns.svelte';
import { Covers } from './covers';

export class LayoutFeature extends Feature {
	readonly id = 'layout';
	readonly name = 'Layouts and covers';
	readonly description = 'Columns, cover images and page icons.';

	private covers: Covers;

	constructor(plugin: DynamicPagesPlugin) {
		super(plugin);
		this.covers = new Covers(plugin.app);
	}

	register(): void {
		const { plugin } = this;
		plugin.blockRenderers.set(COLUMNS_BLOCK, {
			feature: this,
			render: (source, el, ctx) => this.renderColumns(source, el, ctx),
		});
		plugin.registerMarkdownPostProcessor((el, ctx) => {
			if (!this.enabled) return;
			this.renderInReadingView(el, ctx);
			this.covers.refreshSoon();
		});

		for (const count of [2, 3, 4]) {
			plugin.addCommand({
				id: `insert-${count}-columns`,
				name: `Insert ${count} columns`,
				editorCheckCallback: (checking, editor) => {
					if (!this.enabled) return false;
					if (!checking) insertWidget(plugin.app, editor, emptyColumns(count));
					return true;
				},
			});
		}

		this.addNoteCommand('set-cover', 'Set cover image', () => true, (file) => this.covers.pickCover(file));
		this.addNoteCommand('remove-cover', 'Remove cover image',
			(file) => this.covers.has(file, 'cover'), (file) => this.covers.removeCover(file));
		this.addNoteCommand('set-icon', 'Set page icon', () => true, (file) => this.covers.pickIcon(file));
		this.addNoteCommand('remove-icon', 'Remove page icon',
			(file) => this.covers.has(file, 'icon'), (file) => this.covers.removeIcon(file));
	}

	onload(): void {
		this.addChild(this.covers);
		// Lets styles.css draw columns where the plugin does not, such as in embeds and PDF export.
		activeDocument.body.addClass('dp-layout-on');

		this.registerEvent(this.plugin.app.workspace.on('file-menu', (menu, file, source) => {
			if (source !== 'more-options' || !(file instanceof TFile) || file.extension !== 'md') return;
			const add = (title: string, icon: string, run: () => void) =>
				menu.addItem((item) => item.setSection('dynamic-pages').setTitle(title).setIcon(icon).onClick(run));
			const cover = this.covers.has(file, 'cover');
			const icon = this.covers.has(file, 'icon');
			add(cover ? 'Change cover' : 'Add cover', 'image', () => this.covers.pickCover(file));
			if (cover) add('Remove cover', 'image-off', () => this.covers.removeCover(file));
			add(icon ? 'Change page icon' : 'Add page icon', 'smile', () => this.covers.pickIcon(file));
			if (icon) add('Remove page icon', 'x', () => this.covers.removeIcon(file));
		}));
	}

	onunload(): void {
		activeDocument.body.removeClass('dp-layout-on');
		this.removeChild(this.covers);
	}

	slashItems(): SlashItem[] {
		const columns = ([[2, 'Two'], [3, 'Three']] as const).map(([count, word]): SlashItem => ({
			group: FEATURE_GROUP,
			name: `${word} columns`,
			description: 'Side by side, stacked when narrow',
			icon: `columns-${count}`,
			keywords: `${count} layout`,
			run: ({ app, editor }) => insertWidget(app, editor, emptyColumns(count)),
		}));
		return [
			...columns,
			{
				group: FEATURE_GROUP,
				name: 'Cover image',
				description: 'Banner across the top of the page',
				icon: 'image',
				keywords: 'banner header picture',
				run: ({ file }) => this.covers.pickCover(file),
			},
			{
				group: FEATURE_GROUP,
				name: 'Page icon',
				description: 'Icon or emoji above the title',
				icon: 'smile',
				keywords: 'emoji',
				run: ({ file }) => this.covers.pickIcon(file),
			},
		];
	}

	private addNoteCommand(id: string, name: string, when: (file: TFile) => boolean, run: (file: TFile) => void) {
		this.plugin.addCommand({
			id,
			name,
			checkCallback: (checking) => {
				const file = this.plugin.app.workspace.getActiveViewOfType(MarkdownView)?.file;
				if (!this.enabled || !file || !when(file)) return false;
				if (!checking) run(file);
				return true;
			},
		});
	}

	private renderColumns(source: string, el: HTMLElement, ctx: BlockContext): BlockHandle {
		const text = writable(source);
		const { sourcePath, readonly = false, onUndo, onRedo } = ctx;
		const drawContent = (target: HTMLElement, events: Pick<ContentOptions, 'onChange' | 'onEdit' | 'onLeave'>) =>
			new ColumnContent(this.plugin, target, { ...events, sourcePath, readonly, onUndo, onRedo });
		const destroy = mountSvelte(el, Columns, { ...ctx, source: text, drawContent });
		return { destroy, update: (next) => text.set(next) };
	}

	private renderInReadingView(el: HTMLElement, ctx: MarkdownPostProcessorContext): void {
		const callout = el.querySelector(':scope > .callout[data-callout="columns"]');
		const found = callout && blockOfSection(el, ctx, COLUMNS_BLOCK);
		if (!callout || !found) return;

		const box = createDiv();
		callout.replaceWith(box);
		if (found.rest) box.insertAdjacentElement('afterend', createEl('p', { text: found.rest }));

		const onChange = (next: string) => void saveBlock(this.plugin.app, ctx.sourcePath, found.block, next);
		ctx.addChild(new BlockChild(box, () =>
			this.renderColumns(found.block.source, box, { sourcePath: ctx.sourcePath, readonly: true, onChange })));
	}
}
