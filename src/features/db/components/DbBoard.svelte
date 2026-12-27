<script lang="ts">
	import { cssColor } from '../../../shared/colors';
	import { groupRows, isEmpty, toText, valueOf } from '../../../shared/data/query';
	import type { Group } from '../../../shared/data/query';
	import type { Row } from '../../../shared/data/rows';
	import { optionsOf } from '../../../shared/data/settings';
	import { rowMenu } from '../menus';
	import type { Target } from '../menus';
	import { fieldsOfView } from '../schema';
	import CellValue from './CellValue.svelte';

	let { target, rows, onOpen, onOpenLink, onLeave, onNew }: {
		target: Target;
		rows: Row[];
		onOpen: (row: Row, newTab: boolean) => void;
		onOpenLink: (note: string, row: Row, e: MouseEvent) => void;
		onLeave?: (direction: 'up' | 'down') => void;
		/** Asks for a name and adds a row with these values. */
		onNew: (values: Record<string, unknown>) => void;
	} = $props();

	const PAGE = 50;

	const fields = $derived(target.config.fields);
	const field = $derived(fields.find((f) => f.key === target.view.group) ?? fields.find((f) => f.type === 'select'));
	const options = $derived(field ? optionsOf(field, target.rows) : []);
	const shownFields = $derived(fieldsOfView(target.config, target.view).filter((f) => f.key !== field?.key));
	const colors = $derived(new Map(fields.filter((f) => f.type === 'select')
		.map((f) => [f.key, new Map(optionsOf(f, target.rows).map((o) => [o.name, o.color]))])));

	/** Every option has a lane, also when it is empty. */
	const lanes = $derived.by((): Group<Row>[] => {
		if (!field) return [];
		const groups = groupRows(rows, field.key, field.type, { order: options.map((o) => o.name) });
		if (field.type !== 'select') return groups;
		const byKey = new Map(groups.map((g) => [g.key, g]));
		const all = options.map((o) => byKey.get(o.name) ?? { key: o.name, value: o.name, rows: [] });
		const none = byKey.get('');
		return none ? [...all, none] : all;
	});

	let root = $state<HTMLElement>();
	let limits = $state<Record<string, number>>({});
	let dragged = $state<{ row: Row; from: Group<Row> } | null>(null);
	let over = $state<string | null>(null);

	const limitOf = (lane: string) => limits[lane] ?? PAGE;

	/** The value of a card in another lane. In a list, only the item of the old lane changes. */
	function movedValue(row: Row, from: Group<Row>, to: Group<Row>): unknown {
		const value = field ? row.values[field.key] : null;
		if (!Array.isArray(value)) return to.key ? to.value : null;
		const others = value.filter((v) => toText(v) !== from.key && toText(v) !== to.key);
		return to.key ? [...others, to.value] : others;
	}

	function drop(e: DragEvent, lane: Group<Row>) {
		e.preventDefault();
		e.stopPropagation();
		const card = dragged;
		dragged = null;
		over = null;
		if (!card || !field || card.from.key === lane.key) return;
		void target.db.setValues([{ row: card.row, key: field.key, value: movedValue(card.row, card.from, lane) }]);
	}

	function dragOver(e: DragEvent, lane: Group<Row>) {
		if (!dragged) return;
		e.preventDefault();
		e.stopPropagation();
		over = lane.key;
	}

	function startDrag(e: DragEvent, row: Row, from: Group<Row>) {
		e.stopPropagation();
		dragged = { row, from };
		if (e.dataTransfer) {
			e.dataTransfer.effectAllowed = 'move';
			e.dataTransfer.setData('text/plain', `[[${row.name}]]`);
		}
	}

	function onCardKey(e: KeyboardEvent, row: Row, l: number, c: number) {
		if (e.target !== e.currentTarget || e.ctrlKey || e.metaKey || e.altKey) return;
		const focus = (lane: number, card: number) => {
			const cards = root?.querySelectorAll<HTMLElement>(`[data-lane="${lane}"]`);
			const next = cards?.[Math.min(card, cards.length - 1)];
			next?.focus();
			return !!next;
		};
		if (e.key === 'Enter') onOpen(row, false);
		else if (e.key === 'ArrowDown') {
			if (!root?.querySelectorAll(`[data-lane="${l}"]`)[c + 1]) onLeave?.('down');
			else focus(l, c + 1);
		} else if (e.key === 'ArrowUp') {
			if (c === 0) onLeave?.('up');
			else focus(l, c - 1);
		} else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
			// Skips empty lanes.
			const step = e.key === 'ArrowRight' ? 1 : -1;
			for (let lane = l + step; lane >= 0 && lane < lanes.length; lane += step) if (focus(lane, c)) break;
		} else return;
		e.preventDefault();
		e.stopPropagation();
	}

	function openMenu(e: MouseEvent, row: Row) {
		e.preventDefault();
		e.stopPropagation();
		rowMenu(target, row, onOpen, field).showAtMouseEvent(e);
	}
</script>

{#if field}
	<div class="dp-board" bind:this={root}>
		{#each lanes as lane, l (lane.key)}
			<div class="dp-lane" class:is-over={over === lane.key && dragged?.from.key !== lane.key} role="group"
				aria-label={lane.key || `No ${field.label}`}
				ondragover={(e) => dragOver(e, lane)} ondragleave={() => (over = null)} ondrop={(e) => drop(e, lane)}>
				<div class="dp-lane-head">
					{#if lane.key && field.type === 'select'}
						<span class="dp-chip" style:--dp-chip={cssColor(colors.get(field.key)?.get(lane.key) ?? 'gray')}>{lane.key}</span>
					{:else}
						<span>{lane.key || `No ${field.label.toLowerCase()}`}</span>
					{/if}
					<span class="dp-lane-count">{lane.rows.length}</span>
				</div>
				{#each lane.rows.slice(0, limitOf(lane.key)) as row, c (row.file.path)}
					<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions, a11y_click_events_have_key_events -->
					<div class="dp-card" class:is-dragged={dragged?.row.file.path === row.file.path} role="article" aria-label={row.name}
						draggable="true" tabindex={l === 0 && c === 0 ? 0 : -1} data-lane={l} data-dp-nav
						ondragstart={(e) => startDrag(e, row, lane)} ondragend={() => { dragged = null; over = null; }}
						onclick={(e) => onOpen(row, e.ctrlKey || e.metaKey)} oncontextmenu={(e) => openMenu(e, row)}
						onkeydown={(e) => onCardKey(e, row, l, c)}>
						<div class="dp-card-name">{row.name}</div>
						{#each shownFields as f (f.key)}
							{@const value = valueOf(row, f.key)}
							{#if !isEmpty(value) && value !== false}
								<div class="dp-card-field">
									{#if f.type !== 'select'}<span class="dp-card-label">{f.label}</span>{/if}
									<span>{#if f.type === 'checkbox'}✓{:else}<CellValue {value} type={f.type} colors={colors.get(f.key)}
										onOpenLink={(note, e) => onOpenLink(note, row, e)} />{/if}</span>
								</div>
							{/if}
						{/each}
					</div>
				{/each}
				{#if lane.rows.length > limitOf(lane.key)}
					<button type="button" onclick={() => (limits[lane.key] = limitOf(lane.key) + PAGE)}>
						Show {Math.min(PAGE, lane.rows.length - limitOf(lane.key))} more</button>
				{/if}
				<button type="button" onclick={() => onNew(lane.key ? { [field.key]: lane.value } : {})}>+ Add row</button>
			</div>
		{/each}
	</div>
	{#if !lanes.length}<p class="dp-board-empty">No rows to show.</p>{/if}
{:else}
	<p class="dp-board-empty">A board needs a select field for its lanes. Add one in a table view.</p>
{/if}

<style>
	.dp-board {
		display: flex;
		align-items: flex-start;
		gap: var(--size-4-3);
		padding: var(--size-4-3);
		overflow-x: auto;
	}
	.dp-lane {
		display: flex;
		flex: 1 0 200px;
		flex-direction: column;
		gap: var(--size-4-2);
		min-width: 0;
		max-width: 340px;
		padding: var(--size-4-2);
		border-radius: var(--radius-m);
		background: var(--background-secondary);
	}
	.dp-lane.is-over { outline: 2px solid var(--interactive-accent); }
	.dp-lane-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 2px 4px;
		font-weight: var(--font-medium);
	}
	.dp-lane-count { color: var(--text-muted); font-weight: var(--font-normal); }
	.dp-card {
		display: flex;
		flex-direction: column;
		gap: 5px;
		padding: var(--size-4-2) var(--size-4-3);
		border: 1px solid var(--background-modifier-border);
		border-radius: var(--radius-s);
		background: var(--background-primary);
		overflow-wrap: anywhere;
		cursor: pointer;
	}
	.dp-card:hover { border-color: var(--background-modifier-border-hover); }
	.dp-card:focus { outline: 2px solid var(--interactive-accent); outline-offset: -1px; }
	.dp-card.is-dragged { opacity: 0.4; }
	.dp-card-name { font-weight: var(--font-medium); }
	.dp-card-field { display: flex; gap: 6px; font-size: var(--font-ui-smaller); }
	.dp-card-label { flex: none; color: var(--text-muted); }
	.dp-lane button {
		align-self: flex-start;
		height: 26px;
		padding: 0 8px;
		background: transparent;
		box-shadow: none;
		color: var(--text-muted);
		font-size: var(--font-ui-smaller);
	}
	.dp-lane button:hover { background: var(--background-modifier-hover); color: var(--text-normal); }
	.dp-board-empty { margin: 0; padding: var(--size-4-4); color: var(--text-muted); }
</style>
