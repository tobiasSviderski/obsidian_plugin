<script lang="ts">
	import { tick } from 'svelte';
	import CellContent from '../../../shared/grid/CellContent.svelte';
	import { cellAction, editAction } from '../../../shared/grid/keys';
	import type { Readable } from 'svelte/store';
	import { columnMenu, rowMenu } from '../menus';
	import { formatSimpleTable, insertColumn, insertRow, parseSimpleTable, setCell, updateColumn } from '../model';
	import type { Column, SimpleTable } from '../model';
	import { formatDate, formatNumber, isChecked, parseDate, summarize, toggleChecked } from '../../../shared/values';

	let { source, readonly, renderMarkdown, onChange, onOpenLink, onLeave, onEditSource, onUndo, onRedo }: {
		source: Readable<string>;
		/** Reading view: only the checkboxes can be changed. */
		readonly: boolean;
		renderMarkdown: (el: HTMLElement, text: string) => () => void;
		onChange?: (source: string) => void;
		onOpenLink: (link: string, e: MouseEvent) => void;
		onLeave?: (direction: 'up' | 'down') => void;
		onEditSource?: () => void;
		onUndo?: () => void;
		onRedo?: () => void;
	} = $props();

	// Row -1 is the header.
	interface Cell { row: number; col: number }

	const table = $derived(parseSimpleTable($source));
	const hasSummary = $derived(table?.columns.some((c) => c.summary) ?? false);
	const hasTotal = $derived(table?.columns.some((c) => c.summary === 'total') ?? false);
	const labelColumn = $derived(table?.columns.findIndex((c) => !c.summary) ?? -1);

	let root = $state<HTMLElement>();
	let editing = $state<Cell | null>(null);
	let draft = $state('');
	let unchanged = $state(''); // what the draft was before typing

	const isEditing = (row: number, col: number) => editing?.row === row && editing.col === col;

	function textAt({ row, col }: Cell): string {
		return (row === -1 ? table?.columns[col]?.name : table?.rows[row]?.[col]) ?? '';
	}

	function display(column: Column, text: string): string {
		if (column.type === 'number') return formatNumber(text) ?? text;
		if (column.type === 'date') return formatDate(text) ?? text;
		return text;
	}

	// --- Focus and saving ---

	function cellElement(row: number, col: number) {
		return root?.querySelector<HTMLElement>(`[data-row="${row}"][data-col="${col}"]`);
	}

	async function focusCell(row: number, col: number) {
		await tick();
		cellElement(row, col)?.focus();
	}

	function save(next: SimpleTable) {
		onChange?.(formatSimpleTable(next));
	}

	function apply(next: SimpleTable, row: number, col: number) {
		save(next);
		void focusCell(row, col);
	}

	function startEdit(cell: Cell, text = textAt(cell)) {
		if (readonly) return;
		const isDate = cell.row >= 0 && table?.columns[cell.col]?.type === 'date';
		const open = (t: string) => (isDate ? (parseDate(t) ?? t) : t);
		unchanged = open(textAt(cell));
		draft = open(text);
		editing = cell;
	}

	/** Saves the open cell and returns the table with the change in it. */
	function commit(): SimpleTable | null {
		if (!editing || !table) return table;
		const { row, col } = editing;
		const before = textAt(editing);
		const text = draft.trim();
		editing = null;
		if (text === before || (text && text === parseDate(before))) return table;

		const next = row === -1 ? updateColumn(table, col, { name: text }) : setCell(table, row, col, text);
		save(next);
		return next;
	}

	function toggle(row: number, col: number) {
		if (table) save(setCell(table, row, col, toggleChecked(textAt({ row, col }))));
	}

	function addRow() {
		if (table) apply(insertRow(table, table.rows.length), table.rows.length, 0);
	}

	function addColumn() {
		if (table) apply(insertColumn(table, table.columns.length), -1, table.columns.length);
	}

	// --- Menus ---

	function openColumnMenu(col: number) {
		const header = cellElement(-1, col);
		if (!table || readonly || !header) return;
		const { left, bottom } = header.getBoundingClientRect();
		columnMenu(table, col, apply, () => startEdit({ row: -1, col }), onEditSource)
			.showAtPosition({ x: left, y: bottom }, header.ownerDocument);
	}

	function openRowMenu(e: MouseEvent, row: number, col: number) {
		if (!table || readonly || editing) return;
		e.preventDefault();
		e.stopPropagation();
		rowMenu(table, row, col, apply).showAtMouseEvent(e);
	}

	// --- Mouse ---

	function onCellClick(e: MouseEvent, row: number, col: number) {
		const link = (e.target as HTMLElement).closest('a');
		if (link) {
			if (!link.classList.contains('internal-link')) return;
			e.preventDefault();
			e.stopPropagation();
			onOpenLink(link.dataset.href ?? link.getAttribute('href') ?? '', e);
			return;
		}
		if (isEditing(row, col)) return;
		if (row === -1) openColumnMenu(col);
		else if (table?.columns[col]?.type !== 'checkbox') startEdit({ row, col });
	}

	// --- Keyboard ---

	function onKeydown(e: KeyboardEvent) {
		if (!table || readonly) return;
		const cell = (e.target as HTMLElement).closest<HTMLElement>('[data-row]');
		if (!cell) return;
		const row = Number(cell.dataset.row);
		const col = Number(cell.dataset.col);
		if (editing ? onEditKey(e, row, col) : onCellKey(e, table, row, col)) {
			e.preventDefault();
			e.stopPropagation();
		}
	}

	function onEditKey(e: KeyboardEvent, row: number, col: number): boolean {
		switch (editAction(e)) {
			case 'cancel':
				editing = null;
				void focusCell(row, col);
				return true;
			case 'done': {
				const rows = commit()?.rows.length ?? 0;
				void focusCell(row === -1 ? -1 : Math.min(row + 1, rows - 1), col);
				return true;
			}
			case 'next':
				moveByTab(commit(), row, col, false);
				return true;
			case 'back':
				moveByTab(commit(), row, col, true);
				return true;
			default:
				return false;
		}
	}

	/** A key on a selected cell that is not being edited. Returns true when it was used. */
	function onCellKey(e: KeyboardEvent, current: SimpleTable, row: number, col: number): boolean {
		const type = row === -1 ? 'header' : current.columns[col]?.type;

		switch (cellAction(e)) {
			case 'undo':
				onUndo?.();
				void focusCell(row, col);
				return true;
			case 'redo':
				onRedo?.();
				void focusCell(row, col);
				return true;
			case 'up':
				if (row === -1) onLeave?.('up');
				else void focusCell(row - 1, col);
				return true;
			case 'down':
				if (row === current.rows.length - 1) onLeave?.('down');
				else void focusCell(row + 1, col);
				return true;
			case 'left':
				void focusCell(row, Math.max(0, col - 1));
				return true;
			case 'right':
				void focusCell(row, Math.min(current.columns.length - 1, col + 1));
				return true;
			case 'next':
				moveByTab(current, row, col, false);
				return true;
			case 'back':
				moveByTab(current, row, col, true);
				return true;
			case 'enter':
				if (type === 'header') openColumnMenu(col);
				else if (type === 'checkbox') toggle(row, col);
				else startEdit({ row, col });
				return true;
			case 'edit':
				if (type !== 'checkbox') startEdit({ row, col });
				return true;
			case 'clear':
				if (type !== 'header' && textAt({ row, col })) apply(setCell(current, row, col, ''), row, col);
				return true;
			case 'type':
				if (type === 'checkbox') {
					if (e.key === ' ') toggle(row, col);
				} else if (type === 'date') {
					startEdit({ row, col });
				} else if (type !== 'header') {
					startEdit({ row, col }, e.key); // typing replaces the text
				}
				return true;
			default:
				return false;
		}
	}

	/** To the next or previous cell. Tab in the last cell adds a row. */
	function moveByTab(current: SimpleTable | null, row: number, col: number, back: boolean) {
		if (!current) return;
		const width = current.columns.length;
		const index = (row + 1) * width + col + (back ? -1 : 1);
		const nextRow = Math.floor(index / width) - 1;
		if (index < 0) onLeave?.('up');
		else if (nextRow >= current.rows.length) apply(insertRow(current, nextRow), nextRow, 0);
		else void focusCell(nextRow, index % width);
	}

	// --- Element helpers ---

	function markdown(el: HTMLElement, text: string) {
		let clear = renderMarkdown(el, text);
		return {
			update(next: string) {
				clear();
				clear = renderMarkdown(el, next);
			},
			destroy: () => clear(),
		};
	}
</script>

{#snippet content(text: string, open: boolean, label: string, isDate: boolean, inline = false)}
	<CellContent {open} bind:draft {unchanged} {isDate} {label} {inline} onDone={() => commit()}>
		<span use:markdown={text}></span>
	</CellContent>
{/snippet}

{#if table}
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<div class="dp-table" class:is-readonly={readonly} bind:this={root} onkeydown={onKeydown}>
		<div class="dp-table-scroll">
			<table>
				<thead>
					<tr>
						{#each table.columns as column, col (col)}
							<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions, a11y_no_noninteractive_tabindex -->
							<th data-row="-1" data-col={col} data-dp-nav
								tabindex={readonly ? undefined : col === 0 ? 0 : -1}
								style:text-align={column.align}
								onclick={(e) => onCellClick(e, -1, col)}>
								{@render content(column.name, isEditing(-1, col), 'Column name', false, true)}
								{#if !readonly}<span class="dp-table-caret" aria-hidden="true">▾</span>{/if}
							</th>
						{/each}
					</tr>
				</thead>
				<tbody>
					{#each table.rows as cells, row (row)}
						<tr>
							{#each table.columns as column, col (col)}
								{@const text = cells[col] ?? ''}
								<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions, a11y_no_noninteractive_tabindex -->
								<td data-row={row} data-col={col} data-dp-nav
									data-dp-first={col === 0 && row === 0 ? '' : undefined}
									data-dp-last={col === 0 && row === table.rows.length - 1 ? '' : undefined}
									tabindex={readonly ? undefined : -1}
									class:is-number={column.type === 'number'}
									class:is-date={column.type === 'date'}
									style:text-align={column.align}
									onclick={(e) => onCellClick(e, row, col)}
									oncontextmenu={(e) => openRowMenu(e, row, col)}>
									{#if column.type === 'checkbox'}
										<input type="checkbox" tabindex="-1" aria-label={column.name}
											checked={isChecked(text)} onchange={() => toggle(row, col)} />
									{:else}
										{@render content(display(column, text), isEditing(row, col), column.name,
											column.type === 'date' && (!text || parseDate(text) !== null))}
									{/if}
								</td>
							{/each}
						</tr>
					{/each}
				</tbody>
				{#if hasSummary}
					<tfoot>
						<tr>
							{#each table.columns as column, col (col)}
								<td class:is-number={column.type === 'number'} style:text-align={column.align}>
									{#if column.summary === 'average'}<span class="dp-table-label">Average</span>{/if}
									{#if column.summary}
										{summarize(column, table.rows.map((r) => r[col] ?? ''))}
									{:else if hasTotal && col === labelColumn}
										Total
									{/if}
								</td>
							{/each}
						</tr>
					</tfoot>
				{/if}
			</table>
		</div>
		{#if !readonly}
			<button type="button" class="dp-table-button" aria-label="Add column" onclick={addColumn}>+</button>
			<button type="button" class="dp-table-button" aria-label="Add row" onclick={addRow}>+</button>
		{/if}
	</div>
{/if}

<style>
	.dp-table {
		/* The table, with the add buttons along its right and bottom edges. */
		display: grid;
		grid-template-columns: minmax(0, max-content) 22px;
		grid-template-rows: auto 22px;
		gap: 3px;
		padding: var(--size-4-2) 0 0;
		white-space: normal;
	}
	.dp-table.is-readonly { display: block; }
	.dp-table-scroll {
		width: fit-content;
		max-width: 100%;
		overflow-x: auto;
		border: 1px solid var(--background-modifier-border);
		border-radius: var(--radius-m);
	}
	.dp-table table {
		margin: 0;
		border-collapse: collapse;
	}
	.dp-table :is(th, td) {
		min-width: 3em;
		height: 2.2em;
		padding: var(--size-4-1) var(--size-4-3);
		border: 0 solid var(--background-modifier-border);
		text-align: left;
		vertical-align: middle;
		word-break: normal;
		overflow-wrap: break-word;
	}
	.dp-table :is(th, td):not(:last-child) { border-right-width: 1px; }
	.dp-table :is(tbody, tfoot) td { border-top-width: 1px; }
	.dp-table .dp-table-scroll th, .dp-table .dp-table-scroll tfoot td {
		background: var(--background-secondary);
		font-weight: var(--font-semibold);
	}
	.dp-table th {
		color: var(--text-muted);
		white-space: nowrap;
	}
	.dp-table .is-number {
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}
	/* Wide enough for the date picker, so opening one does not move the columns. */
	.dp-table .is-date {
		min-width: 9.5em;
		white-space: nowrap;
	}
	.dp-table:not(.is-readonly) :is(th, tbody td) { cursor: pointer; }
	.dp-table:not(.is-readonly) .dp-table-scroll th:hover { background: var(--background-modifier-hover); }
	.dp-table :is(th, td):is(:focus, :focus-within) {
		outline: 2px solid var(--interactive-accent);
		outline-offset: -2px;
	}
	.dp-table th { position: relative; }
	/* Beside the text, not in the row, so it does not push the text. */
	.dp-table-caret {
		position: absolute;
		right: 2px;
		top: 50%;
		transform: translateY(-50%);
		opacity: 0;
		font-size: 0.8em;
	}
	th:is(:hover, :focus) .dp-table-caret { opacity: 1; }
	.dp-table-label {
		color: var(--text-muted);
		font-weight: var(--font-normal);
	}
	.dp-table input[type='checkbox'] { margin: 0; }
	.dp-table .dp-table-button {
		width: 100%;
		height: 100%;
		min-width: 0;
		padding: 0;
		border: 1px solid var(--background-modifier-border);
		border-radius: var(--radius-s);
		background: var(--background-secondary);
		box-shadow: none;
		color: var(--text-muted);
		font-size: var(--font-ui-medium);
		line-height: 1;
		cursor: pointer;
		opacity: 0;
		transition: opacity 100ms;
	}
	.dp-table:is(:hover, :focus-within) .dp-table-button { opacity: 1; }
	.dp-table .dp-table-button:hover {
		background: var(--background-modifier-hover);
		color: var(--text-normal);
	}
	/* Touch screens cannot hover. */
	@media (hover: none) {
		.dp-table .dp-table-button { opacity: 1; }
	}
</style>
