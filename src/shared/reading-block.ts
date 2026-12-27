import { Text } from '@codemirror/state';
import { MarkdownRenderChild, TFile } from 'obsidian';
import type { App, MarkdownPostProcessorContext } from 'obsidian';
import { findBlocks } from './editor/find-blocks';
import { tableBefore } from './markdown-table';
import { blockOfSection, saveBlock } from './save-block';
import type { BlockHandle, BlockRender } from './svelte-block';

/** What is drawn for a block. It can move to a new element when Obsidian redraws the section. */
interface Drawing {
	host: HTMLElement;
	handle: BlockHandle;
	owner: ReadingBlock;
}

/** Drawings whose new text was just saved. Reading view is about to redraw that section. */
const waiting = new Map<string, Drawing>();

/** A code block in Reading view, which can save its own settings. */
export class ReadingBlock extends MarkdownRenderChild {
	private drawing: Drawing | undefined;
	private saving: Promise<void> = Promise.resolve();

	constructor(
		private app: App,
		private kind: string,
		private source: string,
		el: HTMLElement,
		private ctx: MarkdownPostProcessorContext,
		private render: BlockRender,
	) {
		super(el);
		this.source = source.replace(/\n$/, '');
	}

	onload(): void {
		const kept = waiting.get(this.key);
		if (kept) {
			waiting.delete(this.key);
			kept.owner = this;
			this.drawing = kept;
		} else {
			this.drawing = this.draw();
		}
		this.containerEl.append(this.drawing.host);
		this.registerEvent(this.app.metadataCache.on('changed', (file) => {
			if (file.path === this.ctx.sourcePath) this.drawing?.handle.noteChanged?.();
		}));
	}

	onunload(): void {
		const { drawing } = this;
		if (drawing?.owner !== this || [...waiting.values()].includes(drawing)) return;
		drawing.handle.destroy();
	}

	private get key(): string {
		return [this.ctx.sourcePath, this.kind, this.source].join('\n');
	}

	private draw(): Drawing {
		const host = createDiv();
		const drawing: Drawing = { host, handle: { destroy: () => undefined }, owner: this };
		// Always through the owner, because the drawing can move to a newer block.
		const result = this.render(this.source, host, {
			sourcePath: this.ctx.sourcePath,
			onChange: (next) => drawing.owner.save(next),
			tableAbove: () => drawing.owner.tableAbove(),
		});
		if (result) drawing.handle = typeof result === 'function' ? { destroy: result } : result;
		return drawing;
	}

	private save(next: string): void {
		const { drawing, source } = this;
		if (!drawing || next === source) return;
		const from = blockOfSection(this.containerEl, this.ctx, this.kind)?.block.from ?? 0;

		if (drawing.handle.update) {
			for (const [key, other] of waiting) if (other === drawing) waiting.delete(key);
			this.source = next.replace(/\n+$/, '');
			const { key } = this;
			waiting.set(key, drawing);
			drawing.handle.update(this.source);
			window.setTimeout(() => {
				if (waiting.get(key) !== drawing) return;
				waiting.delete(key);
				if (!drawing.host.isConnected) drawing.handle.destroy();
			}, 3000);
		}
		this.saving = this.saving
			.then(() => saveBlock(this.app, this.ctx.sourcePath, { kind: this.kind, source, from }, next))
			.catch((e) => console.error(e));
	}

	private async tableAbove(): Promise<string | null> {
		const section = this.ctx.getSectionInfo(this.containerEl);
		if (section) return tableBefore(section.text.split('\n').slice(0, section.lineStart).join('\n'));

		// Embeds and exports do not say where the block is.
		const file = this.app.vault.getAbstractFileByPath(this.ctx.sourcePath);
		if (!(file instanceof TFile)) return null;
		const text = (await this.app.vault.cachedRead(file)).replace(/\r\n/g, '\n');
		const block = findBlocks(Text.of(text.split('\n')), new Set([this.kind])).find((b) => b.source === this.source);
		return block ? tableBefore(text.slice(0, block.from)) : null;
	}
}
