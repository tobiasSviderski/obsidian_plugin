import { Text } from '@codemirror/state';
import { Component, Keymap, MarkdownRenderer } from 'obsidian';
import type { MarkdownPostProcessorContext } from 'obsidian';
import { writable } from 'svelte/store';
import { TABLE_BLOCK, findBlocks } from '../../shared/editor/find-blocks';
import { blockOfSection, saveBlock } from '../../shared/save-block';
import { BlockChild, mountSvelte } from '../../shared/svelte-block';
import type { BlockContext, BlockHandle } from '../../shared/svelte-block';
import { Feature } from '../feature';
import { FEATURE_GROUP } from '../slash/items';
import type { SlashItem } from '../slash/items';
import { convertToSimpleTable, insertSimpleTable, plainTableAtCursor } from './commands';
import SimpleTable from './components/SimpleTable.svelte';

const findTables = (text: string) => findBlocks(Text.of(text.split(/\r?\n/)), new Set([TABLE_BLOCK]));

export class TableFeature extends Feature {
	readonly id = 'table';
	readonly name = 'Simple tables';
	readonly description = 'Typed columns and totals inside a single note.';

	/** The settings comments of each note, to notice when only they change. */
	private comments = new Map<string, string>();

	register(): void {
		const { plugin } = this;
		plugin.blockRenderers.set(TABLE_BLOCK, {
			feature: this,
			render: (source, el, ctx) => this.render(source, el, ctx),
		});
		plugin.registerMarkdownPostProcessor((el, ctx) => {
			if (this.enabled) this.renderInReadingView(el, ctx);
		});

		plugin.addCommand({
			id: 'insert-simple-table',
			name: 'Insert simple table',
			editorCheckCallback: (checking, editor) => {
				if (!this.enabled) return false;
				if (!checking) insertSimpleTable(plugin.app, editor);
				return true;
			},
		});
		plugin.addCommand({
			id: 'convert-to-simple-table',
			name: 'Turn this table into a simple table',
			editorCheckCallback: (checking, editor) => {
				const line = this.enabled ? plainTableAtCursor(editor) : null;
				if (line === null) return false;
				if (!checking) convertToSimpleTable(editor, line);
				return true;
			},
		});
	}

	onload(): void {
		// Reading view redraws a table when its text changes, but not when only the
		// comment above it does.
		this.registerEvent(this.app.metadataCache.on('changed', (file, data) => {
			const comments = findTables(data).map((b) => b.source.split('\n')[0]).join('\n');
			if ((this.comments.get(file.path) ?? '') !== comments) this.plugin.rerenderOpenNotes(file.path);
			this.comments.set(file.path, comments);
		}));
	}

	slashItems(): SlashItem[] {
		return [{
			group: FEATURE_GROUP,
			name: 'Simple table',
			description: 'Typed columns inside this note',
			icon: 'table-2',
			keywords: 'table total sum',
			run: ({ app, editor }) => insertSimpleTable(app, editor),
		}];
	}

	private get app() {
		return this.plugin.app;
	}

	private render(source: string, el: HTMLElement, ctx: BlockContext): BlockHandle {
		const text = writable(source);
		const component = new Component();
		component.load();
		const unmount = mountSvelte(el, SimpleTable, {
			...ctx,
			source: text,
			readonly: ctx.readonly ?? false,
			renderMarkdown: (target: HTMLElement, markdown: string) =>
				this.renderMarkdown(target, markdown, ctx.sourcePath, component),
			onOpenLink: (link: string, e: MouseEvent) =>
				void this.app.workspace.openLinkText(link, ctx.sourcePath, Keymap.isModEvent(e)),
		});
		return {
			update: (next) => text.set(next),
			destroy: () => {
				unmount();
				component.unload();
			},
		};
	}

	/** Draws links, bold and so on in a cell. Returns the function that removes them. */
	private renderMarkdown(el: HTMLElement, text: string, sourcePath: string, parent: Component): () => void {
		if (!/[*_`[\]<~=$#!\\&%^:]/.test(text)) {
			el.setText(text);
			return () => el.empty();
		}
		const component = parent.addChild(new Component());
		const target = createDiv();
		let active = true;
		// The escape keeps text like `# 1` from becoming a heading.
		const inline = text.replace(/^(#{1,6}\s|[-+*]\s|>)/, '\\$1');
		void MarkdownRenderer.render(this.app, inline, target, sourcePath, component).then(() => {
			if (!active) return;
			const only = target.children.length === 1 ? target.querySelector(':scope > p') : null;
			el.replaceChildren(...Array.from((only ?? target).childNodes));
		});
		return () => {
			active = false;
			parent.removeChild(component);
			el.empty();
		};
	}

	private renderInReadingView(el: HTMLElement, ctx: MarkdownPostProcessorContext): void {
		const table = el.querySelector(':scope > table');
		// The section starts at the comment, or at the table below it.
		const found = table && blockOfSection(el, ctx, TABLE_BLOCK, 1);
		if (!table || !found) return;

		const box = createDiv();
		table.replaceWith(box);
		if (found.rest) box.insertAdjacentElement('afterend', createEl('p', { text: found.rest }));

		const onChange = (next: string) => void saveBlock(this.app, ctx.sourcePath, found.block, next);
		ctx.addChild(new BlockChild(box, () =>
			this.render(found.block.source, box, { sourcePath: ctx.sourcePath, readonly: true, onChange })));
	}
}
