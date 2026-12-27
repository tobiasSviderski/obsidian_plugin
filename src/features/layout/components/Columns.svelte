<script lang="ts">
	import { tick } from 'svelte';
	import type { Readable } from 'svelte/store';
	import { columnMenu } from '../column-menu';
	import { formatColumns, insertColumn, makeEqual, parseColumns, resizeColumn, setText } from '../columns';
	import type { PageColumn } from '../columns';

	interface ContentEvents {
		onChange: (text: string) => void;
		onEdit: () => void;
		onLeave: () => void;
	}

	let { source, readonly = false, drawContent, onChange, onLeave, onEditSource, onUndo, onRedo }: {
		source: Readable<string>;
		readonly?: boolean;
		drawContent: (el: HTMLElement, events: ContentEvents) => { update: (text: string) => void; destroy: () => void };
		onChange?: (source: string) => void;
		onLeave?: (direction: 'up' | 'down') => void;
		onEditSource?: () => void;
		onUndo?: () => void;
		onRedo?: () => void;
	} = $props();

	const saved = $derived(parseColumns($source));
	let resizing = $state<PageColumn[] | null>(null);
	const columns = $derived(resizing ?? saved);
	const template = $derived(columns.map((c) => `minmax(0, ${c.width}fr)`).join(' var(--dp-columns-gap) '));

	let root = $state<HTMLElement>();
	let editing = $state<number | null>(null);
	let draft = $state('');
	let caret = 0;
	let height = $state(0); // of the column when it was opened, so the page does not jump

	// --- Saving and focus ---

	function save(next: PageColumn[]) {
		onChange?.(formatColumns(next));
	}

	function saveText(col: number, text: string) {
		if (text !== saved[col]?.text) save(setText(saved, col, text));
	}

	const columnElement = (col: number) => root?.querySelector<HTMLElement>(`:scope > [data-column="${col}"]`);

	async function focusColumn(col: number) {
		await tick();
		columnElement(col)?.focus();
	}

	function apply(next: PageColumn[], col: number) {
		save(next);
		void focusColumn(col);
	}

	// --- Editing as text ---

	function startEdit(col: number, position?: number) {
		const column = saved[col];
		if (readonly || !column) return;
		draft = column.text;
		caret = position ?? draft.length;
		height = columnElement(col)?.clientHeight ?? 0;
		editing = col;
	}

	function stopEdit() {
		if (editing === null) return;
		const col = editing;
		editing = null;
		saveText(col, draft.trimEnd());
	}

	function onInput(col: number, text: string) {
		draft = text;
		// Saved while typing: the editor removes the widget when it scrolls out of view.
		saveText(col, text);
	}

	/** The place in the text that was clicked, as well as it can be told from the drawn text. */
	function clickedPosition(e: MouseEvent, text: string): number | undefined {
		const range = (e.target as HTMLElement).ownerDocument.caretRangeFromPoint?.(e.clientX, e.clientY);
		const node = range?.startContainer;
		if (!range || node?.nodeType !== Node.TEXT_NODE || !node.textContent) return undefined;
		const start = text.indexOf(node.textContent);
		return start === -1 ? undefined : start + range.startOffset;
	}

	function onClick(e: MouseEvent, col: number) {
		if (readonly || editing === col) return;
		const target = e.target as HTMLElement;
		// These have their own use for a click.
		if (target.closest('.dp-column .dp-solid-block, a, button, input, select, summary, audio, video, iframe')) return;
		if (target.closest('.callout.is-collapsible > .callout-title')) return;
		if (target.ownerDocument.getSelection()?.isCollapsed === false) return; // selecting text to copy
		startEdit(col, clickedPosition(e, saved[col]?.text ?? ''));
	}

	function onContextMenu(e: MouseEvent, col: number) {
		if (readonly || editing === col) return;
		if ((e.target as HTMLElement).closest('.dp-column .dp-solid-block, a')) return;
		e.preventDefault();
		e.stopPropagation();
		columnMenu(saved, col, { apply, replace: (text) => onChange?.(text), onEditSource }).showAtMouseEvent(e);
	}

	// --- Keyboard ---

	/** Continues a list, or ends it when its item is empty. Returns false for any other line. */
	function continueList(input: HTMLTextAreaElement): boolean {
		const { selectionStart: at, selectionEnd, value } = input;
		if (at !== selectionEnd) return false;
		const lineStart = value.lastIndexOf('\n', at - 1) + 1;
		const item = /^(\s*)([-*+]|(\d+)([.)]))( \[.\])? /.exec(value.slice(lineStart, at));
		if (!item) return false;

		const [marker, indent = '', bullet = '', number, dot = '', box] = item;
		if (lineStart + marker.length === at && !value.slice(at).split('\n')[0]?.trim()) {
			input.setSelectionRange(lineStart, at);
			insert(input, '');
			return true;
		}
		insert(input, `\n${indent}${number ? Number(number) + 1 + dot : bullet}${box ? ' [ ]' : ''} `);
		return true;
	}

	function insert(input: HTMLTextAreaElement, text: string) {
		// The only way to change the text that keeps the field's own undo.
		// eslint-disable-next-line @typescript-eslint/no-deprecated
		input.ownerDocument.execCommand(text ? 'insertText' : 'delete', false, text);
	}

	function onEditKey(e: KeyboardEvent, col: number) {
		if (e.isComposing) return;
		const mod = e.ctrlKey || e.metaKey;
		const input = e.currentTarget as HTMLTextAreaElement;
		if (e.key === 'Escape' || (e.key === 'Enter' && mod)) {
			stopEdit();
			void focusColumn(col);
		} else if (e.key === 'Tab' && !e.shiftKey && !mod) {
			insert(input, '\t');
		} else if (!(e.key === 'Enter' && !e.shiftKey && continueList(input))) {
			// Keep Obsidian's undo away: the field has its own.
			if (mod && ['z', 'y'].includes(e.key.toLowerCase())) e.stopPropagation();
			return;
		}
		e.preventDefault();
		e.stopPropagation();
	}

	function onColumnKey(e: KeyboardEvent, col: number) {
		if (readonly || e.target !== e.currentTarget || e.altKey) return;
		if (e.ctrlKey || e.metaKey) {
			const key = e.key.toLowerCase();
			if (key !== 'z' && key !== 'y') return;
			if (key === 'y' || e.shiftKey) onRedo?.();
			else onUndo?.();
			void focusColumn(col);
		} else if (e.key === 'ArrowUp') onLeave?.('up');
		else if (e.key === 'ArrowDown') onLeave?.('down');
		else if (e.key === 'ArrowLeft') void focusColumn(Math.max(0, col - 1));
		else if (e.key === 'ArrowRight') void focusColumn(Math.min(columns.length - 1, col + 1));
		else if (e.key === 'Enter') startEdit(col);
		else if (e.key.length === 1) {
			startEdit(col);
			onInput(col, draft + e.key); // typing adds to the end
			caret = draft.length;
		}
		else return;
		e.preventDefault();
		e.stopPropagation();
	}

	// --- Resizing ---

	function startResize(e: PointerEvent, col: number) {
		if (readonly || e.button !== 0 || !root) return;
		e.preventDefault();
		const line = e.currentTarget as HTMLElement;
		const start = e.clientX;
		const before = saved;
		const between = Array.from(root.querySelectorAll<HTMLElement>(':scope > .dp-column'));
		const total = between.reduce((sum, el) => sum + el.offsetWidth, 0);
		line.setPointerCapture(e.pointerId);

		const move = (ev: PointerEvent) => {
			resizing = resizeColumn(before, col, ((ev.clientX - start) / total) * 100);
		};
		const stop = (ev: PointerEvent) => {
			line.removeEventListener('pointermove', move);
			line.removeEventListener('pointerup', stop);
			line.removeEventListener('pointercancel', stop);
			if (resizing && ev.type === 'pointerup') save(resizing);
			resizing = null;
		};
		line.addEventListener('pointermove', move);
		line.addEventListener('pointerup', stop);
		line.addEventListener('pointercancel', stop);
	}

	// --- Element helpers ---

	function content(el: HTMLElement, { text, col }: { text: string; col: number }) {
		const drawn = drawContent(el, {
			onChange: (next) => saveText(col, next),
			onEdit: () => startEdit(col),
			onLeave: () => void focusColumn(col),
		});
		drawn.update(text);
		return {
			update: (next: { text: string }) => drawn.update(next.text),
			destroy: () => drawn.destroy(),
		};
	}

	function focusInput(input: HTMLTextAreaElement) {
		input.focus({ preventScroll: true });
		input.setSelectionRange(caret, caret);
	}
</script>

<div class="dp-columns-box">
	<div class="dp-columns" class:is-readonly={readonly} class:is-resizing={resizing !== null}
		style:grid-template-columns={template} bind:this={root}>
		{#each columns as column, col (col)}
			{#if col > 0}
				<!-- svelte-ignore a11y_no_static_element_interactions -->
				<div class="dp-columns-line" aria-hidden="true"
					onpointerdown={(e) => startResize(e, col - 1)}
					ondblclick={() => !readonly && save(makeEqual(saved))}></div>
			{/if}
			<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
			<div class="dp-column" class:is-editing={editing === col} role="group" aria-label={`Column ${col + 1}`}
				data-column={col} data-dp-nav
				data-dp-first={col === 0 ? '' : undefined} data-dp-last={col === 0 ? '' : undefined}
				tabindex={readonly ? undefined : -1}
				style:min-height={editing === col ? `${height}px` : undefined}
				onclick={(e) => onClick(e, col)}
				oncontextmenu={(e) => onContextMenu(e, col)}
				onkeydown={(e) => onColumnKey(e, col)}>
				{#if editing === col}
					<div class="dp-column-editor">
						<!-- Sets the height. The extra character keeps the last empty line. -->
						<div class="dp-column-size" aria-hidden="true">{draft}&#8203;</div>
						<!-- Up to 1.12, Obsidian takes the focus away on Escape, except from an input or something with contenteditable. -->
						<textarea contenteditable="true" aria-label={`Text of column ${col + 1}`} value={draft}
							oninput={(e) => onInput(col, e.currentTarget.value)}
							onkeydown={(e) => onEditKey(e, col)}
							onblur={stopEdit} use:focusInput></textarea>
					</div>
				{:else}
					<div class="dp-column-content" use:content={{ text: column.text, col }}></div>
					{#if !readonly && !column.text.trim()}<div class="dp-column-empty">Click to write</div>{/if}
				{/if}
			</div>
		{/each}
	</div>
	{#if !readonly}
		<button type="button" class="dp-columns-add" aria-label="Add column"
			onclick={() => apply(insertColumn(saved, saved.length), saved.length)}>+</button>
	{/if}
</div>

<style>
	.dp-columns-box {
		--dp-columns-gap: 25px;
		container-type: inline-size;
		position: relative;
		padding: var(--size-4-2) 0;
		white-space: normal;
	}
	.dp-columns { display: grid; }
	.dp-column {
		min-width: 0;
		min-height: 2em;
		border-radius: var(--radius-s);
	}
	.dp-columns:not(.is-readonly) .dp-column { cursor: text; }
	.dp-column:focus, .dp-column.is-editing {
		outline: 1px solid var(--interactive-accent);
		outline-offset: 5px;
	}
	.dp-column-content :global(> :first-child > :first-child) { margin-top: 0; }
	.dp-column-content :global(> :last-child > :last-child) { margin-bottom: 0; }
	.dp-column-empty { color: var(--text-faint); }
	.dp-column-editor { position: relative; }
	.dp-column-size, .dp-column-editor textarea, .dp-column-editor textarea:is(:hover, :focus) {
		width: 100%;
		margin: 0;
		padding: 0;
		border: none;
		border-radius: 0;
		background: transparent;
		box-shadow: none;
		color: inherit;
		font-family: inherit;
		font-size: inherit;
		line-height: inherit;
		white-space: pre-wrap;
		overflow-wrap: break-word;
		tab-size: 4;
	}
	.dp-column-size { visibility: hidden; }
	.dp-column-editor textarea {
		position: absolute;
		inset: 0;
		height: 100%;
		resize: none;
		overflow: hidden;
	}
	.dp-columns-line {
		position: relative;
		cursor: col-resize;
		touch-action: none;
	}
	.is-readonly .dp-columns-line { cursor: auto; }
	/* A thin line with a handle in the middle, shown on hover. */
	.dp-columns-line::before, .dp-columns-line::after {
		content: '';
		position: absolute;
		top: 0;
		bottom: 0;
		left: calc(50% - 1px);
		width: 2px;
		border-radius: 2px;
		background: var(--background-modifier-border);
		opacity: 0;
		transition: opacity 100ms;
	}
	.dp-columns-line::after {
		top: calc(50% - 12px);
		bottom: auto;
		left: calc(50% - 4px);
		width: 8px;
		height: 24px;
		max-height: 100%;
	}
	.dp-columns:not(.is-readonly):is(:hover, .is-resizing) .dp-columns-line::before { opacity: 1; }
	.dp-columns:not(.is-readonly) .dp-columns-line:hover::before,
	.dp-columns:not(.is-readonly) .dp-columns-line:hover::after {
		opacity: 1;
		background: var(--interactive-accent);
	}
	.dp-columns-add, .dp-columns-add:hover {
		position: absolute;
		top: var(--size-4-2);
		bottom: var(--size-4-2);
		right: -24px;
		width: 18px;
		height: auto;
		min-width: 0;
		padding: 0;
		border: 1px solid var(--background-modifier-border);
		border-radius: var(--radius-s);
		background: var(--background-secondary);
		box-shadow: none;
		color: var(--text-muted);
		cursor: pointer;
		opacity: 0;
		transition: opacity 100ms;
	}
	.dp-columns-box:is(:hover, :focus-within) .dp-columns-add { opacity: 1; }
	.dp-columns-add:hover { color: var(--text-normal); }
	@media (hover: none) {
		.dp-columns:not(.is-readonly) .dp-columns-line::before { opacity: 1; }
	}
	/* Too narrow for columns: one below the other. */
	@container (max-width: 480px) {
		.dp-columns {
			display: flex;
			flex-direction: column;
			gap: var(--size-4-4);
		}
		.dp-columns-line { display: none; }
	}
</style>
