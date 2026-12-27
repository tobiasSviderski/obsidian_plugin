import { Prec, RangeSetBuilder, StateEffect, StateField } from '@codemirror/state';
import type { EditorState, Extension } from '@codemirror/state';
import { Decoration, EditorView, WidgetType } from '@codemirror/view';
import type { DecorationSet } from '@codemirror/view';
import { editorInfoField, editorLivePreviewField } from 'obsidian';
import type DynamicPagesPlugin from '../../main';
import { tableBefore } from '../markdown-table';
import type { BlockHandle } from '../svelte-block';
import { blockText, findBlocks } from './find-blocks';
import type { Block } from './find-blocks';

interface Solid {
	blocks: Block[];
	decorations: DecorationSet;
	/** Start of the block shown as raw text after "Edit source". */
	open: number | null;
}

interface Mounted extends BlockHandle {
	kind: string;
	sourcePath: string;
}

const mounted = new WeakMap<HTMLElement, Mounted>();

const openSource = StateEffect.define<number>();

/** Text right under a table or callout would become part of it, so leave a blank line. */
const gapBelow = (block: Block) => (block.fence ? '\n' : '\n\n');

export function solidBlocks(plugin: DynamicPagesPlugin): Extension {
	class BlockWidget extends WidgetType {
		constructor(private block: Block, private sourcePath: string) {
			super();
		}

		// Same text = same widget, so typing elsewhere doesn't rebuild the table.
		eq(other: BlockWidget) {
			return (
				other.block.kind === this.block.kind &&
				other.block.source === this.block.source &&
				other.sourcePath === this.sourcePath
			);
		}

		toDOM(view: EditorView): HTMLElement {
			const el = view.dom.ownerDocument.createElement('div');
			el.addClass('dp-solid-block');
			const { kind, source } = this.block;
			const editor = () => view.state.field(editorInfoField, false)?.editor;
			const result = plugin.blockRenderers.get(kind)?.render(source, el, {
				sourcePath: this.sourcePath,
				onLeave: (direction) => leave(view, el, direction),
				onChange: (next) => replaceSource(view, el, next),
				onEditSource: () => showSource(view, el),
				onUndo: () => editor()?.undo(),
				onRedo: () => editor()?.redo(),
				tableAbove: () => {
					// While the widget is being made, it is not in the page yet.
					const from = blockOf(view, el)?.from ?? this.block.from;
					return tableBefore(view.state.doc.sliceString(0, from));
				},
			});
			const handle = typeof result === 'function' ? { destroy: result } : result;
			if (handle) mounted.set(el, { ...handle, kind, sourcePath: this.sourcePath });
			return el;
		}

		// Keeps the element when only the text changed, so the focus is not lost.
		updateDOM(dom: HTMLElement) {
			const current = mounted.get(dom);
			if (!current?.update) return false;
			if (current.kind !== this.block.kind || current.sourcePath !== this.sourcePath) return false;
			current.update(this.block.source);
			return true;
		}

		destroy(dom: HTMLElement) {
			mounted.get(dom)?.destroy();
			mounted.delete(dom);
		}

		// Clicks and keys inside the widget belong to the widget, not the editor.
		ignoreEvent() {
			return true;
		}
	}

	function build(state: EditorState, open: number | null = null): Solid {
		if (!state.field(editorLivePreviewField, false)) {
			return { blocks: [], decorations: Decoration.none, open: null };
		}
		const sourcePath = state.field(editorInfoField, false)?.file?.path ?? '';
		const found = findBlocks(state.doc, plugin.enabledKinds());

		// A block opened with "Edit source" stays raw until the cursor leaves it.
		const { head } = state.selection.main;
		const has = (b: Block, pos: number) => b.from <= pos && pos <= b.to;
		const raw = open === null ? undefined : found.find((b) => has(b, open) && has(b, head));
		const blocks = found.filter((b) => b !== raw);
		const builder = new RangeSetBuilder<Decoration>();
		for (const block of blocks) {
			builder.add(block.from, block.to, Decoration.replace({
				widget: new BlockWidget(block, sourcePath),
				block: true,
			}));
		}
		return { blocks, decorations: builder.finish(), open: raw?.from ?? null };
	}

	const field = StateField.define<Solid>({
		create: (state) => build(state),
		update(value, tr) {
			const modeChanged =
				tr.state.field(editorLivePreviewField, false) !== tr.startState.field(editorLivePreviewField, false);
			let open = value.open === null ? null : tr.changes.mapPos(value.open);
			for (const effect of tr.effects) if (effect.is(openSource)) open = effect.value;
			const sourceChanged = open !== null && (open !== value.open || tr.selection !== undefined);
			return tr.docChanged || modeChanged || sourceChanged ? build(tr.state, open) : value;
		},
		provide: (f) => [
			EditorView.decorations.from(f, (value) => value.decorations),
			EditorView.atomicRanges.of((view) => view.state.field(f).decorations),
		],
	});

	function blockOf(view: EditorView, el: HTMLElement): Block | undefined {
		if (!view.contentDOM.contains(el)) return undefined;
		const from = view.posAtDOM(el);
		return view.state.field(field).blocks.find((b) => b.from === from);
	}

	/** Writes an edit made in the widget to the note. */
	function replaceSource(view: EditorView, el: HTMLElement, next: string) {
		const block = blockOf(view, el);
		if (!block || block.source === next) return;
		view.dispatch({ changes: { from: block.from, to: block.to, insert: blockText(block, next) }, userEvent: 'input' });
	}

	function showSource(view: EditorView, el: HTMLElement) {
		const block = blockOf(view, el);
		if (!block) return;
		view.focus();
		view.dispatch({ selection: { anchor: block.from }, effects: openSource.of(block.from) });
	}

	/** From the widget back to the text above or below it. */
	function leave(view: EditorView, el: HTMLElement, direction: 'up' | 'down') {
		const block = blockOf(view, el);
		if (!block) return;
		const { doc } = view.state;
		if (direction === 'down' && block.to === doc.length) {
			// The note ends here: make a line to type on.
			const insert = gapBelow(block);
			view.focus();
			view.dispatch({
				changes: { from: block.to, insert },
				selection: { anchor: block.to + insert.length },
				scrollIntoView: true,
			});
			return;
		}
		const anchor = direction === 'up' ? Math.max(0, block.from - 1) : Math.min(doc.length, block.to + 1);
		view.focus();
		view.dispatch({ selection: { anchor }, scrollIntoView: true });
	}

	/** From the text into the widget, when an arrow key would cross it. */
	function enter(view: EditorView, direction: 'up' | 'down'): boolean {
		const { state } = view;
		const selection = state.selection.main;
		if (!selection.empty) return false;

		const line = state.doc.lineAt(selection.head);
		const moved = view.moveVertically(selection, direction === 'down');
		if (state.doc.lineAt(moved.head).number === line.number) return false; // still on a wrapped line

		const block = state.field(field).blocks.find((b) =>
			direction === 'down' ? b.from === line.to + 1 : b.to === line.from - 1,
		);
		if (!block) return false;

		const widget = Array.from(view.contentDOM.querySelectorAll<HTMLElement>('.dp-solid-block'))
			.find((el) => view.posAtDOM(el) === block.from);
		// A widget can mark where to start. Otherwise it is its first or last item.
		const start = widget?.querySelector<HTMLElement>(direction === 'down' ? '[data-dp-first]' : '[data-dp-last]');
		const items = Array.from(widget?.querySelectorAll<HTMLElement>('[data-dp-nav]') ?? []);
		const target = start ?? (direction === 'down' ? items[0] : items[items.length - 1]);
		if (!target) return false;

		target.focus();
		return true;
	}

	/** With the cursor right at the edge of a block, adds a line so new text does not go into the block. */
	function makeRoom(view: EditorView) {
		const { empty, head } = view.state.selection.main;
		const block = empty ? view.state.field(field).blocks.find((b) => b.from === head || b.to === head) : undefined;
		if (!block) return;
		const after = block.to === head;
		const insert = after ? gapBelow(block) : '\n';
		view.dispatch({ changes: { from: head, insert }, selection: { anchor: after ? head + insert.length : head } });
	}

	/** Tells the widgets that text elsewhere in the note changed. */
	function tellWidgets(view: EditorView) {
		for (const el of Array.from(view.contentDOM.querySelectorAll<HTMLElement>('.dp-solid-block'))) {
			mounted.get(el)?.noteChanged?.();
		}
	}

	return [
		EditorView.updateListener.of((update) => {
			if (update.docChanged) tellWidgets(update.view);
		}),
		// Before Obsidian's own widgets for the same text, such as callouts.
		Prec.highest(field),
		EditorView.domEventHandlers({
			keydown(e, view) {
				const shortcut = (e.ctrlKey || e.metaKey || e.altKey) && !e.getModifierState('AltGraph');
				if (e.key.length === 1 && !shortcut) makeRoom(view);
			},
			paste: (_, view) => makeRoom(view),
		}),
		// Not a keymap: Obsidian's own arrow keys run before those and would jump over the block.
		Prec.highest(EditorView.domEventHandlers({
			keydown(e, view) {
				if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return false;
				if (e.shiftKey || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return false;
				return enter(view, e.key === 'ArrowDown' ? 'down' : 'up');
			},
		})),
	];
}
