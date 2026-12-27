<script lang="ts">
	import { tick, untrack } from 'svelte';
	import { Notice } from 'obsidian';
	import CellContent from '../../../shared/grid/CellContent.svelte';
	import { cellAction, editAction } from '../../../shared/grid/keys';
	import { NAME, isEmpty, toBoolean, toDate, toList, valueOf } from '../../../shared/data/query';
	import type { Row } from '../../../shared/data/rows';
	import { optionsOf } from '../../../shared/data/settings';
	import type { FieldDef } from '../../../shared/data/settings';
	import { editText, isFixed, readValue, toggleItem } from '../cells';
	import { setLabel } from '../edits';
	import { addFieldMenu, fieldMenu, isListField, optionMenu, rowMenu, showBelow } from '../menus';
	import type { Target } from '../menus';
	import { LinkModal } from '../modals';
	import { FILE_DATES, fieldOf, fieldsOfView } from '../schema';
	import CellValue from './CellValue.svelte';

	let { target, rows, onOpen, onOpenLink, onLeave, onEditSource }: {
		target: Target;
		/** The rows to show, filtered and sorted. */
		rows: Row[];
		onOpen: (row: Row, newTab: boolean) => void;
		onOpenLink: (note: string, row: Row, e: MouseEvent) => void;
		onLeave?: (direction: 'up' | 'down') => void;
		onEditSource?: () => void;
	} = $props();

	const PAGE = 200;
	/** The path of the header row. */
	const HEADER = '';

	// Cells are found by path and field, because rows move when they are sorted.
	interface Cell { path: string; key: string }

	const { db } = $derived(target);
	const columns = $derived([fieldOf(target.config.fields, NAME), ...fieldsOfView(target.config, target.view)]
		.filter((f) => f !== undefined));
	const colors = $derived(new Map(columns.filter((f) => f.type === 'select')
		.map((f) => [f.key, new Map(optionsOf(f, target.rows).map((o) => [o.name, o.color]))])));

	let limit = $state(PAGE);
	const shown = $derived(rows.slice(0, limit));

	let root = $state<HTMLElement>();
	let editing = $state<Cell | null>(null);
	let draft = $state('');
	let unchanged = $state('');

	const isEditing = (path: string, key: string) => editing?.path === path && editing.key === key;
	const findRow = (path: string) => rows.find((row) => row.file.path === path);
	const isFocusable = (key: string) => (key === NAME ? 0 : -1);

	// --- Focus ---

	function cellElement({ path, key }: Cell): HTMLElement | undefined {
		return Array.from(root?.querySelectorAll<HTMLElement>('[data-key]') ?? [])
			.find((el) => el.dataset.path === path && el.dataset.key === key);
	}

	const wait = () => new Promise((done) => window.setTimeout(done, 25));

	/** A cell of a renamed row is there a moment later. Without the cell, the focus goes to the header. */
	async function focusCell(cell: Cell) {
		await tick();
		for (let i = 0; i < 20 && !cellElement(cell); i++) await wait();
		const active = root?.ownerDocument.activeElement;
		if (active?.matches('input, textarea') && root?.contains(active)) return; // already typing in another cell
		const el = cellElement(cell);
		if (el) el.focus();
		else cellElement({ path: HEADER, key: NAME })?.focus({ preventScroll: true });
	}

	// Moving a row in the page takes the focus away from it, so give it back.
	// When the row is gone or renamed, the focus goes to the row in its place.
	$effect.pre(() => {
		void shown;
		untrack(() => {
			const found = editing || !root ? null : cellOf(root.ownerDocument.activeElement);
			const index = found?.el.closest('tr')?.rowIndex ?? 0; // the header is row 0
			if (found) void tick().then(() => {
				if (root?.contains(root.ownerDocument.activeElement)) return;
				const path = shown[Math.min(index, shown.length) - 1]?.file.path ?? HEADER;
				(cellElement(found.cell) ?? cellElement({ path, key: found.cell.key }))?.focus();
			});
		});
	});

	/** The cell some steps away. The header is above the first row. */
	function neighbour({ path, key }: Cell, down: number, right: number): Cell | null {
		const paths = [HEADER, ...shown.map((row) => row.file.path)];
		const nextPath = paths[paths.indexOf(path) + down];
		const col = columns.findIndex((f) => f.key === key) + right;
		const next = columns[Math.max(0, Math.min(columns.length - 1, col))];
		return nextPath === undefined || !next ? null : { path: nextPath, key: next.key };
	}

	function moveByTab(cell: Cell, back: boolean) {
		const col = columns.findIndex((f) => f.key === cell.key);
		if (back ? col > 0 : col < columns.length - 1) {
			void focusCell(neighbour(cell, 0, back ? -1 : 1) ?? cell);
			return;
		}
		const edge = columns[back ? columns.length - 1 : 0];
		const next = neighbour(cell, back ? -1 : 1, 0);
		if (next && edge) void focusCell({ path: next.path, key: edge.key });
		else if (back) onLeave?.('up');
		else root?.querySelector<HTMLElement>('.dp-db-add')?.focus();
	}

	// --- Editing ---

	function startEdit(cell: Cell, typed?: string) {
		const field = columns.find((f) => f.key === cell.key);
		if (!field) return;
		if (cell.path === HEADER) {
			unchanged = field.label;
			draft = field.label;
			editing = cell;
			return;
		}
		const row = findRow(cell.path);
		if (!row || FILE_DATES.includes(field.key)) return;
		const value = valueOf(row, field.key);

		if (isFixed(value)) {
			new Notice('This value has nested YAML. Change it in the note.');
		} else if (field.type === 'select') {
			openOptions(cell, field, row);
		} else if (field.type === 'link') {
			openLinks(cell, field, row, typed ?? '');
		} else if (field.type === 'checkbox') {
			void db.setValues([{ row, key: field.key, value: !toBoolean(value) }]);
		} else {
			unchanged = editText(value);
			draft = field.type === 'date' ? unchanged : (typed ?? unchanged);
			editing = cell;
		}
	}

	/** Saves the open cell. Returns where it is now, because a new name changes the path. */
	async function commit(): Promise<Cell | null> {
		const cell = editing;
		if (!cell) return null;
		const text = draft.trim();
		const before = unchanged;
		editing = null;
		if (text === before.trim()) return cell;

		if (cell.path === HEADER) {
			db.change(setLabel(cell.key, text));
			return cell;
		}
		const row = findRow(cell.path);
		const field = columns.find((f) => f.key === cell.key);
		if (!row || !field) return cell;
		if (cell.key === NAME) {
			return { ...cell, path: await db.rename(row, text) };
		}
		await db.setValues([{ row, key: cell.key, value: readValue(text, field.type, row.values[cell.key]) }]);
		return cell;
	}

	function openOptions(cell: Cell, field: FieldDef, row: Row) {
		const el = cellElement(cell);
		if (!el) return;
		const menu = optionMenu(target, field, row);
		menu.onHide(() => void focusCell(cell));
		showBelow(menu, el);
	}

	function openLinks(cell: Cell, field: FieldDef, row: Row, query: string) {
		const value = row.values[field.key];
		const used = target.rows.flatMap((r) => toList(r.values[field.key])).map(String).filter((v) => v.startsWith('[['));
		new LinkModal(db.app, row.file.path, toList(value).map(String), used, query,
			(link) => void db.setValues([{ row, key: field.key, value: toggleItem(value, link, isListField(value, target.rows, field.key)) }]),
			() => void focusCell(cell),
		).open();
	}

	/** Shows a new row and opens its name. */
	export async function showNewRow(path: string) {
		for (let i = 0; i < 40 && !findRow(path); i++) await wait(); // until Obsidian has read the new note
		if (!findRow(path)) {
			new Notice('The row was added, but the filters of this view hide it.');
			return;
		}
		limit = Math.max(limit, rows.findIndex((row) => row.file.path === path) + 1);
		await focusCell({ path, key: NAME });
		startEdit({ path, key: NAME });
	}

	async function addRow() {
		const path = await db.addRow(target.view);
		if (path) await showNewRow(path);
	}

	// --- Mouse ---

	function cellOf(target: EventTarget | null): { el: HTMLElement; cell: Cell } | null {
		const el = (target as HTMLElement | null)?.closest<HTMLElement>('[data-key]');
		return el && root?.contains(el) ? { el, cell: { path: el.dataset.path ?? HEADER, key: el.dataset.key ?? '' } } : null;
	}

	function openHeader(cell: Cell, el: HTMLElement) {
		const field = columns.find((f) => f.key === cell.key);
		if (field) showBelow(fieldMenu(target, field, () => startEdit(cell), onEditSource), el);
	}

	function onClick(e: MouseEvent) {
		const found = cellOf(e.target);
		if (!found || isEditing(found.cell.path, found.cell.key)) return;
		const { cell, el } = found;
		if (cell.path === HEADER) openHeader(cell, el);
		else if (columns.find((f) => f.key === cell.key)?.type !== 'checkbox') startEdit(cell);
	}

	function onContextMenu(e: MouseEvent) {
		const found = cellOf(e.target);
		if (!found || editing) return;
		e.preventDefault();
		e.stopPropagation();
		const row = findRow(found.cell.path);
		if (row) rowMenu(target, row, onOpen).showAtMouseEvent(e);
		else openHeader(found.cell, found.el);
	}

	// --- Keyboard ---

	function onKeydown(e: KeyboardEvent) {
		const found = cellOf(e.target);
		if (found && (editing ? onEditKey(e, found.cell) : onCellKey(e, found.cell, found.el))) {
			e.preventDefault();
			e.stopPropagation();
		}
	}

	function onEditKey(e: KeyboardEvent, cell: Cell): boolean {
		const action = editAction(e);
		if (action === 'cancel') {
			editing = null;
			void focusCell(cell);
		} else if (action === 'done') {
			const next = cell.path === HEADER ? null : neighbour(cell, 1, 0);
			void commit().then((now) => focusCell(next ?? now ?? cell));
		} else if (action) {
			void commit().then((now) => moveByTab(now ?? cell, action === 'back'));
		}
		return action !== null;
	}

	function onCellKey(e: KeyboardEvent, cell: Cell, el: HTMLElement): boolean {
		const row = findRow(cell.path);
		if (row && e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
			onOpen(row, false);
			return true;
		}
		const action = cellAction(e);
		switch (action) {
			case 'up':
			case 'down': {
				const next = neighbour(cell, action === 'up' ? -1 : 1, 0);
				if (next) void focusCell(next);
				else onLeave?.(action);
				return true;
			}
			case 'left':
			case 'right':
				void focusCell(neighbour(cell, 0, action === 'left' ? -1 : 1) ?? cell);
				return true;
			case 'next':
			case 'back':
				moveByTab(cell, action === 'back');
				return true;
			case 'enter':
				if (cell.path === HEADER) openHeader(cell, el);
				else startEdit(cell);
				return true;
			case 'edit':
				if (cell.path !== HEADER || cell.key !== NAME) startEdit(cell);
				return true;
			case 'clear':
				if (row && cell.key !== NAME && !FILE_DATES.includes(cell.key) && !isEmpty(row.values[cell.key])) {
					const value = Array.isArray(row.values[cell.key]) ? [] : null;
					void db.setValues([{ row, key: cell.key, value }]);
				}
				return true;
			case 'type': {
				const isCheckbox = columns.find((f) => f.key === cell.key)?.type === 'checkbox';
				if (row && (!isCheckbox || e.key === ' ')) startEdit(cell, e.key === ' ' ? undefined : e.key);
				return true;
			}
			default:
				return false; // undo is for the whole database
		}
	}
</script>

<div class="dp-db-body" bind:this={root}>
	<div class="dp-db-scroll">
		<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
		<table onclick={onClick} oncontextmenu={onContextMenu} onkeydown={onKeydown}>
			<thead>
				<tr>
					{#each columns as field (field.key)}
						<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
						<th data-path={HEADER} data-key={field.key} data-dp-nav tabindex={isFocusable(field.key)}
							class:is-number={field.type === 'number'}
							aria-sort={target.view.sort?.field !== field.key ? undefined
								: target.view.sort.direction === 'asc' ? 'ascending' : 'descending'}>
							<CellContent open={isEditing(HEADER, field.key)} bind:draft {unchanged} label="Column name" inline
								onDone={() => void commit()}>
								{field.label}{#if target.view.sort?.field === field.key}<span class="dp-db-arrow" aria-hidden="true">
									{target.view.sort.direction === 'asc' ? '↑' : '↓'}</span>{/if}
							</CellContent>
						</th>
					{/each}
					<th class="dp-db-more">
						<button type="button" aria-label="Add field"
							onclick={(e) => showBelow(addFieldMenu(target), e.currentTarget)}>+</button>
					</th>
				</tr>
			</thead>
			<tbody>
				{#each shown as row, r (row.file.path)}
					{@const path = row.file.path}
					<tr>
						{#each columns as field (field.key)}
							{@const value = valueOf(row, field.key)}
							<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
							<td data-path={path} data-key={field.key} data-dp-nav tabindex="-1"
								data-dp-first={r === 0 && field.key === NAME ? '' : undefined}
								data-dp-last={r === shown.length - 1 && field.key === NAME ? '' : undefined}
								class:is-name={field.key === NAME}
								class:is-number={field.type === 'number'}
								class:is-link={field.type === 'link'}
								class:is-date={field.type === 'date'}
								class:is-fixed={FILE_DATES.includes(field.key)}>
								{#if field.type === 'checkbox'}
									<input type="checkbox" tabindex="-1" aria-label={field.label} checked={toBoolean(value)}
										onchange={() => startEdit({ path, key: field.key })} />
								{:else}
									<CellContent open={isEditing(path, field.key)} bind:draft {unchanged} label={field.label}
										isDate={field.type === 'date' && (isEmpty(value) || toDate(value) === value)}
										onDone={() => void commit()}>
										{#if field.key === NAME}
											<a class="internal-link" href={path} tabindex="-1"
												onclick={(e) => { e.preventDefault(); e.stopPropagation(); onOpen(row, e.ctrlKey || e.metaKey); }}
											>{row.name}</a>
										{:else}
											<CellValue {value} type={field.type} colors={colors.get(field.key)}
												onOpenLink={(note, e) => onOpenLink(note, row, e)} />
										{/if}
									</CellContent>
								{/if}
							</td>
						{/each}
						<td class="dp-db-more"></td>
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
	<div class="dp-db-foot">
		<button type="button" class="dp-db-add" onclick={() => void addRow()}
			onkeydown={(e) => { if (e.key === 'ArrowDown' && onLeave) { e.preventDefault(); onLeave('down'); } }}>+ Add row</button>
		{#if rows.length > limit}
			<button type="button" onclick={() => (limit += PAGE)}>Show {Math.min(PAGE, rows.length - limit)} more</button>
		{/if}
	</div>
</div>

<style>
	.dp-db-scroll { overflow-x: auto; }
	table {
		width: 100%;
		margin: 0;
		border-collapse: collapse;
		font-size: inherit;
	}
	.dp-db-body :is(th, td) {
		height: 36px;
		padding: 6px var(--size-4-3);
		border: 0 solid var(--background-modifier-border);
		background: none;
		text-align: left;
		vertical-align: middle;
		word-break: normal;
		overflow-wrap: break-word;
	}
	.dp-db-body td { border-top-width: 1px; cursor: pointer; }
	.dp-db-body td:not(.dp-db-more) { min-width: 5em; max-width: 24em; }
	.dp-db-body th {
		color: var(--text-muted);
		font-size: var(--font-ui-smaller);
		font-weight: var(--font-semibold);
		white-space: nowrap;
		cursor: pointer;
	}
	.dp-db-body th:not(.dp-db-more):hover { background: var(--background-modifier-hover); }
	.dp-db-body tbody tr:hover { background: var(--background-modifier-hover); }
	.dp-db-body td.is-name { min-width: 11em; font-weight: var(--font-medium); }
	.dp-db-body .is-name a { text-decoration: none; }
	.dp-db-body .is-name a:hover { text-decoration: underline; }
	.dp-db-body .is-number { font-variant-numeric: tabular-nums; text-align: right; }
	/* Wide enough for the date picker, so opening one does not move the columns. */
	.dp-db-body td.is-date { min-width: 10.5em; white-space: nowrap; }
	.dp-db-body td.is-link { min-width: 9.5em; }
	.dp-db-body td.is-fixed { color: var(--text-muted); cursor: default; }
	.dp-db-body :is(th, td):is(:focus, :focus-within):not(.dp-db-more) {
		outline: 2px solid var(--interactive-accent);
		outline-offset: -2px;
	}
	.dp-db-arrow { margin-left: 4px; }
	.dp-db-body input[type='checkbox'] { margin: 0; }
	.dp-db-body .dp-db-more { width: 36px; padding: 0 4px; cursor: default; }
	.dp-db-body button {
		height: 26px;
		padding: 0 8px;
		background: transparent;
		box-shadow: none;
		color: var(--text-muted);
		font-size: var(--font-ui-small);
	}
	.dp-db-body button:hover { background: var(--background-modifier-hover); color: var(--text-normal); }
	.dp-db-foot {
		display: flex;
		gap: var(--size-4-2);
		padding: 5px;
		border-top: 1px solid var(--background-modifier-border);
	}
</style>
