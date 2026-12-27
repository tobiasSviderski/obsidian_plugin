import { Text } from '@codemirror/state';
import { Component, Keymap, MarkdownRenderer } from 'obsidian';
import type DynamicPagesPlugin from '../../main';
import { blockText, findBlocks } from '../../shared/editor/find-blocks';
import type { Block } from '../../shared/editor/find-blocks';
import { tableBefore } from '../../shared/markdown-table';
import type { BlockHandle } from '../../shared/svelte-block';

export interface ContentOptions {
	sourcePath: string;
	readonly: boolean;
	onChange: (text: string) => void;
	/** Edit the column as text. */
	onEdit: () => void;
	/** Move the focus from a table or database back to the column. */
	onLeave: () => void;
	onUndo?: () => void;
	onRedo?: () => void;
}

/** A piece of the column: plain Markdown, or one of our blocks. */
interface Part {
	kind: string | null;
	raw: string;
	from: number;
	block?: Block;
}

interface DrawnPart extends Part {
	el: HTMLElement;
	handle: BlockHandle;
}

const TASK = /^(\s*(?:>\s*)*(?:[-*+]|\d+[.)])\s+\[)(.)(\]\s)/;

/** Ticks or unticks the nth task of a text. Tasks shown inside code blocks do not count. */
export function toggleTask(text: string, index: number): string {
	let count = 0;
	let fence = '';
	return text
		.split('\n')
		.map((line) => {
			const marks = /^\s*(`{3,}|~{3,})/.exec(line)?.[1];
			if (fence) {
				if (marks?.startsWith(fence)) fence = '';
				return line;
			}
			if (marks) fence = marks;
			if (!TASK.test(line) || count++ !== index) return line;
			return line.replace(TASK, (_, before: string, mark: string, after: string) =>
				before + (mark === ' ' ? 'x' : ' ') + after);
		})
		.join('\n');
}

function splitParts(text: string, kinds: Set<string>): Part[] {
	const parts: Part[] = [];
	let pos = 0;
	const addMarkdown = (to: number) => {
		const raw = text.slice(pos, to);
		if (raw.trim()) parts.push({ kind: null, raw, from: pos });
	};
	for (const block of findBlocks(Text.of(text.split('\n')), kinds)) {
		addMarkdown(block.from);
		parts.push({ kind: block.kind, raw: text.slice(block.from, block.to), from: block.from, block });
		pos = block.to;
	}
	addMarkdown(text.length);
	return parts;
}

/** Draws the text of a column. Tables and databases in it work as they do outside columns. */
export class ColumnContent {
	private text = '';
	private parts: DrawnPart[] = [];

	constructor(private plugin: DynamicPagesPlugin, private el: HTMLElement, private options: ContentOptions) {}

	/** Redraws only what changed, so a table being edited keeps its focus. */
	update(text: string): void {
		this.text = text;
		const next = splitParts(text, this.plugin.enabledKinds());
		const old = this.parts;
		this.parts = next.map((part, i) => {
			const before = old[i];
			if (before?.kind === part.kind) {
				if (before.raw === part.raw) return Object.assign(before, part);
				if (before.handle.update) {
					before.handle.update(part.block?.source ?? part.raw);
					return Object.assign(before, part);
				}
			}
			const drawn = this.draw(part);
			if (before) {
				before.handle.destroy();
				before.el.replaceWith(drawn.el);
			} else {
				this.el.append(drawn.el);
			}
			return drawn;
		});
		for (const part of old.slice(next.length)) this.remove(part);
		for (const part of this.parts) part.handle.noteChanged?.();
	}

	destroy(): void {
		for (const part of this.parts) this.remove(part);
		this.parts = [];
	}

	private remove(part: DrawnPart) {
		part.handle.destroy();
		part.el.remove();
	}

	private draw(part: Part): DrawnPart {
		const el = createDiv({ cls: part.kind ? 'dp-solid-block' : 'markdown-rendered' });
		const drawn: DrawnPart = { ...part, el, handle: { destroy: () => undefined } };
		drawn.handle = part.block ? this.drawBlock(drawn, part.block) : this.drawMarkdown(drawn);
		return drawn;
	}

	private replace(part: DrawnPart, raw: string) {
		this.options.onChange(this.text.slice(0, part.from) + raw + this.text.slice(part.from + part.raw.length));
	}

	private drawBlock(part: DrawnPart, block: Block): BlockHandle {
		const { sourcePath, readonly, onLeave, onEdit, onUndo, onRedo } = this.options;
		const result = this.plugin.blockRenderers.get(block.kind)?.render(block.source, part.el, {
			sourcePath,
			readonly,
			onChange: (next) => this.replace(part, blockText(part.block ?? block, next)),
			tableAbove: () => tableBefore(this.text.slice(0, part.from)),
			onLeave,
			onEditSource: onEdit,
			onUndo,
			onRedo,
		});
		if (typeof result === 'function') return { destroy: result };
		return result ?? { destroy: () => undefined };
	}

	private drawMarkdown(part: DrawnPart): BlockHandle {
		const { app } = this.plugin;
		const { sourcePath } = this.options;
		let component = new Component();
		let run = 0;

		const draw = (markdown: string) => {
			const current = ++run;
			const next = new Component();
			next.load();
			const target = createDiv();
			// Draw first and swap after, so the text does not flicker.
			void MarkdownRenderer.render(app, markdown, target, sourcePath, next).then(() => {
				if (current !== run) {
					next.unload();
					return;
				}
				component.unload();
				component = next;
				part.el.replaceChildren(...Array.from(target.childNodes));
			});
		};
		draw(part.raw);

		part.el.addEventListener('click', (e) => {
			const target = e.target as HTMLElement;
			const link = target.closest<HTMLElement>('a.internal-link');
			if (link) {
				e.preventDefault();
				e.stopPropagation();
				void app.workspace.openLinkText(
					link.dataset.href ?? link.getAttribute('href') ?? '', sourcePath, Keymap.isModEvent(e));
			} else if (target.matches('input.task-list-item-checkbox')) {
				const tasks = Array.from(part.el.querySelectorAll<HTMLElement>('input.task-list-item-checkbox'));
				e.stopPropagation();
				this.replace(part, toggleTask(part.raw, tasks.indexOf(target)));
			}
		});

		return {
			update: draw,
			destroy: () => {
				run++;
				component.unload();
			},
		};
	}
}
